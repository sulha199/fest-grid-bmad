import { and, eq, isNull, or } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { events, outboundLinkBlocks, registrationOptions } from '@festgrid/database';
import {
  destinationCarriesPhoneNumber,
  evaluateOutboundDestination,
  parseOutboundLinkId,
  readStoredEventLinks
} from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { findEventLinkByHash, getLinkIdSecret } from './event-link-hash.js';

/**
 * `Query.resolveOutboundLink` (Story 12.4, AD-57 Rule 1): one opaque public id in, a destination out, or UNAVAILABLE with no reason (no
 * oracle). Checks, in order: the id form, the destination (an option's own URL or an event link recomputed from its keyed hash), the
 * number refusal (until Story 12.10), the kill switch, the scheme allow-list and the host blocklist. It writes nothing. `/go/` serves past
 * events by design (FR132): no retention rule applies, a deleted or merged event is "expired".
 */
export type OutboundLinkResolution = { outcome: 'REDIRECT'; url: string } | { outcome: 'UNAVAILABLE'; url: null };

const UNAVAILABLE: OutboundLinkResolution = { outcome: 'UNAVAILABLE', url: null };

export interface ResolveOutboundLinkDeps {
  database?: typeof db;
  getSecret?: () => string | null;
}

async function findOptionDestination(database: typeof db, optionId: string): Promise<string | null> {
  const [row] = await database
    .select({
      type: registrationOptions.type,
      url: registrationOptions.url,
      phoneE164: registrationOptions.phoneE164
    })
    .from(registrationOptions)
    .innerJoin(events, eq(events.id, registrationOptions.eventId))
    .where(and(eq(registrationOptions.id, optionId), activeOnly(events), isNull(events.mergedIntoEventId)))
    .limit(1);
  if (!row || row.url === null) {
    return null;
  }
  // The one place Story 12.10 lifts the number refusal: a number-carrying option is never redirected before the per-IP budget exists.
  if (row.phoneE164 !== null || row.type === 'WHATSAPP' || row.type === 'PHONE') {
    return null;
  }
  return row.url;
}

async function findEventLinkDestination(
  database: typeof db,
  secret: string,
  eventId: string,
  hash: string
): Promise<string | null> {
  const [row] = await database
    .select({ links: events.links })
    .from(events)
    .where(and(eq(events.id, eventId), activeOnly(events), isNull(events.mergedIntoEventId)))
    .limit(1);
  if (!row) {
    return null;
  }
  return findEventLinkByHash(secret, eventId, readStoredEventLinks(row.links), hash)?.url ?? null;
}

export async function resolveOutboundLink(id: string, deps: ResolveOutboundLinkDeps = {}): Promise<OutboundLinkResolution> {
  const database = deps.database ?? db;
  const parsed = parseOutboundLinkId(id);
  if (parsed === null) {
    return UNAVAILABLE;
  }

  let destination: string | null;
  if (parsed.kind === 'option') {
    destination = await findOptionDestination(database, parsed.optionId);
  } else {
    const secret = (deps.getSecret ?? getLinkIdSecret)();
    destination = secret === null ? null : await findEventLinkDestination(database, secret, parsed.eventId, parsed.hash);
  }
  if (destination === null || destinationCarriesPhoneNumber(destination)) {
    return UNAVAILABLE;
  }

  const blocks = await database
    .select({ kind: outboundLinkBlocks.kind, host: outboundLinkBlocks.host })
    .from(outboundLinkBlocks)
    .where(
      and(
        activeOnly(outboundLinkBlocks),
        or(eq(outboundLinkBlocks.kind, 'HOST'), and(eq(outboundLinkBlocks.kind, 'LINK'), eq(outboundLinkBlocks.targetId, id)))
      )
    );
  if (blocks.some((block) => block.kind === 'LINK')) {
    return UNAVAILABLE;
  }

  const verdict = evaluateOutboundDestination(
    destination,
    blocks.flatMap((block) => (block.host === null ? [] : [block.host]))
  );
  return verdict.allowed ? { outcome: 'REDIRECT', url: verdict.url } : UNAVAILABLE;
}
