import { sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { schedules } from '@festgrid/database';

/**
 * SQL: is this event over? The last day any of its schedules covers (end date, else start date) is strictly
 * before `today` (`YYYY-MM-DD`, the run's UTC date). An event with no schedule is never over, so the condition
 * is never null and can be negated. It looks at dates only, not at whether the event was deleted or merged.
 *
 * The SQL form of the "over" half of `getSuggestionExpiryReason` (`packages/domain`), shared by the moderator
 * queues that leave finished events alone.
 *
 * Use it in a `WHERE` or `HAVING` clause only: Drizzle drops the table name from column references in a
 * selection of a single-table query, which would break the correlation.
 */
export function eventIsOver(eventId: AnyColumn, today: string): SQL {
  return sql`coalesce((select max(coalesce(s.event_end_date, s.event_start_date)) from ${schedules} s where s.event_id = ${eventId}) < ${today}::date, false)`;
}
