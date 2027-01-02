import { sql, type SQL } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';

/**
 * Story 18.1 (AD-77 rules 2 to 4, FR172): the server half of the `textSearch` leaf. A word matches an event when it is contained (case
 * ignored) in the event name, the event location, ANY schedule title or ANY schedule performer, so the answer is
 * `events.id IN (SELECT .. UNION SELECT .. UNION SELECT .. UNION SELECT ..)`: one id select per part, each able to use its own
 * trigram index (an `OR` across two tables cannot). `UNION` (not `UNION ALL`) returns an event once.
 *
 * The pattern is `%word%` as ONE bound parameter; `%` and `_` in the word are NOT escaped (parity with the old leaves, out of scope).
 * Every identifier below is a literal of this file, never user input. The `performers` part uses the indexed expression
 * `public.schedule_performers_search_text(performers)` (migration 0121), the same text the index holds.
 */

/** The columns the SQL names, so `catalogue-version.columns.test.ts` sees them through the field-map descriptor (a closure is invisible to it). */
export const TEXT_SEARCH_COLUMNS = [events.eventName, events.location, schedules.title, schedules.performers];

/** The index joins performer names with a line break, so a line break in the word could match across two names: one space instead. */
export function normalizeTextSearchWord(word: string): string {
  return word.replace(/[\r\n]+/g, ' ');
}

/**
 * `excludesDeletedEvents`: the caller also ANDs `activeOnly(events)`, so the two event selects carry the same predicate as the partial
 * indexes (`WHERE deleted_at IS NULL`) and can use them. Default false: no predicate, correct for a deleted event, index not used.
 */
export function buildTextSearchCondition(word: string, options: { excludesDeletedEvents?: boolean } = {}): SQL {
  const pattern = `%${normalizeTextSearchWord(word)}%`;
  const active = options.excludesDeletedEvents ? sql` AND e.deleted_at IS NULL` : sql``;
  return sql`${events.id} IN (
    SELECT e.id FROM events e WHERE e.event_name ILIKE ${pattern}${active}
    UNION
    SELECT e.id FROM events e WHERE e.location ILIKE ${pattern}${active}
    UNION
    SELECT s.event_id FROM schedules s WHERE s.title ILIKE ${pattern}
    UNION
    SELECT s.event_id FROM schedules s WHERE public.schedule_performers_search_text(s.performers) ILIKE ${pattern}
  )`;
}

/** The field-map entry of `textSearch`: the `containsCondition` hook of `buildDrizzleWhere` plus the columns it reads. */
export function buildTextSearchDescriptor(options: { excludesDeletedEvents?: boolean } = {}) {
  return {
    containsCondition: (word: string) => buildTextSearchCondition(word, options),
    columns: TEXT_SEARCH_COLUMNS,
  };
}
