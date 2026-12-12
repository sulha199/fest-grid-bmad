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
}

function toUtcDateOnly(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Story 2.7 — pick the schedule used to display a single event (and, in the
 * backend, its default sort key).
 *
 * Rule (shared with the backend `Query.events` ORDER BY subquery in
 * `apps/backend/src/schema/resolvers.ts` — keep the two in sync):
 *   1. Prefer the next-upcoming schedule — among schedules that are still
 *      ongoing or upcoming (end date >= now, falling back to the start date
 *      when no end date is known), take the one with the earliest start date,
 *      breaking same-date ties by the earliest eventStartTime (NULLs last).
 *   2. If no schedule is upcoming, fall back to the main schedule
 *      (isMainSchedule = true). Since Story 11.13 that flag is derived by
 *      `computeDisplayFlags` (one row per event), not the model's value.
 *   3. If there is still no main schedule, fall back to the schedule with the
 *      earliest start date among all considered schedules (same time tie-break).
 *
 * Two modes (Story 11.13, AD-58 Rule 3):
 *   - Flagged-rows mode: when any schedule carries `isDisplay`, only rows with
 *     `isDisplay !== false` are considered and dates come from
 *     `displayStartDate` / `displayEndDate` (falling back to the real dates when
 *     a display field is absent). No flagged row means no display schedule (null).
 *   - Real-date mode: when no schedule carries `isDisplay` (an older cached
 *     payload) it behaves exactly as before, on the real dates.
 *
 * Dates are compared as 'YYYY-MM-DD' strings (which order lexicographically
 * like dates) against a UTC "now", mirroring the UTC-day math used by
 * `buildDefaultEventVisibilityConditions`. `now` defaults to `new Date()` but
 * is injectable for deterministic tests.
 */
export function selectDisplaySchedule<T extends SelectableSchedule>(
  schedules: T[] | null | undefined,
  now: Date = new Date()
): T | null {
  if (!schedules || schedules.length === 0) {
    return null;
  }

  const flaggedMode = schedules.some((s) => s.isDisplay !== undefined);
  const considered = flaggedMode ? schedules.filter((s) => s.isDisplay !== false) : schedules;
  if (considered.length === 0) {
    return null;
  }
  const startOf = (s: SelectableSchedule): string => (flaggedMode ? (s.displayStartDate ?? s.eventStartDate) : s.eventStartDate);
  const endOf = (s: SelectableSchedule): string => (flaggedMode ? (s.displayEndDate ?? s.eventEndDate ?? startOf(s)) : (s.eventEndDate ?? s.eventStartDate));

  const today = toUtcDateOnly(now);

  const upcoming = considered.filter((s) => endOf(s) >= today);

  if (upcoming.length > 0) {
    return [...upcoming].sort((a, b) => byEarliestStart(a, b, startOf))[0];
  }

  // `considered` is non-empty here (guarded above), so the sorted copy always has a first element.
  return considered.find((s) => s.isMainSchedule) || [...considered].sort((a, b) => byEarliestStart(a, b, startOf))[0];
}

/**
 * Compare two schedules so the "earliest-start" wins: ascending by start date
 * (real or display), then ascending by eventStartTime with NULLs sorted last —
 * mirroring the SQL `ORDER BY ... event_start_time ASC NULLS LAST` used by the
 * backend `Query.events` sort subquery.
 */
function byEarliestStart(a: SelectableSchedule, b: SelectableSchedule, startOf: (s: SelectableSchedule) => string): number {
  const dateCmp = startOf(a).localeCompare(startOf(b));
  if (dateCmp !== 0) {
    return dateCmp;
  }

  const timeA = a.eventStartTime ?? null;
  const timeB = b.eventStartTime ?? null;
  if (timeA === timeB) {
    return 0;
  }
  if (timeA === null) {
    return 1; // NULLs last
  }
  if (timeB === null) {
    return -1; // NULLs last
  }
  return timeA.localeCompare(timeB);
}
