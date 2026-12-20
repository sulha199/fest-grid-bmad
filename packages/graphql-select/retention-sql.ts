import { SQL, sql } from "drizzle-orm";
import { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { schedules } from "@festgrid/database";
import { buildPastCutoffDateSql } from "./past-cutoff-sql.js";

/**
 * Story 12.3 (AD-55 Rule 2, epic-12-readiness G3-3) -- the one SQL definition of "an event is still
 * inside the registration-number retention window": the event's end is its latest schedule end date
 * (else start date) and the event stays inside the window through the whole calendar day after it
 * ("event end + 1 day"). Story 12.8's sweep (`deleteExpiredRegistrationPhones`, absorbing old Story 12.9) reuses it (its negation is the set to delete); there
 * must never be a second definition.
 *
 * Judged per schedule in that schedule's own time zone through `buildPastCutoffDateSql` (UTC when
 * the zone is not resolved), the same cutoff the list, the archive and `buildActiveEventCondition`
 * use: no `AT TIME ZONE`, no date arithmetic and no `timezone_status` branch is written here.
 * `active-sql.ts` pins grace 0 as a literal; this file pins grace 1 here, so a change of the
 * retention is one visible line.
 */
export const REGISTRATION_RETENTION_GRACE_DAYS = 1;

/**
 * An EXISTS over the event's schedules: `COALESCE(end_date, start_date)` is not before the cutoff
 * date at one grace day. `instant` is an ISO instant, bound as a parameter. `eventsTable` may be
 * aliased. An event with no schedule is outside retention (fail closed).
 *
 * It does NOT include the soft-delete guard: the sweep must also reach a soft-deleted event's
 * phones, so the read adds `activeOnly(events)` itself.
 */
export function buildEventWithinRetentionCondition(
  instant: string,
  eventsTable: PgTable & { id: PgColumn }
): SQL {
  const cutoffDate = buildPastCutoffDateSql(
    { instant, hidePastEventsAfterDays: REGISTRATION_RETENTION_GRACE_DAYS },
    schedules.timezone,
    schedules.timezoneStatus
  );
  return sql`EXISTS (SELECT 1 FROM ${schedules} WHERE ${schedules.eventId} = ${eventsTable.id} AND COALESCE(${schedules.eventEndDate}, ${schedules.eventStartDate}) >= ${cutoffDate})`;
}
