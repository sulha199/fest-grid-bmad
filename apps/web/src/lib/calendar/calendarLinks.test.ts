import { describe, expect, it } from 'vitest';
import type { CalendarEntry } from '@festgrid/domain/events';
import { buildGoogleCalendarUrl, buildOutlookCalendarUrl } from './calendarLinks';
import { getCalendarEntryLabels, toCalendarLocale } from './calendarLabels';
import { detectCalendarPlatform } from './detectCalendarPlatform';

const entry = (timing: CalendarEntry['timing'], over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  scheduleId: 's1',
  title: 'Fest: A & B',
  description: 'line 1\nline 2',
  location: 'Hall A, Jl. Melati 1',
  url: 'https://festdaily.test/en/events/fest',
  timing,
  ...over,
});

const timed = (over: Partial<{ start: string; end: string | null; timezone: string | undefined }> = {}) =>
  entry({ allDay: false, start: '2026-11-07T09:00', end: '2026-11-07T12:00', timezone: 'Asia/Jakarta', ...over });

describe('buildGoogleCalendarUrl', () => {
  it('fills the new-event form with UTC instants and the venue zone', () => {
    const url = new URL(buildGoogleCalendarUrl(timed()));

    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Fest: A & B');
    expect(url.searchParams.get('dates')).toBe('20261107T020000Z/20261107T050000Z');
    expect(url.searchParams.get('details')).toBe('line 1\nline 2');
    expect(url.searchParams.get('location')).toBe('Hall A, Jl. Melati 1');
    expect(url.searchParams.get('ctz')).toBe('Asia/Jakarta');
    expect(url.search).not.toContain('+');
  });

  it('keeps wall-clock time without a zone and adds two hours when there is no end', () => {
    const url = new URL(buildGoogleCalendarUrl(timed({ timezone: undefined, end: null })));

    expect(url.searchParams.get('dates')).toBe('20261107T090000/20261107T110000');
    expect(url.searchParams.has('ctz')).toBe(false);
  });

  it('writes an all-day range and leaves out a missing place', () => {
    const url = new URL(buildGoogleCalendarUrl(entry({ allDay: true, startDate: '2026-11-07', endDate: '2026-11-09' }, { location: undefined })));

    expect(url.searchParams.get('dates')).toBe('20261107/20261109');
    expect(url.searchParams.has('location')).toBe(false);
  });
});

describe('buildOutlookCalendarUrl', () => {
  it('fills the Outlook.com compose form', () => {
    const url = new URL(buildOutlookCalendarUrl(timed()));

    expect(url.origin).toBe('https://outlook.live.com');
    expect(url.searchParams.get('rru')).toBe('addevent');
    expect(url.searchParams.get('subject')).toBe('Fest: A & B');
    expect(url.searchParams.get('startdt')).toBe('2026-11-07T02:00:00Z');
    expect(url.searchParams.get('enddt')).toBe('2026-11-07T05:00:00Z');
    expect(url.searchParams.get('body')).toBe('line 1\nline 2');
    expect(url.searchParams.has('allday')).toBe(false);
  });

  it('marks an all-day entry', () => {
    const url = new URL(buildOutlookCalendarUrl(entry({ allDay: true, startDate: '2026-11-07', endDate: '2026-11-08' })));

    expect(url.searchParams.get('allday')).toBe('true');
    expect(url.searchParams.get('startdt')).toBe('2026-11-07');
    expect(url.searchParams.get('enddt')).toBe('2026-11-08');
  });
});

describe('calendar labels and device', () => {
  it('speaks Indonesian for id and English for anything else', () => {
    expect(toCalendarLocale('id')).toBe('id');
    expect(toCalendarLocale('fr')).toBe('en');
    expect(toCalendarLocale(null)).toBe('en');
    expect(getCalendarEntryLabels('id').noteNotEventDay('Pendaftaran')).toContain('"Pendaftaran"');
    expect(getCalendarEntryLabels('id').daysOfWeek.SAT).toBe('Sabtu');
    expect(getCalendarEntryLabels('en').daysOfWeek.MON).toBe('Monday');
  });

  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'desktop'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5, 'android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'desktop'],
  ])('detects %s', (userAgent, touch, expected) => {
    expect(detectCalendarPlatform(userAgent, touch)).toBe(expected);
  });
});
