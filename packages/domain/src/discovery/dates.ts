import type { DiscoveryCandidate } from './types.js';

// Unit conversions, not ranking numbers.
const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;
const DAYS_PER_WEEK = 7;
const SUNDAY_SHIFT = DAYS_PER_WEEK - 1;

/** `yyyy-mm-dd` as a whole day count since 1970-01-01 (UTC, no zone enters). */
function dayNumber(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** Whole calendar days from `fromIso` to `toIso` (negative when `toIso` is earlier). */
export function daysBetween(fromIso: string, toIso: string): number {
  return dayNumber(toIso) - dayNumber(fromIso);
}

/**
 * The Monday of the ISO week of a `yyyy-mm-dd` date, as a day count. Sorting by it sorts by ISO
 * week, also across a year boundary (2026-12-28 and 2027-01-01 are both in ISO week 53 of 2026).
 */
export function isoWeekStart(isoDate: string): number {
  const day = dayNumber(isoDate);
  const weekday = new Date(day * MS_PER_DAY).getUTCDay();
  return day - ((weekday + SUNDAY_SHIFT) % DAYS_PER_WEEK);
}

/** Hours between two instants given as ISO strings (positive when `laterIso` is later). */
export function hoursBetween(earlierIso: string, laterIso: string): number {
  return (Date.parse(laterIso) - Date.parse(earlierIso)) / MS_PER_HOUR;
}

export function daysBetweenInstants(earlierMs: number, laterMs: number): number {
  return (laterMs - earlierMs) / MS_PER_DAY;
}

/** -1, 0 or 1 for two strings, by code unit (never by locale). */
export function compareText(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

/**
 * The date order used everywhere: start date ascending, a null date last; on the same date a
 * day-precision event before a month-precision one (AD-64 rule 9); then the id.
 */
export function compareByDate(a: DiscoveryCandidate, b: DiscoveryCandidate): number {
  if (a.startDate !== b.startDate) {
    if (a.startDate === null) return 1;
    if (b.startDate === null) return -1;
    return compareText(a.startDate, b.startDate);
  }
  if (a.datePrecision !== b.datePrecision) return a.datePrecision === 'day' ? -1 : 1;
  return compareText(a.id, b.id);
}

/**
 * "Starts within `days` days": a day-precision date `0..days` days after the viewer's day. A
 * month-only date, a null date and an event that already started never qualify (AD-64 rule 9).
 */
export function startsWithin(candidate: DiscoveryCandidate, today: string, days: number): boolean {
  if (candidate.datePrecision !== 'day' || candidate.startDate === null) return false;
  const away = daysBetween(today, candidate.startDate);
  return away >= 0 && away <= days;
}
