import { describe, expect, it } from 'vitest';
import { getEventActionLiveEnd, getEventActionTimeState, type EventActionTimeStateSchedule } from './event-action-time-state';

const NOW = new Date('2026-06-10T12:00:00Z');
const HOUR = 3600 * 1000;

// Builds a schedule starting `offsetMs` from NOW, expressed as wall-clock in `tz`.
function wall(offsetMs: number, tz: string) {
  const d = new Date(NOW.getTime() + offsetMs);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}:${get('second')}` };
}

function sched(offsetMs: number, tz: string | null, extra: Partial<EventActionTimeStateSchedule> = {}, viewerZone = 'UTC'): EventActionTimeStateSchedule {
  const w = wall(offsetMs, tz ?? viewerZone);
  return { title: 'Main Show', eventStartDate: w.date, eventStartTime: w.time, timezone: tz, timezoneStatus: tz ? 'RESOLVED' : null, ...extra };
}

const ZONES = ['Asia/Jakarta', 'America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];

describe('getEventActionTimeState', () => {
  it('no schedule is UPCOMING', () => {
    expect(getEventActionTimeState([], NOW, 'UTC')).toBe('UPCOMING');
  });

  for (const tz of ZONES) {
    it(`schedule zone ${tz}: boundaries`, () => {
      expect(getEventActionTimeState([sched(24 * HOUR, tz)], NOW, 'Asia/Tokyo')).toBe('STARTS_SOON');
      expect(getEventActionTimeState([sched(24 * HOUR + 1000, tz)], NOW, 'Asia/Tokyo')).toBe('UPCOMING');
      expect(getEventActionTimeState([sched(0, tz, { eventEndDate: wall(2 * HOUR, tz).date, eventEndTime: wall(2 * HOUR, tz).time })], NOW, 'Asia/Tokyo')).toBe('LIVE');
      expect(getEventActionTimeState([sched(-3 * HOUR, tz, { eventEndDate: wall(-HOUR, tz).date, eventEndTime: wall(-HOUR, tz).time })], NOW, 'Asia/Tokyo')).toBe('ENDED');
    });

    it(`viewer zone ${tz} for an unresolved schedule`, () => {
      const s = sched(24 * HOUR, null, { timezone: 'Asia/Jakarta', timezoneStatus: 'NEEDS_CLARIFICATION' }, tz);
      expect(getEventActionTimeState([s], NOW, tz)).toBe('STARTS_SOON');
      expect(getEventActionTimeState([{ ...s, ...wallShift(s, 1000) }], NOW, tz)).toBe('UPCOMING');
    });
  }

  it('start equal to now is LIVE', () => {
    expect(getEventActionTimeState([sched(0, 'UTC')], NOW, 'UTC')).toBe('LIVE');
  });

  it('end equal to now (with an end time) is ENDED', () => {
    const w = wall(0, 'UTC');
    expect(getEventActionTimeState([sched(-HOUR, 'UTC', { eventEndDate: w.date, eventEndTime: w.time })], NOW, 'UTC')).toBe('ENDED');
  });

  it('a date-only schedule today is LIVE (00:00 in its zone, not ended before the day is over)', () => {
    expect(getEventActionTimeState([{ title: 'Main Show', eventStartDate: '2026-06-10', timezone: 'UTC', timezoneStatus: 'RESOLVED' }], NOW, 'UTC')).toBe('LIVE');
  });

  it('one ended and one upcoming schedule is not ENDED', () => {
    expect(getEventActionTimeState([sched(-3 * 24 * HOUR, 'UTC'), sched(2 * HOUR, 'UTC')], NOW, 'UTC')).toBe('STARTS_SOON');
  });

  it('a running registration row beside a main row in 3 days is UPCOMING, not LIVE', () => {
    const reg = sched(-HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(5 * 24 * HOUR, 'UTC').date });
    expect(getEventActionTimeState([reg, sched(3 * 24 * HOUR, 'UTC')], NOW, 'UTC')).toBe('UPCOMING');
  });

  it('an Indonesian registration row running is not LIVE', () => {
    const reg = sched(-HOUR, 'UTC', { title: 'Pendaftaran', eventEndDate: wall(5 * 24 * HOUR, 'UTC').date });
    expect(getEventActionTimeState([reg, sched(3 * 24 * HOUR, 'UTC')], NOW, 'UTC')).toBe('UPCOMING');
  });

  it('a registration row starting in 2 hours is not STARTS_SOON', () => {
    const reg = sched(2 * HOUR, 'UTC', { title: 'Registration' });
    expect(getEventActionTimeState([reg, sched(3 * 24 * HOUR, 'UTC')], NOW, 'UTC')).toBe('UPCOMING');
  });

  it('a running event row is LIVE whatever the other rows are', () => {
    const reg = sched(2 * HOUR, 'UTC', { title: 'Registration' });
    const live = sched(-HOUR, 'UTC', { eventEndDate: wall(2 * 24 * HOUR, 'UTC').date });
    expect(getEventActionTimeState([reg, live], NOW, 'UTC')).toBe('LIVE');
  });

  it('a lone ticket-sale row with one date is the event day and can be LIVE', () => {
    expect(getEventActionTimeState([{ title: 'Ticket Sales', eventStartDate: '2026-06-10', timezone: 'UTC', timezoneStatus: 'RESOLVED' }], NOW, 'UTC')).toBe('LIVE');
  });

  it('a null title counts as an event row', () => {
    expect(getEventActionTimeState([sched(2 * HOUR, 'UTC', { title: null })], NOW, 'UTC')).toBe('STARTS_SOON');
  });

  it('all rows registration with a process word: UPCOMING', () => {
    const rows = [sched(2 * HOUR, 'UTC', { title: 'Registration Opens', eventEndDate: wall(3 * 24 * HOUR, 'UTC').date }), sched(-HOUR, 'UTC', { title: 'Registration Phase 2', eventEndDate: wall(4 * 24 * HOUR, 'UTC').date })];
    expect(getEventActionTimeState(rows, NOW, 'UTC')).toBe('UPCOMING');
  });

  it('every schedule ended is ENDED even if the ended rows are registration rows', () => {
    const rows = [sched(-5 * 24 * HOUR, 'UTC', { title: 'Registration' }), sched(-3 * 24 * HOUR, 'UTC')];
    expect(getEventActionTimeState(rows, NOW, 'UTC')).toBe('ENDED');
  });

  it('an ended event row beside a registration row that still runs is UPCOMING, not ENDED (accepted, temporary: owner 2026-12-06; ends with Story 11.4)', () => {
    const ended = sched(-3 * 24 * HOUR, 'UTC', { eventEndDate: wall(-2 * 24 * HOUR, 'UTC').date, eventEndTime: wall(-2 * 24 * HOUR, 'UTC').time });
    const registration = sched(-5 * 24 * HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(2 * 24 * HOUR, 'UTC').date, eventEndTime: wall(2 * 24 * HOUR, 'UTC').time });
    expect(getEventActionTimeState([ended, registration], NOW, 'UTC')).toBe('UPCOMING');
  });
});

function wallShift(s: EventActionTimeStateSchedule, ms: number) {
  const base = new Date(`${s.eventStartDate}T${s.eventStartTime}Z`);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(base.getTime() + ms));
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { eventStartDate: `${get('year')}-${get('month')}-${get('day')}`, eventStartTime: `${get('hour')}:${get('minute')}:${get('second')}` };
}

describe('getEventActionLiveEnd (layout fix L3)', () => {
  const day = (offsetMs: number, tz: string) => wall(offsetMs, tz).date;
  for (const tz of ZONES) {
    it(`zone ${tz}: the latest end of the running event rows`, () => {
      const a = sched(-HOUR, tz, { eventEndDate: day(30 * HOUR, tz), eventEndTime: '23:00:00' });
      const b = sched(-2 * HOUR, tz, { eventEndDate: day(80 * HOUR, tz), eventEndTime: '10:00:00' });
      expect(getEventActionLiveEnd([a, b], NOW, 'UTC')).toEqual({ endDate: day(80 * HOUR, tz) });
    });
  }
  it('nothing running is null (upcoming, ended, none)', () => {
    expect(getEventActionLiveEnd([], NOW, 'UTC')).toBeNull();
    expect(getEventActionLiveEnd([sched(2 * HOUR, 'UTC', { eventEndDate: day(5 * HOUR, 'UTC') })], NOW, 'UTC')).toBeNull();
    expect(getEventActionLiveEnd([sched(-5 * HOUR, 'UTC', { eventEndDate: day(-2 * HOUR, 'UTC'), eventEndTime: '00:00:00' })], NOW, 'UTC')).toBeNull();
  });
  it('a running row with no end date gives endDate null; a row with an end date wins over it', () => {
    expect(getEventActionLiveEnd([sched(-HOUR, 'UTC')], NOW, 'UTC')).toEqual({ endDate: null });
    const withEnd = sched(-HOUR, 'UTC', { eventEndDate: day(30 * HOUR, 'UTC'), eventEndTime: '20:00:00' });
    expect(getEventActionLiveEnd([sched(-HOUR, 'UTC'), withEnd], NOW, 'UTC')).toEqual({ endDate: day(30 * HOUR, 'UTC') });
  });
  it('a running registration row does not count (the temporary stage filter)', () => {
    const reg = sched(-HOUR, 'UTC', { title: 'Ticket Registration', eventEndDate: day(30 * HOUR, 'UTC') });
    expect(getEventActionLiveEnd([reg], NOW, 'UTC')).toBeNull();
  });
});

describe('getEventActionLiveEnd agrees with getEventActionTimeState (layout fix L3)', () => {
  const cases: Array<[string, EventActionTimeStateSchedule[]]> = [
    ['none', []],
    ['upcoming in 3 days', [sched(3 * 24 * HOUR, 'UTC')]],
    ['starts in 2 hours', [sched(2 * HOUR, 'UTC')]],
    ['started now', [sched(0, 'UTC')]],
    ['running with an end date', [sched(-HOUR, 'UTC', { eventEndDate: wall(30 * HOUR, 'UTC').date, eventEndTime: '20:00:00' })]],
    ['running without an end date', [sched(-HOUR, 'UTC')]],
    ['ended an hour ago', [sched(-3 * HOUR, 'UTC', { eventEndDate: wall(-HOUR, 'UTC').date, eventEndTime: wall(-HOUR, 'UTC').time })]],
    ['ends exactly now', [sched(-HOUR, 'UTC', { eventEndDate: wall(0, 'UTC').date, eventEndTime: wall(0, 'UTC').time })]],
    ['running registration row only', [sched(-HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(5 * 24 * HOUR, 'UTC').date })]],
    ['running registration beside an upcoming event row', [sched(-HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(5 * 24 * HOUR, 'UTC').date }), sched(3 * 24 * HOUR, 'UTC')]],
    ['running registration beside a running event row', [sched(-HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(5 * 24 * HOUR, 'UTC').date }), sched(-HOUR, 'UTC')]],
    ['ended event row beside a running registration row', [sched(-3 * 24 * HOUR, 'UTC', { eventEndDate: wall(-2 * 24 * HOUR, 'UTC').date, eventEndTime: wall(-2 * 24 * HOUR, 'UTC').time }), sched(-5 * 24 * HOUR, 'UTC', { title: 'Registration', eventEndDate: wall(2 * 24 * HOUR, 'UTC').date, eventEndTime: wall(2 * 24 * HOUR, 'UTC').time })]],
    ['date-only today', [{ title: 'Main Show', eventStartDate: '2026-06-10', timezone: 'UTC', timezoneStatus: 'RESOLVED' }]],
    ['a null title', [sched(-HOUR, 'UTC', { title: null })]],
  ];
  for (const tz of ZONES) {
    cases.push([`running in ${tz}`, [sched(-HOUR, tz, { eventEndDate: wall(30 * HOUR, tz).date, eventEndTime: '12:00:00' })]]);
    cases.push([`starts in 2 hours in ${tz}`, [sched(2 * HOUR, tz)]]);
  }
  for (const [name, rows] of cases) {
    it(`${name}: LIVE exactly when a live end is returned`, () => {
      const state = getEventActionTimeState(rows, NOW, 'Asia/Tokyo');
      const liveEnd = getEventActionLiveEnd(rows, NOW, 'Asia/Tokyo');
      expect(liveEnd !== null).toBe(state === 'LIVE');
    });
  }
});

// Story 11.33 part B review (owner, 2026-12-24): a month row never makes the action panel LIVE or STARTS_SOON.
describe('month rows in the action time state', () => {
  const month = (extra: Partial<EventActionTimeStateSchedule> = {}): EventActionTimeStateSchedule => ({
    title: 'Main Show',
    eventStartDate: '2027-05-01',
    eventEndDate: '2027-05-31',
    datePrecision: 'month',
    ...extra,
  });
  it('a month-only event reads UPCOMING during its month (never LIVE), also on the 1st', () => {
    expect(getEventActionTimeState([month()], new Date('2027-05-01T12:00:00Z'), 'UTC')).toBe('UPCOMING');
    expect(getEventActionTimeState([month()], new Date('2027-05-15T12:00:00Z'), 'UTC')).toBe('UPCOMING');
  });
  it('the day before the month is UPCOMING, not STARTS_SOON', () => {
    expect(getEventActionTimeState([month()], new Date('2027-04-30T12:00:00Z'), 'UTC')).toBe('UPCOMING');
  });
  it('after its last day it is ENDED', () => {
    expect(getEventActionTimeState([month()], new Date('2027-06-01T12:00:00Z'), 'UTC')).toBe('ENDED');
  });
  it('a running day row still makes the event LIVE beside a month row', () => {
    const live = { title: 'Main Show', eventStartDate: '2027-05-10', eventEndDate: '2027-05-12', datePrecision: 'day' };
    expect(getEventActionTimeState([month(), live], new Date('2027-05-11T12:00:00Z'), 'UTC')).toBe('LIVE');
  });
  it('the same dates with day precision read LIVE (the pre-11.33 behaviour is unchanged)', () => {
    expect(getEventActionTimeState([month({ datePrecision: 'day' })], new Date('2027-05-15T12:00:00Z'), 'UTC')).toBe('LIVE');
  });
  it('the LIVE end line ignores a month row', () => {
    expect(getEventActionLiveEnd([month()], new Date('2027-05-15T12:00:00Z'), 'UTC')).toBeNull();
  });
});
