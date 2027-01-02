import { fromZonedTime } from 'date-fns-tz';
import type { CalendarTiming } from '@festgrid/domain/events';

/**
 * The dates of one entry, ready to format. All-day dates stay `YYYY-MM-DD` (end exclusive). Timed dates are `Date`s read with UTC getters:
 * a real instant when `utc` is true (the venue zone is trusted), else the venue wall-clock time with no zone ("floating").
 * `end` is null when the entry has no usable end; the caller then applies `DEFAULT_DURATION_HOURS`.
 */
export type CalendarDates =
  | { allDay: true; startDate: string; endDate: string }
  | { allDay: false; utc: boolean; start: Date; end: Date | null };

export const DEFAULT_DURATION_HOURS = 2;

export function toCalendarDates(timing: CalendarTiming): CalendarDates {
  if (timing.allDay) return timing;
  const { timezone } = timing;
  const read = (wall: string) => (timezone ? fromZonedTime(`${wall}:00`, timezone) : new Date(`${wall}:00Z`));
  const start = read(timing.start);
  const end = timing.end ? read(timing.end) : null;
  // A clock change can put the end at or before the start: then there is no usable end.
  return { allDay: false, utc: timezone !== undefined, start, end: end && end > start ? end : null };
}
