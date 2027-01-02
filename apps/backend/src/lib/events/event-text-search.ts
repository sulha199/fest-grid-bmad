import { sql, type SQL } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';

/**
 * Story 18.1 (AD-77 rules 2 to 4, FR172): the server half of the `textSearch` leaf. A word matches an event when it is contained (case
 * ignored) in the event name, the event location, ANY schedule title or ANY schedule performer, so the answer is a set of event ids
 * built from one select per table, each able to use its own trigram index (an `OR` across two tables in one statement cannot); an event
 * is returned once. The two shapes are described at `buildTextSearchCondition`.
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

/** A trigram index needs at least three characters of the word; a shorter word reads every row whatever the shape (measured, Story 18.1 "Optimisation"). */
const MIN_TRIGRAM_WORD_LENGTH = 3;

/**
 * The same set of events in two shapes (identical rows for every word; chosen by the length of the word only, measured on `seed:volume`):
 * - three characters or more: `events.id = ANY (ARRAY(SELECT ids ...))`. The array is one uncorrelated InitPlan, so each trigram index
 *   answers its own select (a rare word costs under 1 ms) and the outer join order no longer depends on a row estimate of 2 for the set.
 *   `UNION ALL`, because `= ANY` returns an event once however many parts name it.
 * - fewer than three characters: no index can answer, so the parts are read on the event row itself (`OR` on the two event columns and
 *   one `EXISTS` over its schedules), with no id set to build.
 *
 * `excludesDeletedEvents`: the caller also ANDs `activeOnly(events)`, so the two event selects carry the same predicate as the partial
 * indexes (`WHERE deleted_at IS NULL`) and can use them. Default false: no predicate, correct for a deleted event, index not used.
 * The short shape reads the outer event row, so it needs no predicate.
 */
export function buildTextSearchCondition(word: string, options: { excludesDeletedEvents?: boolean } = {}): SQL {
  const normalized = normalizeTextSearchWord(word);
  const pattern = `%${normalized}%`;
  if ([...normalized].length < MIN_TRIGRAM_WORD_LENGTH) {
    return sql`(${events.eventName} ILIKE ${pattern} OR ${events.location} ILIKE ${pattern} OR EXISTS (
      SELECT 1 FROM schedules s WHERE s.event_id = ${events.id}
        AND (s.title ILIKE ${pattern} OR public.schedule_performers_search_text(s.performers) ILIKE ${pattern})
    ))`;
  }
  const active = options.excludesDeletedEvents ? sql` AND e.deleted_at IS NULL` : sql``;
  return sql`${events.id} = ANY (ARRAY(
    SELECT e.id FROM events e WHERE (e.event_name ILIKE ${pattern} OR e.location ILIKE ${pattern})${active}
    UNION ALL
    SELECT s.event_id FROM schedules s WHERE s.title ILIKE ${pattern} OR public.schedule_performers_search_text(s.performers) ILIKE ${pattern}
  ))`;
}

/** The field-map entry of `textSearch`: the `containsCondition` hook of `buildDrizzleWhere` plus the columns it reads. */
export function buildTextSearchDescriptor(options: { excludesDeletedEvents?: boolean } = {}) {
  return {
    containsCondition: (word: string) => buildTextSearchCondition(word, options),
    columns: TEXT_SEARCH_COLUMNS,
  };
}
