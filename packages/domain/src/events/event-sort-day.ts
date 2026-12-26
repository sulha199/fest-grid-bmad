import { selectDisplaySchedule, type SelectableSchedule } from './selectDisplaySchedule.js';
import { isFlaggedMode, isMonthRow, normalizeSortTime, scheduleSortKey, scheduleStartDate } from './schedule-sort-key.js';

/**
 * Story 16.2 (AD-70 rule 3, contracts 6.4): the day an event stands under in the default order, for the viewer's day.
 *
 *  - `kind`: `month` for a month-only row (it sorts after the dated rows of its month), else `day`.
 *  - `date`: the DISPLAY start date of the chosen row (for a month, its first day): the date a label or a card shows.
 *  - `startTime`: `HH:MM:SS` of the chosen row, or `null` when it has none (or the text is unreadable, or the row is a month).
 *  - `sortKey`: comparable text, the same value and the same order as the SQL key without the event id
 *    (`nextSortTimestampSql` in `apps/backend/src/lib/events/event-list-conditions.ts`; a month row sorts by its last day).
 */
export interface EventSortDay {
  kind: 'day' | 'month';
  date: string;
  startTime: string | null;
  sortKey: string;
}

/**
 * The row an event is sorted and shown by is `selectDisplaySchedule(schedules, now, viewerTimezone)`; this reads its day, time and
 * sort key. `null` when the event has no schedule to show (no rows, or every row hidden).
 */
export function resolveEventSortDay(
  schedules: SelectableSchedule[] | null | undefined,
  now: Date,
  viewerTimezone: string
): EventSortDay | null {
  const pick = selectDisplaySchedule(schedules, now, viewerTimezone);
  if (!pick) return null;
  // `pick` exists, so `schedules` is a non-empty array.
  const flaggedMode = isFlaggedMode(schedules as SelectableSchedule[]);
  const month = isMonthRow(pick);
  const time = month ? null : normalizeSortTime(pick.eventStartTime);
  return {
    kind: month ? 'month' : 'day',
    date: scheduleStartDate(pick, flaggedMode),
    startTime: time === null ? null : time.slice(0, 8),
    sortKey: scheduleSortKey(pick, flaggedMode),
  };
}
