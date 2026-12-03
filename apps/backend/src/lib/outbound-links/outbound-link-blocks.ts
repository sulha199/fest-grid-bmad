import { GraphQLError } from 'graphql';
import { and, asc, desc, eq, isNotNull, isNull, type SQL } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { events, outboundLinkBlocks, registrationOptions } from '@festgrid/database';
import { normalizeBlockedHost, parseOutboundLinkId, readStoredEventLinks } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { findEventLinkByHash, getLinkIdSecret } from './event-link-hash.js';

/**
 * The blocklist and kill-switch store (Story 12.4, owner decision B1): list, add and soft delete or restore. The moderator guard is the
 * first statement of each resolver, not here. `created_by_user_id` always comes from the caller's session.
 */

export const OUTBOUND_LINK_BLOCKS_LIST_LIMIT = 500;
const MAX_REASON_LENGTH = 200;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OutboundLinkBlockRow = typeof outboundLinkBlocks.$inferSelect;

export interface AddOutboundLinkBlockInput {
  kind: 'HOST' | 'LINK';
  host?: string | null;
  targetId?: string | null;
  reason: string;
}

export interface OutboundLinkBlocksDeps {
  database?: typeof db;
  getSecret?: () => string | null;
}

function badRequest(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_REQUEST' } });
}

function notFound(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'NOT_FOUND' } });
}

export async function listOutboundLinkBlocks(
  includeDeleted: boolean,
  deps: OutboundLinkBlocksDeps = {}
): Promise<OutboundLinkBlockRow[]> {
  const database = deps.database ?? db;
  return database
    .select()
    .from(outboundLinkBlocks)
    .where(includeDeleted ? undefined : activeOnly(outboundLinkBlocks))
    .orderBy(desc(outboundLinkBlocks.createdAt), asc(outboundLinkBlocks.id))
    .limit(OUTBOUND_LINK_BLOCKS_LIST_LIMIT);
}

/** Checks that a kill-switch target exists: an option row (any event state) or an event whose stored links derive the hash. */
async function assertTargetExists(database: typeof db, targetId: string, secretOf: () => string | null): Promise<void> {
  const parsed = parseOutboundLinkId(targetId);
  if (parsed === null) {
    throw badRequest('targetId is not a public link id');
  }
  if (parsed.kind === 'option') {
    const [row] = await database
      .select({ id: registrationOptions.id })
      .from(registrationOptions)
      .where(eq(registrationOptions.id, parsed.optionId))
      .limit(1);
    if (!row) {
      throw notFound('Link not found');
    }
    return;
  }
  const secret = secretOf();
  if (secret === null) {
    throw badRequest('Event link ids are not available right now');
  }
  const [event] = await database.select({ links: events.links }).from(events).where(eq(events.id, parsed.eventId)).limit(1);
  if (!event || findEventLinkByHash(secret, parsed.eventId, readStoredEventLinks(event.links), parsed.hash) === null) {
    throw notFound('Link not found');
  }
}

/** Validates the input and returns the column pair of the entry: the normalized host (HOST) or the public id (LINK). */
async function resolveEntryKey(
  database: typeof db,
  input: AddOutboundLinkBlockInput,
  secretOf: () => string | null
): Promise<{ host: string | null; targetId: string | null }> {
  const hasHost = input.host !== undefined && input.host !== null;
  const hasTarget = input.targetId !== undefined && input.targetId !== null;
  if (input.kind === 'HOST') {
    if (hasTarget || !hasHost) {
      throw badRequest('A HOST block needs a host and no targetId');
    }
    const host = normalizeBlockedHost(input.host as string);
    if (host === null) {
      throw badRequest('host is not a valid host');
    }
    return { host, targetId: null };
  }
  if (hasHost || !hasTarget) {
    throw badRequest('A LINK block needs a targetId and no host');
  }
  await assertTargetExists(database, input.targetId as string, secretOf);
  return { host: null, targetId: input.targetId as string };
}

/**
 * Adds an entry. An active entry is returned unchanged; a soft-deleted one is restored (new reason and creator); otherwise a row is
 * inserted. A concurrent insert that loses on a unique index re-reads and returns the winner.
 */
export async function addOutboundLinkBlock(
  input: AddOutboundLinkBlockInput,
  createdByUserId: string,
  deps: OutboundLinkBlocksDeps = {}
): Promise<OutboundLinkBlockRow> {
  const database = deps.database ?? db;
  const reason = input.reason.trim();
  if (reason.length < 1 || reason.length > MAX_REASON_LENGTH) {
    throw badRequest(`reason must be 1 to ${MAX_REASON_LENGTH} characters`);
  }
  const key = await resolveEntryKey(database, input, deps.getSecret ?? getLinkIdSecret);

  const sameEntry: SQL | undefined = and(
    eq(outboundLinkBlocks.kind, input.kind),
    key.host === null ? isNull(outboundLinkBlocks.host) : eq(outboundLinkBlocks.host, key.host),
    key.targetId === null ? isNull(outboundLinkBlocks.targetId) : eq(outboundLinkBlocks.targetId, key.targetId)
  );
  const findExisting = async () => (await database.select().from(outboundLinkBlocks).where(sameEntry).limit(1))[0];

  const existing = await findExisting();
  if (existing) {
    if (existing.deletedAt === null) {
      return existing;
    }
    const [restored] = await database
      .update(outboundLinkBlocks)
      .set({ deletedAt: null, reason, createdByUserId })
      .where(and(eq(outboundLinkBlocks.id, existing.id), isNotNull(outboundLinkBlocks.deletedAt)))
      .returning();
    // Zero rows: a concurrent restore won the race, so return the winner's row.
    return restored ?? (await findExisting());
  }

  const [inserted] = await database
    .insert(outboundLinkBlocks)
    .values({ kind: input.kind, host: key.host, targetId: key.targetId, reason, createdByUserId })
    .onConflictDoNothing()
    .returning();
  return inserted ?? (await findExisting());
}

/** `DELETE` needs an active entry and `RESTORE` a deleted one, else `INVALID_STATE_TRANSITION`; an unknown id is `NOT_FOUND`. */
export async function setOutboundLinkBlockDeleted(
  id: string,
  action: 'DELETE' | 'RESTORE',
  deps: OutboundLinkBlocksDeps = {}
): Promise<OutboundLinkBlockRow> {
  const database = deps.database ?? db;
  if (!UUID_PATTERN.test(id)) {
    throw notFound('Block not found');
  }
  const [existing] = await database.select().from(outboundLinkBlocks).where(eq(outboundLinkBlocks.id, id)).limit(1);
  if (!existing) {
    throw notFound('Block not found');
  }
  if (action === 'DELETE' && existing.deletedAt !== null) {
    throw new GraphQLError('Block is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  }
  if (action === 'RESTORE' && existing.deletedAt === null) {
    throw new GraphQLError('Block is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  }
  const [updated] = await database
    .update(outboundLinkBlocks)
    .set({ deletedAt: action === 'DELETE' ? new Date() : null })
    .where(
      and(
        eq(outboundLinkBlocks.id, id),
        action === 'DELETE' ? activeOnly(outboundLinkBlocks) : isNotNull(outboundLinkBlocks.deletedAt)
      )
    )
    .returning();
  if (!updated) {
    // A concurrent call changed the state between the read and the update.
    throw new GraphQLError('Block state changed', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  }
  return updated;
}
