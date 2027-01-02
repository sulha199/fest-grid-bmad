import type { CalendarEntry } from '@festgrid/domain/events';
import { DEFAULT_DURATION_HOURS, toCalendarDates } from './instants';

// Both hosts are constants: an entry only ever fills query parameters, so these links cannot lead anywhere else.
const GOOGLE_URL = 'https://calendar.google.com/calendar/render';
const OUTLOOK_URL = 'https://outlook.live.com/calendar/0/deeplink/compose';

// `%20`, not `+`: Outlook shows a `+` as it is.
const query = (params: Array<[string, string | undefined]>) =>
  params
    .filter((p): p is [string, string] => !!p[1])
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');

function range(entry: CalendarEntry) {
  const dates = toCalendarDates(entry.timing);
  if (dates.allDay) return { allDay: true, start: dates.startDate, end: dates.endDate };
  const end = dates.end ?? new Date(dates.start.getTime() + DEFAULT_DURATION_HOURS * 3_600_000);
  const format = (value: Date) => `${value.toISOString().slice(0, 19)}${dates.utc ? 'Z' : ''}`;
  return { allDay: false, start: format(dates.start), end: format(end) };
}

/** Google Calendar's "new event" form, filled in. On a phone with the app installed the app can take it over. */
export function buildGoogleCalendarUrl(entry: CalendarEntry): string {
  const { start, end } = range(entry);
  const compact = (value: string) => value.replace(/[-:]/g, '');
  return `${GOOGLE_URL}?${query([
    ['action', 'TEMPLATE'],
    ['text', entry.title],
    ['dates', `${compact(start)}/${compact(end)}`],
    ['details', entry.description],
    ['location', entry.location],
    ['ctz', entry.timing.allDay ? undefined : entry.timing.timezone],
  ])}`;
}

/** Outlook.com's compose form (personal accounts). Microsoft does not document this address. */
export function buildOutlookCalendarUrl(entry: CalendarEntry): string {
  const { allDay, start, end } = range(entry);
  return `${OUTLOOK_URL}?${query([
    ['path', '/calendar/action/compose'],
    ['rru', 'addevent'],
    ['subject', entry.title],
    ['startdt', start],
    ['enddt', end],
    ['allday', allDay ? 'true' : undefined],
    ['location', entry.location],
    ['body', entry.description],
  ])}`;
}
