import { resolveTodayISO } from './buildEventsQueryCondition.js';
import { resolveEventSortDay } from './event-sort-day.js';
import { selectDisplaySchedule, type SelectableSchedule } from './selectDisplaySchedule.js';

/**
 * Story 16.10 (AD-70 rule 3, contracts 6.4 and 8.5): the day groups of the Scout list.
 *
 * A group is a run of NEIGHBOURS with the same sort day: the function never reorders (the order is the server's). `rows[i]` is the schedule
 * row chosen for `events[i]`: `selectDisplaySchedule(schedules, now, viewerTimezone)`, the row `resolveEventSortDay` reads. The heading and the
 * card under it use that one row (owner, 2026-12-30). An event with no displayable row is left out.
 */
export interface EventDayGroup<T extends { schedules?: SelectableSchedule[] | null }> {
  /** Unique inside one result, even when a non-date-ordered list repeats a day. */
  key: string;
  kind: 'day' | 'month';
  /**
   * `YYYY-MM-DD`: the sort date of a `day` group, the first day of the month of a `month` group, and the END date of a running group
   * (owner, 2026-12-30: running events are grouped by end date, soonest first, above today).
   */
  date: string;
  /** The event began before the viewer's day and has not ended (`resolveEventSortDay`): the group is headed by its end date. */
  isRunning: boolean;
  /** A running group whose end date is the viewer's day ("Still running · ends today"). */
  endsToday: boolean;
  isToday: boolean;
  isTomorrow: boolean;
  events: T[];
  rows: NonNullable<T['schedules']>[number][];
}

/** The calendar day after `date` (`YYYY-MM-DD`), by UTC arithmetic: no zone is involved in adding one calendar day. */
function nextCalendarDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export function groupEventsByDay<T extends { schedules?: SelectableSchedule[] | null }>(
  events: readonly T[],
  now: Date,
  viewerTimezone: string
): EventDayGroup<T>[] {
  const today = resolveTodayISO(now, viewerTimezone);
  const tomorrow = nextCalendarDay(today);
  const groups: EventDayGroup<T>[] = [];
  const seenKeys = new Map<string, number>();
  let current: EventDayGroup<T> | null = null;

  for (const event of events) {
    const sortDay = resolveEventSortDay(event.schedules, now, viewerTimezone);
    if (sortDay === null) continue;
    // `sortDay` exists, so `event.schedules` is a non-empty array and the same call finds the row.
    const row = selectDisplaySchedule(event.schedules as NonNullable<T['schedules']>, now, viewerTimezone) as NonNullable<T['schedules']>[number];
    const isRunning = sortDay.isRunning;
    const date = isRunning ? (sortDay.endDate as string) : sortDay.kind === 'month' ? `${sortDay.date.slice(0, 7)}-01` : sortDay.date;
    const base = `${isRunning ? 'running' : sortDay.kind}:${date}`;
    if (current !== null && current.isRunning === isRunning && current.kind === sortDay.kind && current.date === date) {
      current.events.push(event);
      current.rows.push(row);
      continue;
    }
    const seen = seenKeys.get(base) ?? 0;
    seenKeys.set(base, seen + 1);
    current = {
      key: seen === 0 ? base : `${base}#${seen + 1}`,
      kind: sortDay.kind,
      date,
      isRunning,
      endsToday: isRunning && date === today,
      isToday: !isRunning && sortDay.kind === 'day' && date === today,
      isTomorrow: !isRunning && sortDay.kind === 'day' && date === tomorrow,
      events: [event],
      rows: [row],
    };
    groups.push(current);
  }
  return groups;
}
