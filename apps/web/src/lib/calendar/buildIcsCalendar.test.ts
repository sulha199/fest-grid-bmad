import { describe, expect, it } from 'vitest';
import { buildCalendarEntry, type CalendarEntryEvent, type CalendarEntrySchedule } from '@festgrid/domain/events';
import { buildIcsCalendar } from './buildIcsCalendar';
import { getCalendarEntryLabels } from './calendarLabels';

const URL = 'https://festdaily.test/en/events/test-event';

const baseEvent: CalendarEntryEvent = { eventName: 'Test Event', slug: 'test-event' };

const baseSchedule: CalendarEntrySchedule = {
  id: 'sched-1',
  eventStartDate: '2026-08-10',
  eventEndDate: '2026-08-10',
  eventStartTime: '10:00',
  eventEndTime: '12:00',
  timezone: 'Asia/Jakarta',
  timezoneStatus: 'RESOLVED',
  title: 'Morning Session',
  location: 'Main Stage',
};

/** The file of one event's schedules, with folded lines joined again so a long value reads as one. */
const ics = (event: CalendarEntryEvent, schedules: CalendarEntrySchedule[]) =>
  buildIcsCalendar(
    schedules.map((schedule) =>
      buildCalendarEntry({ event, schedule, labels: getCalendarEntryLabels('en'), locale: 'en-US', url: URL }),
    ),
  ).replace(/\r\n[ \t]/g, '');

describe('buildIcsCalendar', () => {
  it('generates a single schedule with start and end present', () => {
    const result = ics(baseEvent, [baseSchedule]);

    expect(result).toMatch(/BEGIN:VCALENDAR/);
    expect(result).toMatch(/PRODID:FestDaily/);
    expect(result).toMatch(/UID:sched-1@festdaily\.app/);
    expect(result).toMatch(/SUMMARY:Test Event: Morning Session/);
    expect(result).toMatch(/LOCATION:Main Stage/);
    expect(result).toContain(`URL:${URL}`);
    expect(result).toContain(`DESCRIPTION:Event details and latest updates on FestDaily:\\n${URL}`);
    // Asia/Jakarta is UTC+7. Local 10:00 is UTC 03:00.
    expect(result).toMatch(/DTSTART:20260810T030000Z/);
    expect(result).toMatch(/DTEND:20260810T050000Z/);
  });

  it('generates multiple VEVENTs for multiple schedules', () => {
    const result = ics(baseEvent, [baseSchedule, { ...baseSchedule, id: 'sched-2', title: 'Afternoon Session' }]);

    expect(result).toMatch(/UID:sched-1@festdaily\.app/);
    expect(result).toMatch(/UID:sched-2@festdaily\.app/);
    expect((result.match(/BEGIN:VEVENT/g) || []).length).toBe(2);
  });

  it('handles start-only by defaulting to a 2-hour duration', () => {
    const result = ics(baseEvent, [{ ...baseSchedule, eventEndDate: null, eventEndTime: null }]);

    expect(result).toMatch(/DTSTART:20260810T030000Z/);
    expect(result).toMatch(/DURATION:PT2H/);
  });

  it.each([
    ['one day', null, '20260811'],
    ['several days', '2026-08-12', '20260813'],
  ])('creates an all-day event without a start time (%s)', (_name, eventEndDate, exclusiveEnd) => {
    const result = ics(baseEvent, [{ ...baseSchedule, eventStartTime: null, eventEndTime: null, eventEndDate }]);

    expect(result).toMatch(/DTSTART;VALUE=DATE:20260810/);
    expect(result).toContain(`DTEND;VALUE=DATE:${exclusiveEnd}`);
  });

  it.each([
    ['missing', { timezone: null }],
    ['invalid', { timezone: 'Invalid/Timezone' }],
    ['not confirmed', { timezoneStatus: 'NEEDS_CLARIFICATION' }],
  ])('writes the venue wall-clock time (no Z) when the timezone is %s', (_name, override) => {
    const result = ics(baseEvent, [{ ...baseSchedule, ...override }]);

    expect(result).toMatch(/DTSTART:20260810T100000\r\n/);
    expect(result).toMatch(/DTEND:20260810T120000\r\n/);
  });

  it('keeps the UID stable across two calls with the same schedule ID', () => {
    const uid = (value: string) => value.match(/UID:([^\r\n]+)/)?.[1];

    expect(uid(ics(baseEvent, [baseSchedule]))).toBe('sched-1@festdaily.app');
    expect(uid(ics(baseEvent, [baseSchedule]))).toBe('sched-1@festdaily.app');
  });

  it('escapes special characters in title, description and location', () => {
    const result = ics({ ...baseEvent, eventName: 'Test, Event; with\nnewlines', description: 'Line 1\nLine 2, and; some symbols' }, [
      { ...baseSchedule, title: 'Session, morning;', location: 'Stage, Main; Area' },
    ]);

    expect(result).toContain('SUMMARY:Test\\, Event\\; with\\nnewlines: Session\\, morning\\;');
    expect(result).toContain('Line 1\\nLine 2\\, and\\; some symbols');
    expect(result).toContain('LOCATION:Stage\\, Main\\; Area');
  });

  it('writes the venue name with its address, and falls back to the event location', () => {
    expect(ics(baseEvent, [{ ...baseSchedule, location: 'Loc', locationDetails: { formattedAddress: 'Addr' } }])).toContain('LOCATION:Loc\\, Addr');
    expect(ics({ ...baseEvent, location: 'Event Loc' }, [{ ...baseSchedule, location: null }])).toContain('LOCATION:Event Loc');
  });

  it('never writes the "Location not specified" placeholder (Story 11.19, AC 11a)', () => {
    const result = ics({ ...baseEvent, location: 'Location not specified' }, [{ ...baseSchedule, location: 'Location not specified' }]);

    expect(result).not.toMatch(/LOCATION:/);
    expect(result).not.toMatch(/Location not specified/);
  });

  it('uses the event name alone when the schedule has no title', () => {
    expect(ics(baseEvent, [{ ...baseSchedule, title: null }])).toMatch(/SUMMARY:Test Event\r\n/);
  });
});
