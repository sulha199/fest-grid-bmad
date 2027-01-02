/**
 * Story 11.33 (AD-58 planned amendment 1): a schedule whose date is only "May 2027" is stored as a `month` row, the first to the last day
 * of that month, both times null. Pure string and UTC arithmetic: no local-time `Date`, so the server's zone never moves a day.
 */

export interface MonthSchedule {
  startDate: string;
  endDate: string;
  startTime: null;
  endTime: null;
}

function lastDayOfMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one (UTC, so leap February and 30/31-day months are exact).
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The first and last day of the month of any `YYYY-MM-DD` date (the day part is ignored), times null. */
export function normalizeMonthSchedule(date: string): MonthSchedule {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const prefix = date.slice(0, 7);
  return {
    startDate: `${prefix}-01`,
    endDate: `${prefix}-${String(lastDayOfMonth(year, month)).padStart(2, '0')}`,
    startTime: null,
    endTime: null,
  };
}

/** True when `start` is the first and `end` the last day of one and the same month. */
export function isWholeMonthRange(start: string, end: string | null): boolean {
  if (end === null) return false;
  const whole = normalizeMonthSchedule(start);
  return whole.startDate === start && whole.endDate === end;
}
