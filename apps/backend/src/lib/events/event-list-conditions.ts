import { and, eq, exists, or, sql, type SQL } from 'drizzle-orm';
import { events, schedules, posts, favorites, calendarAdditions, subscriptions, reports, socialMediaAccountProfiles } from '@festgrid/database';
import { activeOnly, buildPastCutoffDateSql } from '@festgrid/graphql-select';
import { buildDefaultEventVisibilityConditions } from '@festgrid/domain/events';
import type { QueryCondition } from '@festgrid/domain/query';
import { db } from '../../db/client.js';
import { buildEventAccountMatchCondition } from './event-account-match.js';
import { buildTextSearchDescriptor } from './event-text-search.js';

/**
 * Story 15.4 (AD-64 rule 1, AD-65 "Prevents: a second copy of the visibility rules", readiness G3-1): the parts of the event list that
 * `Query.events` and `Query.discovery` must read the same way, moved out of the `events` resolver (a move, not a change: the SQL text of
 * the field map, the default visibility and the default date order is what the list always had). Nothing here is copied by the Discovery
 * read: `apps/backend/src/lib/discovery` calls it, and `discovery-read-pipeline.ratchet.test.ts` pins that no other file defines the
 * default visibility condition.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Story 11.13 (owner decision 2026-12-13, finding D1): the rows that decide "past" for an event. A row counts when it is flagged
 * (`is_display`); an event with NO flagged row (vendor-only registration, every row blocked) falls back to ALL its rows, as before the
 * story, so it is not called ended while its dates are still ahead. The alias `f` keeps the inner lookup apart from the outer `schedules`.
 */
export function flaggedOrNoFlaggedRowSql(eventId: unknown) {
  return sql`(${schedules.isDisplay} OR NOT EXISTS (SELECT 1 FROM schedules f WHERE f.event_id = ${eventId} AND f.is_display))`;
}

/**
 * Story 11.33 (AD-58 planned amendment 3): the sort date of a schedule row in the next-date ordering of `Query.events` (subqueries
 * s2 to s4). A `month` row sorts by the last day of its month, any other row by its display start date. `alias` is a literal of this
 * file (never user input).
 */
export function nextDateSortSql(alias: string) {
  return sql.raw(nextDateSortText(alias));
}

function nextDateSortText(alias: string): string {
  return `(CASE WHEN ${alias}.date_precision = 'month' THEN COALESCE(${alias}.display_end_date, ${alias}.display_start_date) ELSE ${alias}.display_start_date END)`;
}

/**
 * Story 16.2 (AD-70 rule 1, contracts 6.4): the sort timestamp of a schedule row in the default order, `nextDateSortSql` plus a time:
 * its `event_start_time`, `23:59:59.999998` when it has none (after the timed rows of its day), and `23:59:59.999999` for a `month` row
 * (after the dated rows of its month, which already sorts by that month's last day). `date + time` is a `timestamp` (no zone): it is only
 * ordered, never compared with a `timestamptz`. The domain mirrors it by `scheduleSortKey` (`packages/domain/src/events/schedule-sort-key.ts`;
 * the parity test keeps the two equal). `nextDateSortSql` stays: the Discovery candidate loader (`load-candidates.ts`) uses it.
 * `alias` is a literal of this file (never user input).
 */
export function nextSortTimestampSql(alias: string) {
  return sql.raw(
    `(${nextDateSortText(alias)} + CASE WHEN ${alias}.date_precision = 'month' THEN time '23:59:59.999999' ELSE COALESCE(${alias}.event_start_time, time '23:59:59.999998') END)`
  );
}

/**
 * The date range of one row for the past test. A flagged row uses its display columns (unchanged); an unflagged row has none (they are
 * NULL), so it uses its stored dates: only reached for an event with no flagged row (`flaggedOrNoFlaggedRowSql`).
 */
export function pastRowRangeSql() {
  return sql`daterange(COALESCE(${schedules.displayStartDate}, ${schedules.eventStartDate}), COALESCE(${schedules.displayEndDate}, ${schedules.displayStartDate}, ${schedules.eventEndDate}, ${schedules.eventStartDate}), '[]')`;
}

export type EventListPastCutoff = { instant: string; hidePastEventsAfterDays: number };

/**
 * The default visibility of the list (past events hidden by the schedules' own zones, and for a signed-in caller the events they reported),
 * built from the request's one `now`. Story 0.36 AC7: the same `now` is passed to `buildEventFieldMap`'s `pastCutoff`, so `isPastEvent`
 * and this gate agree on one instant. `Query.discovery` passes `hidePastEventsAfterDays: 0` (AD-64 rule 1: past events are hidden at
 * once, whatever the user's setting).
 */
export function buildEventListVisibilityConditions(input: { hidePastEventsAfterDays: number; userId: string | null; now: Date }): QueryCondition[] {
  return buildDefaultEventVisibilityConditions({ hidePastEventsAfterDays: input.hidePastEventsAfterDays, userId: input.userId, now: input.now });
}

/** The field map of the DSL (`buildDrizzleWhere(condition, fieldMap)`) for the `events` list. */
/**
 * Story 18.1 (AD-77 rule 4): `excludesDeletedEvents` is true only when the caller also ANDs `activeOnly(events)`; the two event parts of
 * `textSearch` then carry the predicate of the partial trigram indexes. Default false is correct for every caller, only slower.
 */
export function buildEventFieldMap({ userId, pastCutoff, excludesDeletedEvents = false }: { userId: string | null; pastCutoff: EventListPastCutoff; excludesDeletedEvents?: boolean }) {
  return {
    // Story 18.1 (AD-77 rule 2, FR172): one leaf over the event name, location and every schedule title and performer.
    textSearch: buildTextSearchDescriptor({ excludesDeletedEvents }),
    id: events.id,
    eventName: events.eventName,
    description: events.description,
    location: events.location,
    types: events.types,
    categories: events.categories,
    sourceSocialMediaAccountId: events.sourceSocialMediaAccountId,
    postId: events.postId,
    // Story 3.6v (AD-31 Rule 4) -- routed through the shared account-match helper instead of
    // a bare `posts.accountId` column comparison, so a filter by account matches an event
    // linked to that account via ANY of its posts (`event_posts`), not only its current
    // primary post -- required so an event promoted from a roundup stays matched against the
    // account that originally posted about it. See drizzle-where.ts's `matchCondition`
    // descriptor handling and `event-account-match.ts`.
    socialMediaAccountProfileId: {
      matchCondition: (accountIds: unknown[]) => {
        const validIds = (accountIds as unknown[]).filter(
          (id): id is string => typeof id === 'string' && UUID_PATTERN.test(id)
        );
        // No valid id => matches nothing (and issues no subquery at all).
        return or(...validIds.map((id) => buildEventAccountMatchCondition(id))) ?? sql`false`;
      },
    },
    hashtags: posts.hashtags, // mapped to joined table, #-prefixed search (added 2026-08-28)
    performers: schedules.performers, // mapped to joined table
    scheduleLocation: schedules.location, // to support filtering by schedule location
    scheduleCoordinates: { latColumn: schedules.latitude, lngColumn: schedules.longitude },
    scheduleDateRange: {
      table: schedules,
      eventIdCol: schedules.eventId,
      correlateCol: events.id,
      // Story 11.13 (AD-58 Rule 3): the list reads the DISPLAY dates of the rows that count (`is_display`); a registration window shows its
      // end as a dummy date. `conditionCol` adds `AND is_display` inside the EXISTS (the generated columns are NULL for an unflagged row).
      startCol: schedules.displayStartDate,
      endCol: schedules.displayEndDate,
      conditionCol: schedules.isDisplay,
      // Story 11.33 (AD-58 planned amendment 3): a `month` row matches only an open-ended window or one that contains its whole month.
      precisionCol: schedules.datePrecision,
      // Story 11.34: the containment test reads the row's stored first and last day (a registration month row's display columns hold only its end).
      precisionStartCol: schedules.eventStartDate,
      precisionEndCol: schedules.eventEndDate,
      applicableDaysOfWeekCol: schedules.applicableDaysOfWeek,
      // BUG-096: lets the default-visibility `overlaps` cutoff read each schedule's own zone.
      timezoneCol: schedules.timezone,
      timezoneStatusCol: schedules.timezoneStatus,
    },
    // Story 0.i5d (AD-20 Rule 2/4) -- the TODAY temporal-filter bucket's `!ended` boundary.
    // Extends the same fieldMap-descriptor-to-EXISTS-subquery pattern `scheduleDateRange`
    // already uses above; see `drizzle-where.ts`'s `notEnded` case for the SQL shape.
    scheduleEndedBoundary: {
      table: schedules,
      eventIdCol: schedules.eventId,
      correlateCol: events.id,
      startCol: schedules.displayStartDate,
      endCol: schedules.displayEndDate,
      conditionCol: schedules.isDisplay,
      endTimeCol: schedules.eventEndTime,
    },
    adminArea: sql`(${schedules.locationDetails}->>'adminArea')`,
    venueType: sql`(${schedules.locationDetails}->>'venueType')`,
    isFree: sql`(${schedules.ticketPrice} ILIKE 'free' OR ${schedules.ticketPrice} ILIKE 'gratis')`,
    isFavorited: userId ? exists(
      db.select({ id: favorites.id })
        .from(favorites)
        .where(and(
          eq(favorites.userId, userId),
          eq(favorites.eventId, events.id),
          activeOnly(favorites)
        ))
    ) : sql`false`,
    // Story 1.3j (AC1, AD-17 Rule 1) — correlated subquery count, wired as a
    // `virtualFields` entry into the items select only when `favoriteCount` is requested,
    // instead of a per-row field-resolver query. Uses the same `events.id` correlation and
    // `deleted_at IS NULL` soft-delete guard as `isFavorited` above.
    favoriteCount: sql`(SELECT count(*) FROM favorites WHERE favorites.event_id = ${events.id} AND favorites.deleted_at IS NULL)`,
    isAddedToCalendar: userId ? exists(
      db.select({ id: calendarAdditions.id })
        .from(calendarAdditions)
        .where(and(
          eq(calendarAdditions.userId, userId),
          eq(calendarAdditions.eventId, events.id),
          activeOnly(calendarAdditions)
        ))
    ) : sql`false`,
    // Story 3.6v (AD-31 Rule 4) -- routed through the shared account-match helper instead of
    // a bare innerJoin on `posts.accountId` scoped to `events.postId` (the primary post
    // only). The helper checks every post linked via `event_posts`, so an event promoted
    // from a roundup account stays visible to the roundup account's subscribers.
    isFromSubscribedAccount: userId ? exists(
      db.select({ id: subscriptions.id })
        .from(subscriptions)
        .where(and(
          eq(subscriptions.userId, userId),
          activeOnly(subscriptions),
          buildEventAccountMatchCondition(subscriptions.accountId)
        ))
    ) : sql`false`,
    isReportedByCurrentUser: userId ? exists(
      db.select({ id: reports.id })
        .from(reports)
        .where(and(
          eq(reports.reporterUserId, userId),
          eq(reports.eventId, events.id)
        ))
    ) : sql`false`,
    isPastEvent: sql`NOT EXISTS (SELECT 1 FROM ${schedules} WHERE ${schedules.eventId} = ${events.id} AND ${flaggedOrNoFlaggedRowSql(events.id)} AND ${pastRowRangeSql()} && daterange(${buildPastCutoffDateSql(pastCutoff, schedules.timezone, schedules.timezoneStatus)}, NULL, '[]'))`,
    isHiddenByModeration: sql`(${events.deletedAt} IS NOT NULL)`
  };
}

/**
 * The join the flat list sorts and filters through: only the main schedule row, so a WHERE on a joined schedule column (performers,
 * scheduleLocation, scheduleCoordinates) is safe and the default order uses correlated subqueries over every schedule of the event.
 */
export const mainSchedulesOnly = and(
  eq(events.id, schedules.eventId),
  eq(schedules.isMainSchedule, true)
);

/** The columns of the joined rows every list item carries besides the requested fields (the image, the post links, the opt-in flag). */
export const eventListRowProjection = {
  id: events.id,
  postId: events.postId,
  imageUrl: posts.imageUrl,
  durableImageUrl: posts.durableImageUrl,
  durableThumbnailUrl: posts.durableThumbnailUrl,
  imageUrlExpiresAt: posts.imageUrlExpiresAt,
  videoUrl: posts.videoUrl,
  sourcePostUrl: posts.postUrl,
  originalPostUrl: posts.originalPostUrl,
  isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
};

/**
 * The default (Discovery) order of the flat list, `ORDER BY` fragment: the event's next-upcoming schedule, falling back to its main
 * schedule, then to its earliest schedule (Story 2.7), each read as ONE timestamp (`nextSortTimestampSql`): the date, then the start time
 * (Story 16.2, AD-70 rule 1). Keep this chain (upcoming → main → earliest) and the key in sync with
 * `packages/domain/src/events/selectDisplaySchedule.ts` and `schedule-sort-key.ts`; the parity test
 * `event-sort-order.parity.test.ts` runs both on the same fixtures. `today` is the viewer's day (`yyyy-mm-dd`).
 *
 * Each subquery RETURNS the timestamp, never only the date: the time must reach the outer key, and the time always belongs to the schedule
 * that gives the date (no second `COALESCE` for the time). An event whose next schedule has no time sorts as an untimed row of that day,
 * never at the time of its main schedule.
 *
 * The key is a timestamp, and many events share one, so it alone is not a total order: under LIMIT/OFFSET Postgres may break the ties
 * differently per page, which repeated one card and skipped another while Discovery scrolled (2026-10-30: one pass over 664 rows held
 * 614 distinct events). `events.id` as the last key makes the order total; a new sort key goes before it, never after.
 * Story 11.13 (AD-58 Rule 3): every subquery reads the DISPLAY date of the flagged rows (`is_display`). A main row that is not flagged has
 * no display date, so the key falls through to the earliest flagged row.
 * Story 11.33 (AD-58 planned amendment 3): a `month` row sorts by the LAST day of its month (`nextDateSortSql`), so a month-only event
 * never rises above events dated earlier in that month.
 * Story 16.10 (owner, 2026-12-30, FR162): RUNNING events come first and are ordered by END date. An event is running when the row the next-
 * upcoming subquery (s2) chooses is not a month row, starts before the viewer's day and has not ended (end >= today). The first key is
 * that row's display end date (`s8`, the same choice as s2), NULL for every other event, `NULLS LAST`: running events, the soonest ending
 * first, then everyone else by the key below (which also breaks ties inside one end date). The domain mirrors it (`resolveEventSortDay`).
 */
export function buildDefaultEventDateOrder(today: string): SQL {
  return sql`
            (SELECT CASE WHEN s8.date_precision <> 'month' AND s8.display_start_date < ${today}
                         THEN COALESCE(s8.display_end_date, s8.display_start_date) END
               FROM schedules s8
              WHERE s8.event_id = ${events.id}
                AND s8.is_display
                AND COALESCE(s8.display_end_date, s8.display_start_date) >= ${today}
              ORDER BY ${nextSortTimestampSql('s8')} ASC
              LIMIT 1) ASC NULLS LAST,
            COALESCE(
              (SELECT ${nextSortTimestampSql('s2')} FROM schedules s2
                WHERE s2.event_id = ${events.id}
                  AND s2.is_display
                  AND COALESCE(s2.display_end_date, s2.display_start_date) >= ${today}
                ORDER BY ${nextSortTimestampSql('s2')} ASC
                LIMIT 1),
              (SELECT ${nextSortTimestampSql('s3')} FROM schedules s3
                WHERE s3.event_id = ${events.id} AND s3.is_main_schedule = true AND s3.is_display
                ORDER BY ${nextSortTimestampSql('s3')} ASC
                LIMIT 1),
              (SELECT ${nextSortTimestampSql('s4')} FROM schedules s4
                WHERE s4.event_id = ${events.id} AND s4.is_display
                ORDER BY ${nextSortTimestampSql('s4')} ASC
                LIMIT 1)
            ) ASC,
            ${events.id} ASC
          `;
}
