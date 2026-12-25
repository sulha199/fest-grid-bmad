import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDisplaySchedule, type SelectableSchedule } from './selectDisplaySchedule.js';
import { compareSortKeys, normalizeSortTime, scheduleSortKey } from './schedule-sort-key.js';

// Story 16.2 (AD-70 rule 3): the chooser counts the viewer's day, learns the month rule and sorts by one key (date, then time).

function row(id: string, overrides: Partial<SelectableSchedule> = {}): SelectableSchedule {
  return { id, isMainSchedule: false, eventStartDate: '2026-07-01', ...overrides };
}

function flagged(id: string, start: string, end: string | null, overrides: Partial<SelectableSchedule> = {}): SelectableSchedule {
  return { id, isMainSchedule: false, isDisplay: true, eventStartDate: start, eventEndDate: end, displayStartDate: start, displayEndDate: end, ...overrides };
}

const earlier = flagged('earlier', '2026-06-01', '2026-06-01');
const later = flagged('later', '2026-06-02', '2026-06-02');

test('with no zone the day is the UTC day of now, as before', () => {
  // 2026-06-01T20:00Z is still 06-01 in UTC, so the row that ends on 06-01 is upcoming.
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T20:00:00Z'))?.id, 'earlier');
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T20:00:00Z'), undefined)?.id, 'earlier');
});

test('east of UTC (Asia/Jakarta): just before local midnight the day is still the old one, at midnight it turns', () => {
  // Jakarta is UTC+7: local midnight of 06-02 is 2026-06-01T17:00:00Z.
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T16:59:59Z'), 'Asia/Jakarta')?.id, 'earlier');
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T17:00:00Z'), 'Asia/Jakarta')?.id, 'later');
  // the UTC day has not turned at that instant: no zone still gives the earlier row
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T17:00:00Z'))?.id, 'earlier');
});

test('west of UTC (Pacific/Honolulu): the viewer day lags the UTC day', () => {
  // Honolulu is UTC-10: local midnight of 06-02 is 2026-06-02T10:00:00Z.
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-02T09:59:59Z'), 'Pacific/Honolulu')?.id, 'earlier');
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-02T10:00:00Z'), 'Pacific/Honolulu')?.id, 'later');
  // the UTC day already is 06-02 at 09:59:59Z
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-02T09:59:59Z'))?.id, 'later');
});

test('an invalid zone degrades to the UTC day', () => {
  assert.equal(selectDisplaySchedule([later, earlier], new Date('2026-06-01T20:00:00Z'), 'Not/AZone')?.id, 'earlier');
});

test('a month row sorts by the LAST day of its month, after the dated rows of that month', () => {
  const month = flagged('month', '2026-07-01', '2026-07-31', { datePrecision: 'month' });
  const midMonth = flagged('mid', '2026-07-15', '2026-07-15');
  const now = new Date('2026-06-01T12:00:00Z');
  assert.equal(selectDisplaySchedule([month, midMonth], now)?.id, 'mid');
  assert.equal(selectDisplaySchedule([midMonth, month], now)?.id, 'mid');
  // a dated row in the next month stays after it
  const august = flagged('august', '2026-08-02', '2026-08-02');
  assert.equal(selectDisplaySchedule([august, month], now)?.id, 'month');
});

test('a month row is upcoming through its last day', () => {
  const month = flagged('month', '2026-07-01', '2026-07-31', { datePrecision: 'month' });
  assert.equal(selectDisplaySchedule([month], new Date('2026-07-31T12:00:00Z'))?.id, 'month');
});

test('a month row with no end date sorts by its start date (display, then real dates)', () => {
  const flaggedMonth = flagged('flagged-month', '2026-07-01', null, { datePrecision: 'month' });
  const dayAfter = flagged('after', '2026-07-02', '2026-07-02');
  assert.equal(selectDisplaySchedule([dayAfter, flaggedMonth], new Date('2026-06-01T12:00:00Z'))?.id, 'flagged-month');
  // flagged row whose display start is missing too: the real start date stands in
  const noDisplay = { ...flagged('no-display', '2026-07-01', null, { datePrecision: 'month' }), displayStartDate: null };
  assert.equal(selectDisplaySchedule([dayAfter, noDisplay], new Date('2026-06-01T12:00:00Z'))?.id, 'no-display');
});

test('real-date mode (no isDisplay): a month row sorts by its real end date, or its start without one', () => {
  const now = new Date('2026-06-01T12:00:00Z');
  const month = row('month', { eventStartDate: '2026-07-01', eventEndDate: '2026-07-31', datePrecision: 'month' });
  const mid = row('mid', { eventStartDate: '2026-07-15' });
  assert.equal(selectDisplaySchedule([month, mid], now)?.id, 'mid');
  const openMonth = row('open-month', { eventStartDate: '2026-07-01', datePrecision: 'month' });
  assert.equal(selectDisplaySchedule([mid, openMonth], now)?.id, 'open-month');
});

test('a timed row comes before an untimed row of the same day, whatever the order of the input', () => {
  const now = new Date('2026-06-01T12:00:00Z');
  const untimed = row('untimed');
  const late = row('late', { eventStartTime: '23:30:00' });
  assert.equal(selectDisplaySchedule([untimed, late], now)?.id, 'late');
  assert.equal(selectDisplaySchedule([late, untimed], now)?.id, 'late');
});

test('HH:MM and HH:MM:SS are the same time; an unreadable time counts as no time', () => {
  const now = new Date('2026-06-01T12:00:00Z');
  const a = row('a', { eventStartTime: '18:30' });
  const b = row('b', { eventStartTime: '18:30:00' });
  assert.equal(selectDisplaySchedule([a, b], now)?.id, 'a');
  assert.equal(selectDisplaySchedule([b, a], now)?.id, 'b');
  const garbage = row('garbage', { eventStartTime: 'soon' });
  const timed = row('timed', { eventStartTime: '23:59:00' });
  assert.equal(selectDisplaySchedule([garbage, timed], now)?.id, 'timed');
});

test('the next schedule without a time is sorted as an untimed row, never at the main schedule time', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  const main = flagged('main', '2026-06-01', '2026-06-01', { isMainSchedule: true, eventStartTime: '08:00:00' });
  const next = flagged('next', '2026-06-12', '2026-06-12', { eventStartTime: null });
  assert.equal(selectDisplaySchedule([main, next], now)?.id, 'next');
});

test('normalizeSortTime reads the shapes Postgres and fixtures use', () => {
  assert.equal(normalizeSortTime('18:30'), '18:30:00.000000');
  assert.equal(normalizeSortTime('18:30:15'), '18:30:15.000000');
  assert.equal(normalizeSortTime('18:30:15.5'), '18:30:15.500000');
  assert.equal(normalizeSortTime('18:30:15.1234567'), '18:30:15.123456');
  assert.equal(normalizeSortTime(' 07:05 '), '07:05:00.000000');
  assert.equal(normalizeSortTime(null), null);
  assert.equal(normalizeSortTime(undefined), null);
  assert.equal(normalizeSortTime(''), null);
  assert.equal(normalizeSortTime('7:05'), null);
  assert.equal(normalizeSortTime('24:00:00'), null);
  assert.equal(normalizeSortTime('12:60:00'), null);
  assert.equal(normalizeSortTime('12:30:60'), null);
});

test('the sort key puts the markers after every timed row of the day, a month after both', () => {
  const day = (time?: string | null) => scheduleSortKey(row('x', { eventStartTime: time }), false);
  assert.equal(day('18:30'), '2026-07-01T18:30:00.000000');
  assert.equal(day(null), '2026-07-01T23:59:59.999998');
  assert.equal(scheduleSortKey(row('m', { datePrecision: 'month', eventStartTime: '10:00:00' }), false), '2026-07-01T23:59:59.999999');
  assert.equal(compareSortKeys(day('23:59:59'), day(null)), -1);
  assert.equal(compareSortKeys(day(null), day('23:59:59')), 1);
  assert.equal(compareSortKeys(day(null), day(undefined)), 0);
});
