import { createEvents, type DateArray, type EventAttributes } from 'ics';
import type { CalendarEntry } from '@festgrid/domain/events';
import { DEFAULT_DURATION_HOURS, toCalendarDates } from './instants';

const dayArray = (day: string): DateArray => {
  const [year, month, date] = day.split('-').map(Number);
  return [year, month, date];
};

const timeArray = (value: Date): DateArray => [
  value.getUTCFullYear(),
  value.getUTCMonth() + 1,
  value.getUTCDate(),
  value.getUTCHours(),
  value.getUTCMinutes(),
];

function toIcsEvent(entry: CalendarEntry): EventAttributes {
  const base = {
    uid: `${entry.scheduleId}@festdaily.app`,
    productId: 'FestDaily',
    title: entry.title,
    description: entry.description,
    location: entry.location,
    url: entry.url,
  };
  const dates = toCalendarDates(entry.timing);
  if (dates.allDay) return { ...base, start: dayArray(dates.startDate), end: dayArray(dates.endDate) };
  // 'utc' writes `...Z`; 'local' writes the wall-clock digits as they are.
  const type = dates.utc ? ('utc' as const) : ('local' as const);
  const start = { start: timeArray(dates.start), startInputType: type, startOutputType: type };
  return dates.end
    ? { ...base, ...start, end: timeArray(dates.end), endInputType: type, endOutputType: type }
    : { ...base, ...start, duration: { hours: DEFAULT_DURATION_HOURS } };
}

export function buildIcsCalendar(entries: CalendarEntry[]): string {
  const { error, value } = createEvents(entries.map(toIcsEvent));
  if (error || !value) {
    console.error('ICS ValidationError:', error);
    throw error || new Error('Failed to generate ICS');
  }
  return value;
}
