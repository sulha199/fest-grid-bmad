import type { SelectableSchedule } from './selectDisplaySchedule.js';

/**
 * Story 16.2 (AD-70 rule 1, contracts 6.4): the ONE sort key of a schedule row, shared by `selectDisplaySchedule` (which row an event
 * shows) and `resolveEventSortDay` (the day it stands under). It is the same value as the SQL `nextSortTimestampSql`
 * (`apps/backend/src/lib/events/event-list-conditions.ts`): `<sort date>T<time>`, fixed width, so plain text comparison orders it.
 * The parity test in `apps/backend` keeps the two equal. Internal to this folder: not exported from the barrel.
 */

/** A day row without a start time comes after the timed rows of its day. */
export const UNTIMED_SORT_TIME = '23:59:59.999998';
/** A `month` row comes after every dated row of its month (it already sorts by the month's last day). */
export const MONTH_SORT_TIME = '23:59:59.999999';

const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6})\d*)?)?$/;

/**
 * Postgres `time` reaches the web as `HH:MM:SS` (it may carry fractions) and fixtures use `HH:MM`. Returns one comparable shape,
 * `HH:MM:SS.ffffff`, or `null` for an unreadable string (counts as "no time").
 */
export function normalizeSortTime(raw: string | null | undefined): string | null {
  const match = TIME_PATTERN.exec((raw ?? '').trim());
  if (!match) return null;
  const [, hh, mm, ss = '00', fraction = ''] = match;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
  return `${hh}:${mm}:${ss}.${fraction.padEnd(6, '0')}`;
}

/** Flagged-rows mode (Story 11.13): any schedule carries `isDisplay`. */
export function isFlaggedMode(schedules: readonly SelectableSchedule[]): boolean {
  return schedules.some((s) => s.isDisplay !== undefined);
}

/** The start and end date the chooser reads from a row (display dates in flagged mode, the real dates otherwise). */
export function scheduleStartDate(s: SelectableSchedule, flaggedMode: boolean): string {
  return flaggedMode ? (s.displayStartDate ?? s.eventStartDate) : s.eventStartDate;
}
export function scheduleEndDate(s: SelectableSchedule, flaggedMode: boolean): string {
  return flaggedMode ? (s.displayEndDate ?? s.eventEndDate ?? scheduleStartDate(s, true)) : (s.eventEndDate ?? s.eventStartDate);
}

/** The month rule mirrors the SQL by `datePrecision` alone (a malformed month row still counts as a month there). */
export function isMonthRow(s: SelectableSchedule): boolean {
  return s.datePrecision === 'month';
}

/** The date a row sorts by: a month row by its LAST day (`COALESCE(display end, display start)`), any other row by its start date. */
export function scheduleSortDate(s: SelectableSchedule, flaggedMode: boolean): string {
  if (!isMonthRow(s)) return scheduleStartDate(s, flaggedMode);
  // Flagged mode reads the display columns like the SQL (`COALESCE(display_end_date, display_start_date)`); a payload without them
  // (an older cache) falls back to the real dates, as `scheduleStartDate` and `scheduleEndDate` do.
  return flaggedMode ? (s.displayEndDate ?? s.displayStartDate ?? s.eventEndDate ?? s.eventStartDate) : (s.eventEndDate ?? s.eventStartDate);
}

/** The time a row sorts by, as `HH:MM:SS.ffffff`. */
export function scheduleSortTime(s: SelectableSchedule): string {
  if (isMonthRow(s)) return MONTH_SORT_TIME;
  return normalizeSortTime(s.eventStartTime) ?? UNTIMED_SORT_TIME;
}

/** The sort key of one row: `<sort date>T<time>`. */
export function scheduleSortKey(s: SelectableSchedule, flaggedMode: boolean): string {
  return `${scheduleSortDate(s, flaggedMode)}T${scheduleSortTime(s)}`;
}

/** Code-unit comparison of two sort keys (never a locale compare: the keys are fixed-width ASCII, like the SQL `timestamp`). */
export function compareSortKeys(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
