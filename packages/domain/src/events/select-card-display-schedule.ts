import { selectDisplaySchedule, type SelectableSchedule } from './selectDisplaySchedule.js';
import { resolveTodayISO } from './buildEventsQueryCondition.js';
import { getDummyDateLabelParts, isDummyDateLabelActive, type DummyDateLabelScheduleInput } from './dummy-date-label.js';
import { resolveScheduleTimezone, type ScheduleTimezoneSource } from './resolve-schedule-timezone.js';

export type CardSelectableSchedule = SelectableSchedule & DummyDateLabelScheduleInput & ScheduleTimezoneSource;

/**
 * Story 11.14 (review round 1): the schedule a GRID CARD displays. `selectDisplaySchedule` (shared with the backend sort, Story 2.7)
 * chooses by the viewer's day (the UTC day when no zone is given); the dummy-date label stays through the last day of its row in the VENUE zone. Near the day boundary the two
 * can disagree, so the card corrects the row choice for flagged label rows only (the backend sort has no such correction).
 *
 *  - A chosen label row whose label is already over in its venue zone (east of UTC, the UTC day has not turned yet) is skipped: the
 *    next row is chosen as if it did not exist (if no other row exists, it stays, and the card simply has no label).
 *  - A label row that is still active in its venue zone but already past by the UTC day (west of UTC) is brought back: it competes
 *    for the earliest start with the chosen row (or replaces a fallback row that is not upcoming).
 *
 * `fallbackTimezone` is the viewer/app zone the card itself falls back to when the row's zone is not RESOLVED. Story 16.2: it is also
 * the viewer's zone handed to the base chooser, so the card shows the date the list is sorted by (the viewer's day, AD-70 rule 3), and the
 * correction below compares a row's end with that SAME day, so the two cannot disagree. With no zone both count the UTC day, as before.
 */
export function selectCardDisplaySchedule<T extends CardSelectableSchedule>(
  schedules: T[] | null | undefined,
  now: Date = new Date(),
  fallbackTimezone?: string,
  /** The base row chooser (default `selectDisplaySchedule`); a caller passes it so its own tests can observe the choice. */
  select: typeof selectDisplaySchedule = selectDisplaySchedule
): T | null {
  // With no zone the base chooser is called as before (two arguments): a caller's spy on it sees the same call.
  const choose = (pool: T[]) => (fallbackTimezone === undefined ? select(pool, now) : select(pool, now, fallbackTimezone));
  const zoneOf = (s: T) => resolveScheduleTimezone(s) ?? fallbackTimezone;
  const labelOf = (s: T) => getDummyDateLabelParts(s);
  const isActiveLabelRow = (s: T) => {
    const parts = labelOf(s);
    return parts !== null && isDummyDateLabelActive(parts.lastDay, now, zoneOf(s));
  };
  const isOverLabelRow = (s: T) => labelOf(s) !== null && !isActiveLabelRow(s);

  const all = schedules ?? [];
  // An invalid instant means "no label" (as in `isDummyDateLabelActive` and `selectDisplaySchedule`): the base choice stands.
  if (Number.isNaN(now.getTime())) return choose(all);
  let pool = all;
  let pick = choose(pool);
  const firstPick = pick;
  while (pick && isOverLabelRow(pick)) {
    pool = pool.filter((s) => s !== pick);
    pick = choose(pool);
  }
  // Nothing left to choose once the over label rows are skipped (no rows, or only hidden rows): the first choice stays.
  if (!pick) return firstPick;

  const chooserToday = resolveTodayISO(now, fallbackTimezone);
  const startOf = (s: T) => s.displayStartDate ?? s.eventStartDate;
  const endOf = (s: T) => s.displayEndDate ?? s.eventEndDate ?? startOf(s);
  const rescued = all.filter((s) => s !== pick && s.isDisplay !== false && endOf(s) < chooserToday && isActiveLabelRow(s));
  if (rescued.length === 0) return pick;

  const candidates = endOf(pick) >= chooserToday || isActiveLabelRow(pick) ? [pick, ...rescued] : rescued;
  return [...candidates].sort(
    (a, b) => startOf(a).localeCompare(startOf(b)) || (a.eventStartTime ?? '99').localeCompare(b.eventStartTime ?? '99')
  )[0];
}
