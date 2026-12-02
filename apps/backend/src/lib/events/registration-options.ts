import { and, eq, inArray } from 'drizzle-orm';
import { registrationOptions } from '@festgrid/database';
import { normalizeEventLinkUrl, sanitizeEventLinks } from '@festgrid/domain/events';
import type { EventLink } from '@festgrid/shared-types';
import type { RegistrationOptionDraft } from '@festgrid/domain/events';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 12.1 (AD-55 Rule 1) -- the write helpers of `registration_options`. Every function takes the caller's executor (the transaction),
 * opens no transaction of its own and sends no notification. 12.1 writes `type = 'LINK'` rows only; nothing here reads or writes a phone.
 * The rule that PICKS the options is `selectRegistrationOptions` (packages/domain); this file only stores them.
 */

type OptionRow = typeof registrationOptions.$inferSelect;

function toInsertRow(eventId: string, draft: RegistrationOptionDraft): typeof registrationOptions.$inferInsert {
  return {
    eventId,
    type: draft.type,
    label: draft.label,
    url: draft.url,
    source: draft.source,
    lowConfidence: draft.lowConfidence,
  };
}

/**
 * Inserts the options of a NEW event, in the event's own transaction. `onConflictDoNothing` on the unique index
 * `(event_id, type, url)`: a retry of the same message is harmless. Absent or empty drafts write nothing.
 */
export async function insertRegistrationOptions(
  executor: DbExecutor,
  eventId: string,
  drafts: RegistrationOptionDraft[] | undefined
): Promise<void> {
  if (!drafts || drafts.length === 0) return;
  await executor
    .insert(registrationOptions)
    .values(drafts.map((draft) => toInsertRow(eventId, draft)))
    .onConflictDoNothing();
}

/**
 * Enrichment of an existing event: unions the new options into the existing ones. A draft with no existing option of the same type and
 * normalized URL is inserted; an existing `IMAGE` option that the draft read from the caption is promoted (`CAPTION`, full confidence, a
 * null label filled). NEVER deletes, never lowers a better option, idempotent.
 */
export async function unionRegistrationOptions(
  executor: DbExecutor,
  eventId: string,
  drafts: RegistrationOptionDraft[] | undefined
): Promise<void> {
  if (!drafts || drafts.length === 0) return;

  const existing = await executor.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId));
  const existingByKey = new Map<string, OptionRow>();
  for (const row of existing) {
    if (row.type === 'LINK' && row.url !== null) {
      existingByKey.set(normalizeEventLinkUrl(row.url), row);
    }
  }

  const toInsert: Array<typeof registrationOptions.$inferInsert> = [];
  for (const draft of drafts) {
    const current = existingByKey.get(normalizeEventLinkUrl(draft.url));
    if (!current) {
      toInsert.push(toInsertRow(eventId, draft));
      continue;
    }
    const promote = current.source === 'IMAGE' && draft.source === 'CAPTION';
    const fillLabel = current.label === null && draft.label !== null;
    if (promote || fillLabel) {
      await executor
        .update(registrationOptions)
        .set({
          ...(promote ? { source: 'CAPTION' as const, lowConfidence: false } : {}),
          ...(fillLabel ? { label: draft.label } : {}),
          updatedAt: new Date(),
        })
        .where(eq(registrationOptions.id, current.id));
    }
  }

  if (toInsert.length > 0) {
    await executor.insert(registrationOptions).values(toInsert).onConflictDoNothing();
  }
}

/**
 * A correction that SETS `links` (Story 4.10's three-state rule, owner answer 2026-12-02): deletes the `LINK` options of source
 * `CAPTION` or `IMAGE` whose normalized URL is no longer listed, and NEVER adds one (a correction needs only a signed-in user, so it
 * does not vouch for a link). An empty or `undefined` list deletes them all. Never touches another type or a `QR` row.
 */
export async function removeLinkOptionsNotListed(
  executor: DbExecutor,
  eventId: string,
  links: EventLink[] | undefined
): Promise<void> {
  const listed = new Set((sanitizeEventLinks(links) ?? []).map((link) => normalizeEventLinkUrl(link.url)));

  const rows = await executor
    .select({ id: registrationOptions.id, url: registrationOptions.url })
    .from(registrationOptions)
    .where(
      and(
        eq(registrationOptions.eventId, eventId),
        eq(registrationOptions.type, 'LINK'),
        inArray(registrationOptions.source, ['CAPTION', 'IMAGE'])
      )
    );

  const staleIds = rows.filter((row) => row.url === null || !listed.has(normalizeEventLinkUrl(row.url))).map((row) => row.id);
  if (staleIds.length === 0) return;
  await executor.delete(registrationOptions).where(inArray(registrationOptions.id, staleIds));
}
