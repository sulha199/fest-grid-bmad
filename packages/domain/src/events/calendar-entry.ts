/**
 * What goes into one calendar entry: title, text, place, wall-clock timing and the file name. One source for the `.ics` file and for the
 * Google Calendar and Outlook links, so the three never say different things. Pure: no clock, no network, no locale files (the caller
 * passes every visible word). Instants are not computed here: a timing is venue wall-clock time plus the venue zone when it is trusted.
 */

import { isRealCalendarDay } from './dummy-date-label.js';
import { resolveScheduleTimezone } from './resolve-schedule-timezone.js';
import { isUnfilledValue, LOCATION_NOT_SPECIFIED } from './unfilled.js';

export interface CalendarEntryEvent {
  eventName: string;
  slug: string;
  description?: string | null;
  highlight?: string | null;
  organizerName?: string | null;
  location?: string | null;
}

export interface CalendarEntrySchedule {
  id: string;
  title?: string | null;
  stage?: string | null;
  eventStartDate: string;
  eventEndDate?: string | null;
  eventStartTime?: string | null;
  eventEndTime?: string | null;
  timezone?: string | null;
  timezoneStatus?: string | null;
  datePrecision?: string | null;
  displayIsDummy?: boolean | null;
  performers?: string[] | null;
  ticketPrice?: string | null;
  applicableDaysOfWeek?: string[] | null;
  location?: string | null;
  locationDetails?: { formattedAddress?: string | null } | null;
}

/** Every visible word of an entry. `stages` has no name for a stage that needs none (`other`). */
export interface CalendarEntryLabels {
  linkIntro: string;
  stage: string;
  time: string;
  days: string;
  performers: string;
  ticket: string;
  organizer: string;
  highlight: string;
  about: string;
  footer: string;
  noteNoTime: string;
  noteMonthOnly: string;
  noteNotEventDay: (stage: string) => string;
  stages: Partial<Record<string, string>>;
  daysOfWeek: Partial<Record<string, string>>;
}

export type CalendarTiming =
  /** Dates are `YYYY-MM-DD`; `endDate` is exclusive (the day after the last day). */
  | { allDay: true; startDate: string; endDate: string }
  /** `start` and `end` are venue wall-clock `YYYY-MM-DDTHH:mm`; `end` is null when the source gives no usable end. */
  | { allDay: false; start: string; end: string | null; timezone: string | undefined };

export interface CalendarEntry {
  scheduleId: string;
  title: string;
  description: string;
  location: string | undefined;
  url: string;
  timing: CalendarTiming;
}

const ABOUT_MAX_LENGTH = 700;

const text = (value: string | null | undefined): string | undefined => value?.trim() || undefined;

/** A place worth writing: the stored "Location not specified" placeholder is not one. */
const place = (value: string | null | undefined): string | undefined => {
  const trimmed = text(value);
  return trimmed && !isUnfilledValue(trimmed, [LOCATION_NOT_SPECIFIED]) ? trimmed : undefined;
};

/** `HH:mm` of a stored `HH:mm[:ss]`, or undefined when it is not a time. */
function hourMinute(value: string | null | undefined): string | undefined {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(value?.trim() ?? '');
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : undefined;
}

function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** The last day of the row: the stored end date when it is a real day not before the start, else the start. */
function lastDayOf(schedule: CalendarEntrySchedule): string {
  const end = schedule.eventEndDate;
  return isRealCalendarDay(end) && end >= schedule.eventStartDate ? end : schedule.eventStartDate;
}

export function getCalendarTiming(schedule: CalendarEntrySchedule): CalendarTiming {
  const startTime = hourMinute(schedule.eventStartTime);
  const lastDay = lastDayOf(schedule);
  if (!startTime) return { allDay: true, startDate: schedule.eventStartDate, endDate: nextDay(lastDay) };
  const start = `${schedule.eventStartDate}T${startTime}`;
  const endTime = hourMinute(schedule.eventEndTime);
  const end = endTime ? `${lastDay}T${endTime}` : null;
  return { allDay: false, start, end: end !== null && end > start ? end : null, timezone: resolveScheduleTimezone(schedule) };
}

/** A stage that says the row is something else than the event itself ("Registration"), or undefined. */
function stageName(schedule: CalendarEntrySchedule, labels: CalendarEntryLabels): string | undefined {
  const stage = schedule.stage;
  return stage && stage !== 'event' && stage !== 'other' ? labels.stages[stage] : undefined;
}

function entryTitle(event: CalendarEntryEvent, schedule: CalendarEntrySchedule, labels: CalendarEntryLabels): string {
  const title = text(schedule.title);
  if (title && title.toLowerCase() !== event.eventName.trim().toLowerCase()) return `${event.eventName}: ${title}`;
  const stage = stageName(schedule, labels);
  return stage ? `${event.eventName} (${stage})` : event.eventName;
}

/** Venue name and street address together, each once. The schedule's own place wins over the event's. */
function entryLocation(event: CalendarEntryEvent, schedule: CalendarEntrySchedule): string | undefined {
  const name = place(schedule.location) ?? place(event.location);
  const address = place(schedule.locationDetails?.formattedAddress);
  if (!name || !address) return address ?? name;
  const a = address.toLowerCase();
  const n = name.toLowerCase();
  if (a.includes(n)) return address;
  if (n.includes(a)) return name;
  return `${name}, ${address}`;
}

function formatDay(day: string, locale: string): string {
  if (!isRealCalendarDay(day)) return day;
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

function zoneName(day: string, timezone: string | undefined, locale: string): string | undefined {
  if (!timezone || !isRealCalendarDay(day)) return undefined;
  const parts = new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: 'short' }).formatToParts(new Date(`${day}T12:00:00Z`));
  return parts.find((part) => part.type === 'timeZoneName')?.value;
}

/** The dates and times as the organizer posted them (venue time), whatever zone the reader's calendar converts to. */
function timeLine(schedule: CalendarEntrySchedule, locale: string): string {
  const first = schedule.eventStartDate;
  const last = lastDayOf(schedule);
  const days = first === last ? formatDay(first, locale) : `${formatDay(first, locale)} – ${formatDay(last, locale)}`;
  const start = hourMinute(schedule.eventStartTime);
  if (!start) return days;
  const end = hourMinute(schedule.eventEndTime);
  const zone = zoneName(first, resolveScheduleTimezone(schedule), locale);
  return `${days}, ${end ? `${start}–${end}` : start}${zone ? ` ${zone}` : ''}`;
}

/** At most `max` code points, cut at a space when there is one in the last fifth, with an ellipsis. */
function shorten(value: string, max: number): string {
  const points = Array.from(value);
  if (points.length <= max) return value;
  const cut = points.slice(0, max).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.8 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function entryDescription(
  event: CalendarEntryEvent,
  schedule: CalendarEntrySchedule,
  labels: CalendarEntryLabels,
  locale: string,
  url: string,
): string {
  const monthOnly = schedule.datePrecision === 'month';
  const stage = stageName(schedule, labels);
  const days = (schedule.applicableDaysOfWeek ?? []).map((day) => labels.daysOfWeek[day]).filter(Boolean);
  const performers = (schedule.performers ?? []).map((p) => p.trim()).filter(Boolean);
  const facts: Array<[string, string | undefined]> = [
    [labels.stage, stage],
    [labels.time, monthOnly ? undefined : timeLine(schedule, locale)],
    [labels.days, days.join(', ') || undefined],
    [labels.performers, performers.join(', ') || undefined],
    [labels.ticket, text(schedule.ticketPrice)],
    [labels.organizer, text(event.organizerName)],
    [labels.highlight, text(event.highlight)],
  ];
  const notEventDay = schedule.displayIsDummy ? stage : undefined;
  const notes = [
    notEventDay ? labels.noteNotEventDay(notEventDay) : undefined,
    monthOnly ? labels.noteMonthOnly : undefined,
    !monthOnly && !hourMinute(schedule.eventStartTime) ? labels.noteNoTime : undefined,
  ].filter(Boolean);
  const about = text(event.description);
  return [
    `${labels.linkIntro}\n${url}`,
    facts
      .filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`)
      .join('\n'),
    notes.join('\n'),
    about ? `${labels.about}\n${shorten(about, ABOUT_MAX_LENGTH)}` : '',
    labels.footer,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildCalendarEntry(input: {
  event: CalendarEntryEvent;
  schedule: CalendarEntrySchedule;
  labels: CalendarEntryLabels;
  locale: string;
  url: string;
}): CalendarEntry {
  const { event, schedule, labels, locale, url } = input;
  return {
    scheduleId: schedule.id,
    title: entryTitle(event, schedule, labels),
    description: entryDescription(event, schedule, labels, locale, url),
    location: entryLocation(event, schedule),
    url,
    timing: getCalendarTiming(schedule),
  };
}

/** Lower-case ASCII words joined by hyphens; accents are dropped, anything else becomes a separator. */
function fileWords(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** `<event>-<schedule>.ics` for one schedule that has a title or a stage of its own, else `<event>.ics`. */
export function buildCalendarFileName(
  eventSlug: string,
  schedules: ReadonlyArray<Pick<CalendarEntrySchedule, 'title' | 'stage'>>,
  stages: CalendarEntryLabels['stages'] = {},
): string {
  const base = fileWords(eventSlug) || 'festdaily-event';
  const only = schedules.length === 1 ? schedules[0] : undefined;
  const stage = only?.stage && only.stage !== 'event' && only.stage !== 'other' ? stages[only.stage] : undefined;
  const part = only ? fileWords(text(only.title) ?? stage ?? '') : '';
  const name = part && !base.includes(part) ? `${base}-${part}` : base;
  return `${name.slice(0, 100).replace(/-+$/, '')}.ics`;
}
