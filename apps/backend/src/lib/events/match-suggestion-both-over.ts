import { sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { eventMatchCandidates, schedules } from '@festgrid/database';

/**
 * SQL form of the "both events are over" rule of `getSuggestionExpiryReason` (`packages/domain`), for a row
 * of `event_match_candidates`: for each event of the pair, the last day any schedule covers (end date, else
 * start date) is strictly before `today` (`YYYY-MM-DD`, the run's UTC date). An event with no schedule is
 * never over, so the condition is never null and can be negated.
 *
 * The AI dedup review leaves such a pair out of its export and refuses it in apply. It writes nothing:
 * closing the row is the expiry tool's job (`expire-stale-match-suggestions.ts`).
 *
 * It looks at dates only, not at whether an event was deleted or merged away: apply checks that first
 * (`stale-pair`), and the export counts such a row with past dates as finished (the expiry tool closes it either way).
 *
 * Use it in a `WHERE` clause only: Drizzle drops the table name from column references in a selection of a
 * single-table query, which would break the correlation.
 */
export function matchSuggestionBothOver(today: string): SQL {
  const isOver = (eventId: AnyColumn): SQL =>
    sql`coalesce((select max(coalesce(s.event_end_date, s.event_start_date)) from ${schedules} s where s.event_id = ${eventId}) < ${today}::date, false)`;
  return sql`(${isOver(eventMatchCandidates.eventId)} and ${isOver(eventMatchCandidates.candidateEventId)})`;
}
