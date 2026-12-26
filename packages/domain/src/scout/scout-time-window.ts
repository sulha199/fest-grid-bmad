// Story 16.4 (AC 4; scout-shared-contracts.md 6.2): the condition of each Scout time window. `TODAY` and
// `NEXT_7_DAYS` are the existing `buildTemporalCondition`, unchanged; `THIS_WEEKEND` and `THIS_MONTH` are
// built here. Every day and the `notEnded` clock come from the viewer's zone, never from the UTC date.
import type { QueryCondition } from '../query/queryDsl.js';
import { buildNotEndedCondition, buildTemporalCondition, resolveTodayISO } from '../events/buildEventsQueryCondition.js';

const DAY_MS = 86_400_000;

const toISODate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * `THIS_WEEKEND`: from the later of today and Saturday to Sunday of the Monday-based week of today
 * (on a Sunday `from` equals `to`).
 */
function buildThisWeekendCondition(now: Date, timezone: string): QueryCondition {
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

/**
 * `THIS_MONTH`: the first to the last day of the viewer's month. `pastCutoff` hides rows that ended
 * before today in the schedule's own zone; a month-only event matches only when the window holds the
 * whole month (the SQL rule of `drizzle-where.ts`), so it is found on the last day of the month.
 */
function buildThisMonthCondition(now: Date, timezone: string): QueryCondition {
  const today = resolveTodayISO(now, timezone);
  const [year, month] = today.split('-').map(Number);
  return {
    operator: 'and',
    conditions: [
      {
        field: 'scheduleDateRange',
        operator: 'overlaps',
        value: {
          from: `${today.slice(0, 8)}01`,
          to: toISODate(Date.UTC(year, month, 0)), // day 0 of the next month = last day of this one
          pastCutoff: { instant: now.toISOString(), hidePastEventsAfterDays: 0 },
        },
      },
      buildNotEndedCondition(now, timezone),
    ],
  };
}

/** `undefined` for a value that is not one of the four windows: the caller leaves the whole filter out. */
export function buildScoutTimeCondition(time: string, now: Date, timezone: string): QueryCondition | undefined {
  switch (time) {
    case 'TODAY':
    case 'NEXT_7_DAYS':
      return buildTemporalCondition(time, now, timezone);
    case 'THIS_WEEKEND':
      return buildThisWeekendCondition(now, timezone);
    case 'THIS_MONTH':
      return buildThisMonthCondition(now, timezone);
    default:
      return undefined;
  }
}
