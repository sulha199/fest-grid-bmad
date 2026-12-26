import { resolveTodayISO } from './buildEventsQueryCondition.js';
import { compareSortKeys, isFlaggedMode, scheduleEndDate, scheduleSortKey } from './schedule-sort-key.js';

/**
 * A minimal, structural shape of a schedule row sufficient to pick the display
 * schedule. Both the UI's `EventListViewScheduleShape` and richer schedule
 * objects satisfy this structurally.
 */
export interface SelectableSchedule {
  id?: string | null;
  isMainSchedule: boolean;
  eventStartDate: string;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  eventEndTime?: string | null;
  ticketPrice?: string | number | null;
  /** Story 11.13: `schedules.is_display`. When present, only flagged rows are considered (see `selectDisplaySchedule`). */
  isDisplay?: boolean | null;
  /** Story 11.13: the generated `schedules.display_start_date` / `display_end_date` (null for an unflagged row). */
  displayStartDate?: string | null;
  displayEndDate?: string | null;
  /** Story 16.2 (AD-58, AD-70): `schedules.date_precision` (`day` or `month`). A `month` row sorts by the LAST day of its month. */
  datePrecision?: string | null;
}

/**
 * Story 2.7 — pick the schedule used to display a single event (and, in the
 * backend, its default sort key).
 *
 * Rule (shared with the backend `Query.events` ORDER BY subqueries in
 * `apps/backend/src/lib/events/event-list-conditions.ts` (`buildDefaultEventDateOrder`) — keep the two in sync; the parity test
 * `event-sort-order.parity.test.ts` runs both on the same fixtures):
 *   1. Prefer the next-upcoming schedule — among schedules that are still
 *      ongoing or upcoming (end date >= the viewer's day, falling back to the
 *      start date when no end date is known), take the one with the smallest
 *      sort key (date, then start time, an untimed row after the timed rows of
 *      its day; see `schedule-sort-key.ts`).
 *   2. If no schedule is upcoming, fall back to the main schedule
 *      (isMainSchedule = true). Since Story 11.13 that flag is derived by
 *      `computeDisplayFlags` (one row per event), not the model's value.
 *   3. If there is still no main schedule, fall back to the schedule with the
 *      smallest sort key among all considered schedules.
 *
 * Two modes (Story 11.13, AD-58 Rule 3):
 *   - Flagged-rows mode: when any schedule carries `isDisplay`, only rows with
 *     `isDisplay !== false` are considered and dates come from
 *     `displayStartDate` / `displayEndDate` (falling back to the real dates when
 *     a display field is absent). No flagged row means no display schedule (null).
 *   - Real-date mode: when no schedule carries `isDisplay` (an older cached
 *     payload) it behaves exactly as before, on the real dates.
 *
 * Story 16.2 (AD-70 rule 3): a `month` row (`datePrecision`) sorts by the LAST day of its month, after the dated rows of
 * that month, as the SQL does.
 *
 * Dates are compared as 'YYYY-MM-DD' strings (which order lexicographically
 * like dates). "Today" is the viewer's day in `viewerTimezone` (Story 16.2); with no zone
 * it is the UTC day of `now`, as before, mirroring `buildDefaultEventVisibilityConditions`. An invalid zone
 * degrades to the UTC day (`resolveTodayISO`). `now` defaults to `new Date()` but
 * is injectable for deterministic tests.
 */
export function selectDisplaySchedule<T extends SelectableSchedule>(
  schedules: T[] | null | undefined,
  now: Date = new Date(),
  viewerTimezone?: string
): T | null {
  if (!schedules || schedules.length === 0) {
    return null;
  }

  const flaggedMode = isFlaggedMode(schedules);
  const considered = flaggedMode ? schedules.filter((s) => s.isDisplay !== false) : schedules;
  if (considered.length === 0) {
    return null;
  }
  const today = resolveTodayISO(now, viewerTimezone);
  const bySortKey = (a: SelectableSchedule, b: SelectableSchedule): number =>
    compareSortKeys(scheduleSortKey(a, flaggedMode), scheduleSortKey(b, flaggedMode));

  const upcoming = considered.filter((s) => scheduleEndDate(s, flaggedMode) >= today);

  if (upcoming.length > 0) {
    return [...upcoming].sort(bySortKey)[0];
  }

  // `considered` is non-empty here (guarded above), so the sorted copy always has a first element.
  return considered.find((s) => s.isMainSchedule) || [...considered].sort(bySortKey)[0];
}
