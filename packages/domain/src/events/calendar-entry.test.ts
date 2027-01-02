import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCalendarEntry,
  buildCalendarFileName,
  getCalendarTiming,
  type CalendarEntryEvent,
  type CalendarEntryLabels,
  type CalendarEntrySchedule,
} from './calendar-entry.js';

const labels: CalendarEntryLabels = {
  linkIntro: 'LINK',
  stage: 'Stage',
  time: 'Time',
  days: 'Days',
  performers: 'Performers',
  ticket: 'Ticket',
  organizer: 'Organizer',
  highlight: 'Highlight',
  about: 'About',
  footer: 'FOOTER',
  noteNoTime: 'NO_TIME',
  noteMonthOnly: 'MONTH_ONLY',
  noteNotEventDay: (stage) => `NOT_EVENT_DAY ${stage}`,
  stages: { event: 'Main event', registration: 'Registration' },
  daysOfWeek: { SAT: 'Saturday', SUN: 'Sunday' },
};

const url = 'https://example.test/en/events/fest';
const event: CalendarEntryEvent = { eventName: 'Fest', slug: 'fest' };
const schedule: CalendarEntrySchedule = {
  id: 's1',
  eventStartDate: '2026-11-07',
  eventStartTime: '09:00:00',
  eventEndTime: '12:00:00',
  timezone: 'Asia/Jakarta',
  timezoneStatus: 'RESOLVED',
};

const build = (s: Partial<CalendarEntrySchedule> = {}, e: Partial<CalendarEntryEvent> = {}) =>
  buildCalendarEntry({ event: { ...event, ...e }, schedule: { ...schedule, ...s }, labels, locale: 'en-GB', url });

describe('getCalendarTiming', () => {
  it('keeps venue wall-clock times and the zone only when it is RESOLVED', () => {
    assert.deepEqual(getCalendarTiming(schedule), { allDay: false, start: '2026-11-07T09:00', end: '2026-11-07T12:00', timezone: 'Asia/Jakarta' });
    assert.equal((getCalendarTiming({ ...schedule, timezoneStatus: 'NEEDS_CLARIFICATION' }) as { timezone?: string }).timezone, undefined);
  });

  it('gives an all-day range with an exclusive end when there is no usable start time', () => {
    for (const eventStartTime of [null, undefined, '', 'noon']) {
      assert.deepEqual(getCalendarTiming({ ...schedule, eventStartTime }), { allDay: true, startDate: '2026-11-07', endDate: '2026-11-08' });
    }
    assert.deepEqual(getCalendarTiming({ ...schedule, eventStartTime: null, eventEndDate: '2026-12-31' }), {
      allDay: true,
      startDate: '2026-11-07',
      endDate: '2027-01-01',
    });
  });

  it('has no end when the end time is missing or not after the start', () => {
    assert.equal((getCalendarTiming({ ...schedule, eventEndTime: null }) as { end: string | null }).end, null);
    assert.equal((getCalendarTiming({ ...schedule, eventEndTime: '08:00' }) as { end: string | null }).end, null);
  });

  it('pads a one-digit hour and ignores an end date before the start date', () => {
    const timing = getCalendarTiming({ ...schedule, eventStartTime: '9:00', eventEndDate: '2026-11-01' });
    assert.deepEqual(timing, { allDay: false, start: '2026-11-07T09:00', end: '2026-11-07T12:00', timezone: 'Asia/Jakarta' });
  });
});

describe('buildCalendarEntry title', () => {
  it('uses the schedule title, else the stage when the row is not the event itself', () => {
    assert.equal(build().title, 'Fest');
    assert.equal(build({ title: 'Opening' }).title, 'Fest: Opening');
    assert.equal(build({ title: ' fest ' }).title, 'Fest');
    assert.equal(build({ stage: 'registration' }).title, 'Fest (Registration)');
    assert.equal(build({ stage: 'event' }).title, 'Fest');
    assert.equal(build({ stage: 'other' }).title, 'Fest');
  });
});

describe('buildCalendarEntry location', () => {
  const at = (s: Partial<CalendarEntrySchedule>, e: Partial<CalendarEntryEvent> = {}) => build(s, e).location;

  it('joins the venue name and the address, each once', () => {
    assert.equal(at({ location: 'Hall A', locationDetails: { formattedAddress: 'Jl. Melati 1' } }), 'Hall A, Jl. Melati 1');
    assert.equal(at({ location: 'Hall A', locationDetails: { formattedAddress: 'Hall A, Jl. Melati 1' } }), 'Hall A, Jl. Melati 1');
    assert.equal(at({ location: 'Hall A, Jakarta', locationDetails: { formattedAddress: 'Jakarta' } }), 'Hall A, Jakarta');
  });

  it('falls back to what there is and never writes the placeholder', () => {
    assert.equal(at({ locationDetails: { formattedAddress: 'Jl. Melati 1' } }), 'Jl. Melati 1');
    assert.equal(at({}, { location: 'Event Hall' }), 'Event Hall');
    assert.equal(at({ location: 'Location not specified', locationDetails: null }, { location: 'Gelora' }), 'Gelora');
    assert.equal(at({ location: 'Location not specified' }, { location: 'Location not specified' }), undefined);
    assert.equal(at({ location: '  ' }), undefined);
  });
});

describe('buildCalendarEntry description', () => {
  it('starts with the event link and ends with the footer', () => {
    const { description, url: entryUrl } = build();
    assert.ok(description.startsWith(`LINK\n${url}\n\n`));
    assert.ok(description.endsWith('FOOTER'));
    assert.equal(entryUrl, url);
  });

  it('lists the schedule and event facts, and only those that exist', () => {
    const { description } = build(
      {
        stage: 'registration',
        eventEndDate: '2026-11-08',
        applicableDaysOfWeek: ['SAT', 'SUN', 'XXX'],
        performers: ['A', ' ', 'B'],
        ticketPrice: 'IDR 50000',
      },
      { organizerName: 'Org', highlight: 'Free entry', description: 'Words about it' },
    );
    assert.match(description, /Stage: Registration/);
    assert.doesNotMatch(build({ stage: 'event' }).description, /Stage:/);
    assert.match(description, /Time: Sat,? 7 Nov 2026 – Sun,? 8 Nov 2026, 09:00–12:00 (WIB|GMT\+7)/);
    assert.match(description, /Days: Saturday, Sunday\n/);
    assert.match(description, /Performers: A, B/);
    assert.match(description, /Ticket: IDR 50000/);
    assert.match(description, /Organizer: Org/);
    assert.match(description, /Highlight: Free entry/);
    assert.match(description, /About\nWords about it/);

    const bare = build().description;
    for (const word of ['Stage:', 'Days:', 'Performers:', 'Ticket:', 'Organizer:', 'Highlight:', 'About', 'NO_TIME', 'NOT_EVENT_DAY']) {
      assert.ok(!bare.includes(word), word);
    }
  });

  it('writes a start time alone, and no zone name when the zone is not trusted', () => {
    const { description } = build({ eventEndTime: null, timezoneStatus: null });
    assert.match(description, /Time: Sat,? 7 Nov 2026, 09:00\n/);
  });

  it('says so when the time is not announced', () => {
    const { description } = build({ eventStartTime: null });
    assert.match(description, /Time: Sat,? 7 Nov 2026\n/);
    assert.match(description, /NO_TIME/);
  });

  it('says so when only the month is known, and prints no day', () => {
    const { description } = build({ datePrecision: 'month', eventStartTime: null });
    assert.match(description, /MONTH_ONLY/);
    assert.doesNotMatch(description, /Time:|NO_TIME|2026/);
  });

  it('says so when the date is a stage date and not the event day', () => {
    assert.match(build({ displayIsDummy: true, stage: 'registration' }).description, /NOT_EVENT_DAY Registration/);
    assert.doesNotMatch(build({ displayIsDummy: true, stage: 'event' }).description, /NOT_EVENT_DAY/);
  });

  it('prints a date it cannot format as stored', () => {
    const { description } = build({ eventStartDate: '2026-02-30', eventStartTime: null, eventEndDate: null });
    assert.match(description, /Time: 2026-02-30/);
  });

  it('shortens a long text at a space, else mid-word', () => {
    const spaced = build({}, { description: 'word '.repeat(300) }).description;
    assert.match(spaced, /word…\n\nFOOTER$/);
    const solid = build({}, { description: 'x'.repeat(900) }).description;
    assert.ok(solid.includes(`${'x'.repeat(700)}…`));
    assert.ok(!solid.includes('x'.repeat(701)));
  });
});

describe('buildCalendarFileName', () => {
  it('names the event, and the schedule when there is exactly one', () => {
    assert.equal(buildCalendarFileName('jazz-night', [{ title: 'Sesi Pagi' }]), 'jazz-night-sesi-pagi.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ title: 'A' }, { title: 'B' }]), 'jazz-night.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ stage: 'registration' }], labels.stages), 'jazz-night-registration.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ stage: 'event' }], labels.stages), 'jazz-night.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ stage: 'other' }], labels.stages), 'jazz-night.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ stage: 'registration' }]), 'jazz-night.ics');
    assert.equal(buildCalendarFileName('jazz-night', [{ title: 'Jazz Night' }]), 'jazz-night.ics');
  });

  it('stays a safe, bounded ASCII name', () => {
    assert.equal(buildCalendarFileName('Café "Fête"/../x', []), 'cafe-fete-x.ics');
    assert.equal(buildCalendarFileName('***', []), 'festdaily-event.ics');
    assert.equal(buildCalendarFileName(`${'a'.repeat(99)}-b`, []), `${'a'.repeat(99)}.ics`);
  });
});
