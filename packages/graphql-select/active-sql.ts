import { SQL, sql } from "drizzle-orm";
import { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { schedules } from "@festgrid/database";
import { activeOnly } from "./active-only.js";
import { buildPastCutoffDateSql } from "./past-cutoff-sql.js";

/**
 * Story 0.55 -- the one SQL definition of an "active" schedule and event for data scripts (the
 * owner's backfill rule of 2026-11-26): a schedule is active when its end date, else its start
 * date, is not past in its own time zone; an event is active when one of its schedules is.
 *
 * It is the exact complement of the list's "past" test at zero grace days, because the cutoff date
 * is `buildPastCutoffDateSql` (BUG-096, `schedule_past_cutoff_date`, migration 0090) and nothing
 * else: no `AT TIME ZONE`, no date arithmetic and no `timezone_status` branch is written here.
 * The weekday guard of the list is deliberately absent (Design Decision 2): a recurring schedule
 * that skips today is active until its end date. No time column is read (a null time is classified
 * by its dates alone, as the cutoff does).
 */

/** The schedule columns the condition reads; pass aliased columns when the query aliases the table. */
export interface ActiveScheduleColumns {
  startDateCol: PgColumn;
  endDateCol: PgColumn;
  timezoneCol: PgColumn;
  timezoneStatusCol: PgColumn;
}

/** `COALESCE(end_date, start_date) >= <cutoff date at zero grace days>`; `instant` is an ISO instant. */
export function buildActiveScheduleCondition(instant: string, columns: ActiveScheduleColumns): SQL {
  const cutoffDate = buildPastCutoffDateSql(
    { instant, hidePastEventsAfterDays: 0 },
    columns.timezoneCol,
    columns.timezoneStatusCol
  );
  return sql`COALESCE(${columns.endDateCol}, ${columns.startDateCol}) >= ${cutoffDate}`;
}

/**
 * A live (not soft-deleted, not merged: a merge sets `deleted_at`) event with at least one active
 * schedule. `events` may be an aliased table; the schedules are read from the real `schedules` table
 * inside an `EXISTS` correlated on `events.id`, so an event with no schedule is never active.
 * `schedules` has no `deleted_at` (it goes with its event) and is not wrapped in `activeOnly`.
 */
export function buildActiveEventCondition(
  instant: string,
  eventsTable: PgTable & { id: PgColumn; deletedAt: PgColumn }
): SQL {
  const activeSchedule = buildActiveScheduleCondition(instant, {
    startDateCol: schedules.eventStartDate,
    endDateCol: schedules.eventEndDate,
    timezoneCol: schedules.timezone,
    timezoneStatusCol: schedules.timezoneStatus,
  });
  return sql`(${activeOnly(eventsTable)} AND EXISTS (SELECT 1 FROM ${schedules} WHERE ${schedules.eventId} = ${eventsTable.id} AND ${activeSchedule}))`;
}
