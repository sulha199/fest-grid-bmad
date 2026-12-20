import { and, eq, inArray } from 'drizzle-orm';
import { registrationOptions } from '@festgrid/database';
import { normalizeEventLinkUrl, sanitizeEventLinks } from '@festgrid/domain/events';
import type { EventLink } from '@festgrid/shared-types';
import type { PhoneRegistrationOptionDraft, RegistrationOptionDraft } from '@festgrid/domain/events';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 12.1 (AD-55 Rule 1) -- the write helpers of `registration_options`. Every function takes the caller's executor (the transaction),
 * opens no transaction of its own and sends no notification. Story 12.8 adds the phone rows (`PHONE`, `WHATSAPP`): this file is the ONLY
 * writer of `registration_options.phone_e164` (a source-scan ratchet pins it), and a phone draft without a valid E.164 number is dropped.
 * The rules that PICK the options are `selectRegistrationOptions` and `selectRegistrationPhones` (packages/domain); this file only stores
 * them. It never logs a number.
 */

type OptionRow = typeof registrationOptions.$inferSelect;

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const PHONE_TYPES = ['PHONE', 'WHATSAPP'] as const;

function isPhoneDraft(draft: RegistrationOptionDraft): draft is PhoneRegistrationOptionDraft {
  return draft.type === 'PHONE' || draft.type === 'WHATSAPP';
}

/** A draft that may be written: a link, or a phone with a valid E.164 number (a number-less phone draft, from a mixed-version rollout, is ignored). */
function isWritable(draft: RegistrationOptionDraft): boolean {
  return !isPhoneDraft(draft) || (typeof draft.phoneE164 === 'string' && E164_PATTERN.test(draft.phoneE164));
}

/** The identity of a phone option within an event: its type and number. */
function phoneKey(type: string, phoneE164: string): string {
  return `${type}|${phoneE164}`;
}

function toInsertRow(eventId: string, draft: RegistrationOptionDraft): typeof registrationOptions.$inferInsert {
  return {
    eventId,
    type: draft.type,
    label: draft.label,
    url: draft.url,
    ...(isPhoneDraft(draft) ? { phoneE164: draft.phoneE164 } : {}),
    source: draft.source,
    lowConfidence: draft.lowConfidence,
  };
}

/**
 * Inserts the options of a NEW event, in the event's own transaction. `onConflictDoNothing` on the unique indexes
 * `(event_id, type, url)` and `(event_id, type, phone_e164)`: a retry of the same message is harmless. Absent or empty drafts write
 * nothing, and a phone draft without a valid E.164 number is ignored.
 */
export async function insertRegistrationOptions(
  executor: DbExecutor,
  eventId: string,
  drafts: RegistrationOptionDraft[] | undefined
): Promise<void> {
  const writable = (drafts ?? []).filter(isWritable);
  if (writable.length === 0) return;
  await executor
    .insert(registrationOptions)
    .values(writable.map((draft) => toInsertRow(eventId, draft)))
    .onConflictDoNothing();
}

/**
 * Enrichment of an existing event: unions the new options into the existing ones. A draft with no existing option of the same type and
 * normalized URL (a phone draft: the same type and E.164 number) is inserted; an existing `IMAGE` option that the draft read from the
 * caption is promoted (`CAPTION`, full confidence, a null label filled). NEVER deletes, never lowers a better option, idempotent.
 */
export async function unionRegistrationOptions(
  executor: DbExecutor,
  eventId: string,
  drafts: RegistrationOptionDraft[] | undefined
): Promise<void> {
  const writable = (drafts ?? []).filter(isWritable);
  if (writable.length === 0) return;

  const existing = await executor.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId));
  const existingByKey = new Map<string, OptionRow>();
  const existingPhoneKeys = new Set<string>();
  for (const row of existing) {
    if (row.type === 'LINK' && row.url !== null) {
      existingByKey.set(normalizeEventLinkUrl(row.url), row);
    } else if (row.phoneE164 !== null) {
      existingPhoneKeys.add(phoneKey(row.type, row.phoneE164));
    }
  }

  const toInsert: Array<typeof registrationOptions.$inferInsert> = [];
  for (const draft of writable) {
    if (isPhoneDraft(draft)) {
      // The same number is never a second row for one type; an existing row is left as it is (a phone option has no image copy to promote).
      const key = phoneKey(draft.type, draft.phoneE164);
      if (!existingPhoneKeys.has(key)) {
        existingPhoneKeys.add(key);
        toInsert.push(toInsertRow(eventId, draft));
      }
      continue;
    }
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

/**
 * A re-extract that read the caption (Story 12.8 AC 8, "a re-extract no longer finds it"): deletes the event's phone options of source
 * `CAPTION` whose type and number are not in `keep`, and any such row without a number. Never touches a link, a `QR` or an `IMAGE` row.
 * Hard delete (AD-8 exception: a phone is never soft-deleted).
 */
export async function deleteRegistrationPhonesNotListed(
  executor: DbExecutor,
  eventId: string,
  keep: ReadonlyArray<{ type: string; phoneE164: string }>
): Promise<void> {
  const keepKeys = new Set(keep.map((entry) => phoneKey(entry.type, entry.phoneE164)));
  const rows = await executor
    .select({ id: registrationOptions.id, type: registrationOptions.type, phoneE164: registrationOptions.phoneE164 })
    .from(registrationOptions)
    .where(
      and(
        eq(registrationOptions.eventId, eventId),
        inArray(registrationOptions.type, [...PHONE_TYPES]),
        eq(registrationOptions.source, 'CAPTION')
      )
    );
  const staleIds = rows
    .filter((row) => row.phoneE164 === null || !keepKeys.has(phoneKey(row.type, row.phoneE164)))
    .map((row) => row.id);
  if (staleIds.length === 0) return;
  await executor.delete(registrationOptions).where(inArray(registrationOptions.id, staleIds));
}

/**
 * Takedown (Story 12.8 AC 10, a moderator's soft delete): hard-deletes every phone option of the event, in the caller's transaction. A later
 * restore does not bring them back. Never touches a link or a `QR` row.
 */
export async function deleteRegistrationPhonesOfEvent(executor: DbExecutor, eventId: string): Promise<void> {
  await executor
    .delete(registrationOptions)
    .where(and(eq(registrationOptions.eventId, eventId), inArray(registrationOptions.type, [...PHONE_TYPES])));
}
