import { resolveScheduleTimezone } from '@festgrid/domain/events';
import { combineDateTime, isEventEnded } from './format-event-date';
import type { EventActionTimeStateSchedule } from './event-action-time-state';

/** Story 11.25 (PB7): the time badge of one schedule row. */
export type ScheduleTimeState = 'NOW' | 'UPCOMING' | 'ENDED';

/**
 * One row's own time state, from the same helpers the card badge uses (`isEventEnded`, `combineDateTime`): no second definition of
 * "ended". The row is read in its own RESOLVED zone, else the viewer zone; a date with no time is 00:00 in that zone. `now` is passed
 * in (no clock here).
 */
export function getScheduleTimeState(
  schedule: EventActionTimeStateSchedule,
  now: Date,
  viewerTimezone: string | undefined,
): ScheduleTimeState {
  // A row with no start date (bad data) has no time to compare: it reads as upcoming, never a crash.
  if (!schedule.eventStartDate) return 'UPCOMING';
  const zone = resolveScheduleTimezone(schedule) ?? viewerTimezone;
  if (isEventEnded(now, zone, schedule.eventStartDate, schedule.eventStartTime, schedule.eventEndDate, schedule.eventEndTime)) {
    return 'ENDED';
  }
  return combineDateTime(schedule.eventStartDate, schedule.eventStartTime, zone).getTime() <= now.getTime() ? 'NOW' : 'UPCOMING';
}
