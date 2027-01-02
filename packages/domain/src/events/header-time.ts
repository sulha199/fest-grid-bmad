// Story 18.2 (AC 6 to 9; AD-78): the time choices of an event list header (Any, Today, Tomorrow, Weekend, one
// date). One pure parser for `?temporal=` and one builder that every list page shares. The days are the viewer's
// (FR140): "today" comes from the viewer's zone, never from the UTC date. Every condition is wrapped in a
// one-child `or` so no header value pins an exact date (`Query.events` reads `and` groups only), and the list
// keeps its default order (FR162).
import type { QueryCondition } from '../query/queryDsl.js';
import { buildNotEndedCondition, formatUtcDate, resolveTodayISO } from './zoned-date.js';

/** `yyyy-mm-dd` of one calendar day. */
export type HeaderTimeDate = `${number}-${number}-${number}`;

/** A header time choice other than Any (Any is no value). */
export type HeaderTimeValue = 'TODAY' | 'TOMORROW' | 'WEEKEND' | HeaderTimeDate;

export const HEADER_TIME_KEYWORDS = ['TODAY', 'TOMORROW', 'WEEKEND'] as const;

const DAY_MS = 86_400_000;
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

const toISODate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** True for a real calendar date written `yyyy-mm-dd` (`2027-02-30` and `2027-1-5` are not). */
export function isCalendarDate(raw: string): raw is HeaderTimeDate {
  const match = DATE_SHAPE.exec(raw);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  // The round trip rejects `2027-02-30` and a year 0000 to 0099 (`Date.UTC` reads those as 1900 to 1999).
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * The `?temporal=` value as a header choice, or `null` when it opens as Any: an unknown string, `NEXT_7_DAYS`,
 * an impossible date, or a date before `todayISO` (the viewer's today). Pure: no clock and no `Date` parsing of
 * the text (FE-42.3).
 */
export function parseHeaderTime(raw: string | null | undefined, todayISO: string): HeaderTimeValue | null {
  if (!raw) return null;
  if ((HEADER_TIME_KEYWORDS as readonly string[]).includes(raw)) return raw as HeaderTimeValue;
  if (!isCalendarDate(raw)) return null;
  return raw < todayISO ? null : raw;
}

/**
 * `THIS_WEEKEND` of Scout and `WEEKEND` of the header: from the later of today and Saturday to Sunday of the
 * Monday-based week of today (on a Sunday `from` equals `to`). Moved here from `scout-time-window.ts` unchanged.
 */
export function buildThisWeekendCondition(now: Date, timezone?: string | null): QueryCondition {
  const today = resolveTodayISO(now, timezone);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const daysSinceMonday = (new Date(todayMs).getUTCDay() + 6) % 7;
  const saturdayMs = todayMs + (5 - daysSinceMonday) * DAY_MS;
  const sundayMs = todayMs + (6 - daysSinceMonday) * DAY_MS;
  return {
    operator: 'and',
    conditions: [
      {
        field: 'scheduleDateRange',
        operator: 'overlaps',
        value: { from: toISODate(Math.max(todayMs, saturdayMs)), to: toISODate(sundayMs) },
      },
      buildNotEndedCondition(now, timezone),
    ],
  };
}

function overlapsDay(day: string): QueryCondition {
  return { field: 'scheduleDateRange', operator: 'overlaps', value: { from: day, to: day } };
}

/** Today: the day and the `notEnded` clock (the same condition as the `TODAY` temporal filter). */
function buildTodayCondition(now: Date, timezone: string | null | undefined, todayISO: string): QueryCondition {
  return { operator: 'and', conditions: [overlapsDay(todayISO), buildNotEndedCondition(now, timezone)] };
}

/**
 * The condition of one header choice, wrapped in a one-child `or` (AD-78 rule 3). A date equal to the viewer's
 * today is Today (running events first stay the rule). The date is never read from the clock.
 */
export function buildHeaderTimeCondition(value: HeaderTimeValue, now: Date, timezone?: string | null): QueryCondition {
  const todayISO = resolveTodayISO(now, timezone);
  let inner: QueryCondition;
  if (value === 'WEEKEND') {
    inner = buildThisWeekendCondition(now, timezone);
  } else if (value === 'TOMORROW') {
    inner = overlapsDay(formatUtcDate(new Date(Date.parse(`${todayISO}T00:00:00Z`) + DAY_MS)));
  } else if (value === 'TODAY' || value === todayISO) {
    inner = buildTodayCondition(now, timezone, todayISO);
  } else {
    inner = overlapsDay(value);
  }
  return { operator: 'or', conditions: [inner] };
}
