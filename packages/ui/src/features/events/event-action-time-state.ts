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
}

const STARTS_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * TEMPORARY (owner, 2026-12-04, Story 12.5 AC 4): only rows the title rule classifies as stage `event` may make the state LIVE or
 * STARTS_SOON, because the web cannot read the stored schedule stage yet (Story 11.4) and every stored row is still `event`.
 * Remove this step, and the `classifyEventStages` call, with the story that lets the web read the stored stage.
 */
function selectEventStageRows<T extends EventActionTimeStateSchedule>(schedules: readonly T[]): T[] {
  const stages = classifyEventStages(
    schedules.map((s) => ({ title: s.title ?? null, startDate: s.eventStartDate, endDate: s.eventEndDate ?? null })),
  );
  return schedules.filter((_, index) => stages[index] === 'event');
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
