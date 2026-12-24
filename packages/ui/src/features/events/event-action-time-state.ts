import { classifyEventStages, resolveScheduleTimezone, type EventActionTimeState } from '@festgrid/domain/events';
import { combineDateTime, isEventEnded } from './format-event-date';

/** The part of a schedule the time state reads (a structural subset of `ScheduleDetail`). */
export interface EventActionTimeStateSchedule {
  title?: string | null;
  eventStartDate: string;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  eventEndTime?: string | null;
  timezone?: string | null;
  timezoneStatus?: string | null;
  /** Story 11.33: a `month` row states only a month, never a running day. Absent means `day`. */
  datePrecision?: string | null;
}

const STARTS_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * TEMPORARY (owner, 2026-12-04, Story 12.5 AC 4): only rows the title rule classifies as stage `event` may make the state LIVE or
 * STARTS_SOON, because the web cannot read the stored schedule stage yet (Story 11.4) and every stored row is still `event`.
 * Remove this step, and the `classifyEventStages` call, with the story that lets the web read the stored stage.
 * Story 11.33 (owner, 2026-12-24): a `month` row never makes the state LIVE or STARTS_SOON (its first day is a placeholder, not a start),
 * so it is left out here; it still counts for ENDED (after its last day) and otherwise reads UPCOMING, like the "This month" badge.
 */
function selectEventStageRows<T extends EventActionTimeStateSchedule>(schedules: readonly T[]): T[] {
  const stages = classifyEventStages(
    schedules.map((s) => ({ title: s.title ?? null, startDate: s.eventStartDate, endDate: s.eventEndDate ?? null })),
  );
  return schedules.filter((s, index) => stages[index] === 'event' && s.datePrecision !== 'month');
}

/**
 * ENDED | LIVE | STARTS_SOON | UPCOMING for the action panel. Each schedule is read in its own RESOLVED zone, else the viewer zone;
 * a date with no time is 00:00 in that zone. `now` is passed in (no clock here). ENDED means every schedule, of any stage, ended.
 * Known, accepted consequence (owner, 2026-12-06 review): an ended `event` row with a registration-stage row still running is not
 * ENDED and reads UPCOMING; it goes with the temporary stage rule above, until the stored stage (Story 11.4) is readable.
 */
export function getEventActionTimeState(
  schedules: readonly EventActionTimeStateSchedule[],
  now: Date,
  viewerTimezone: string | undefined,
): EventActionTimeState {
  if (schedules.length === 0) return 'UPCOMING';

  const zoneOf = (s: EventActionTimeStateSchedule) => resolveScheduleTimezone(s) ?? viewerTimezone;
  const hasEnded = (s: EventActionTimeStateSchedule) =>
    isEventEnded(now, zoneOf(s), s.eventStartDate, s.eventStartTime, s.eventEndDate, s.eventEndTime);

  if (schedules.every(hasEnded)) return 'ENDED';

  let soonest = Number.POSITIVE_INFINITY;
  for (const s of selectEventStageRows(schedules)) {
    if (hasEnded(s)) continue;
    const start = combineDateTime(s.eventStartDate, s.eventStartTime, zoneOf(s)).getTime();
    if (start <= now.getTime()) return 'LIVE';
    soonest = Math.min(soonest, start - now.getTime());
  }
  return soonest <= STARTS_SOON_WINDOW_MS ? 'STARTS_SOON' : 'UPCOMING';
}

export interface EventActionLiveEnd {
  /** The end date ("YYYY-MM-DD", venue time) of the running event-stage row that ends last, or null when no running row has one. */
  endDate: string | null;
}

/**
 * Layout fix L3 (AC 18): the end date for the LIVE status line. Looks at the same rows that can make the state LIVE (event stage,
 * started, not ended) and returns the one that ends last; `null` when nothing is running. `now` is passed in (no clock here). The
 * caller formats the date; it carries no zone because a date with no time is read as that calendar day.
 */
export function getEventActionLiveEnd(
  schedules: readonly EventActionTimeStateSchedule[],
  now: Date,
  viewerTimezone: string | undefined,
): EventActionLiveEnd | null {
  const zoneOf = (s: EventActionTimeStateSchedule) => resolveScheduleTimezone(s) ?? viewerTimezone;
  let running = false;
  let latest: { at: number; date: string } | null = null;
  for (const s of selectEventStageRows(schedules)) {
    const zone = zoneOf(s);
    if (isEventEnded(now, zone, s.eventStartDate, s.eventStartTime, s.eventEndDate, s.eventEndTime)) continue;
    if (combineDateTime(s.eventStartDate, s.eventStartTime, zone).getTime() > now.getTime()) continue;
    running = true;
    if (!s.eventEndDate) continue;
    const at = combineDateTime(s.eventEndDate, s.eventEndTime, zone).getTime();
    if (latest === null || at > latest.at) latest = { at, date: s.eventEndDate };
  }
  return running ? { endDate: latest?.date ?? null } : null;
}
