/**
 * Story 11.33 part B: the display rule of a `month` schedule row (`datePrecision: 'month'`, a whole month stored as its first to last day).
 * Pure rule, no clock, no React, no DB: `getMonthDateParts` says which month a row stands for (or `null`, so a `day` row and a malformed
 * `month` row keep the normal date line); `getMonthRowStatus` says where `now` stands against that month in the venue zone.
 *
 * Owner rule Q-f (2026-12-24): before the month "upcoming" (no countdown); during it, first to last day inclusive, "this month"; after its
 * last day "ended". Never "today" and never live.
 */
import { isWholeMonthRange } from './normalize-month-schedule.js';
import { isRealCalendarDay, localDay } from './dummy-date-label.js';

export type MonthRowStatus = 'UPCOMING' | 'THIS_MONTH' | 'ENDED';

export interface MonthDateScheduleInput {
  stage?: string | null;
  datePrecision?: string | null;
  displayStartDate?: string | null;
  displayEndDate?: string | null;
  eventStartDate: string;
  eventEndDate?: string | null;
}

export interface MonthDateParts {
  stage: string;
  /** The month the row stands for (`YYYY-MM-01`, its first day). */
  month: string;
  /** The last day of that month (`YYYY-MM-DD`). */
  lastDay: string;
}

/** The month parts of a `month` row, or `null` for a `day` row, a missing precision or dates that are not one whole month. */
export function getMonthDateParts(schedule: MonthDateScheduleInput): MonthDateParts | null {
  if (schedule.datePrecision !== 'month') return null;
  const start = schedule.displayStartDate ?? schedule.eventStartDate;
  const end = schedule.displayEndDate ?? schedule.eventEndDate ?? null;
  if (!isRealCalendarDay(start) || !isRealCalendarDay(end) || !isWholeMonthRange(start, end)) return null;
  return { stage: schedule.stage ?? 'event', month: start, lastDay: end };
}

/** `now` against the month, in `timeZone` (an invalid zone uses the runtime zone). An invalid instant reads as upcoming. */
export function getMonthRowStatus(parts: Pick<MonthDateParts, 'month' | 'lastDay'>, now: Date, timeZone: string | undefined): MonthRowStatus {
  const today = localDay(now, timeZone);
  if (today === null || today < parts.month) return 'UPCOMING';
  return today <= parts.lastDay ? 'THIS_MONTH' : 'ENDED';
}
