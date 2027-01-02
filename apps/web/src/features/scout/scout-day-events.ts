import { groupEventsByDay } from '@festgrid/domain/events';
import { mapDaysOfWeekToDomain } from '@/lib/day-of-week-mapping';
import type { ScoutEventItem } from './scout-list-requests';

/**
 * Story 16.10 (review round): the one place that turns the Scout list's GraphQL events into what `groupEventsByDay` reads, shared by the
 * page and the detail page's Next and Previous, so the two walk the same events. `groupEventsByDay` leaves out an event with no displayable
 * schedule row; `scoutEventsInDayOrder` returns exactly the events the page shows, in the page's order.
 */
export function withDomainSchedules(events: readonly ScoutEventItem[]) {
  return events.map((event) => ({
    ...event,
    schedules: (event.schedules ?? []).map((schedule) => ({ ...schedule, applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule.applicableDaysOfWeek) })),
  }));
}

export function scoutEventsInDayOrder<T extends ScoutEventItem>(events: readonly T[], now: Date, timezone: string): T[] {
  const shown = new Set(groupEventsByDay(withDomainSchedules(events), now, timezone).flatMap((group) => group.events.map((event) => event.id)));
  return events.filter((event) => shown.has(event.id));
}
