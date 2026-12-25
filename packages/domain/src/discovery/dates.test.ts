import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareByDate, compareText, daysBetween, daysBetweenInstants, hoursBetween, isoWeekStart, startsWithin } from './dates.js';
import { candidate } from './__tests__/fixtures.js';

test('daysBetween counts calendar days, across a month and a leap day', () => {
  assert.equal(daysBetween('2026-12-24', '2026-12-24'), 0);
  assert.equal(daysBetween('2026-12-24', '2027-01-02'), 9);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysBetween('2026-12-24', '2026-12-20'), -4);
});

test('isoWeekStart gives the Monday of the ISO week, Sunday included', () => {
  const monday = isoWeekStart('2026-12-21');
  assert.equal(isoWeekStart('2026-12-21'), monday);
  assert.equal(isoWeekStart('2026-12-27'), monday); // Sunday belongs to the week before the next Monday
  assert.equal(isoWeekStart('2026-12-28'), monday + 7);
});

test('isoWeekStart: ISO week 53 of 2026 crosses the year boundary', () => {
  assert.equal(isoWeekStart('2026-12-28'), isoWeekStart('2027-01-01'));
  assert.equal(isoWeekStart('2027-01-03'), isoWeekStart('2026-12-28'));
  assert.equal(isoWeekStart('2027-01-04'), isoWeekStart('2026-12-28') + 7);
});

test('hoursBetween and daysBetweenInstants measure instants', () => {
  assert.equal(hoursBetween('2026-12-24T00:00:00.000Z', '2026-12-24T06:30:00.000Z'), 6.5);
  assert.equal(daysBetweenInstants(0, 86_400_000 * 3), 3);
});

test('compareText orders by code unit and returns 0 for equal text', () => {
  assert.equal(compareText('a', 'b'), -1);
  assert.equal(compareText('b', 'a'), 1);
  assert.equal(compareText('a', 'a'), 0);
});

test('compareByDate: date ascending, null last, day before month on the same date, then id', () => {
  const early = candidate('z', { startDate: '2026-12-25' });
  const late = candidate('a', { startDate: '2026-12-26' });
  const none = candidate('m', { startDate: null });
  const dayPrecision = candidate('y', { startDate: '2026-12-25' });
  const monthPrecision = candidate('b', { startDate: '2026-12-25', datePrecision: 'month' });
  assert.ok(compareByDate(early, late) < 0);
  assert.ok(compareByDate(late, early) > 0);
  assert.ok(compareByDate(late, none) < 0);
  assert.ok(compareByDate(none, late) > 0);
  assert.ok(compareByDate(dayPrecision, monthPrecision) < 0, 'day-precision first even with a later id');
  assert.ok(compareByDate(monthPrecision, dayPrecision) > 0);
  assert.ok(compareByDate(candidate('a', { startDate: null }), candidate('b', { startDate: null })) < 0);
  assert.ok(compareByDate(early, dayPrecision) > 0, 'same date and precision: the id decides');
});

test('startsWithin: inclusive on both ends, never for a month date, a null date or a past date', () => {
  const day = (offset: string | null, datePrecision: 'day' | 'month' = 'day') =>
    candidate('x', { startDate: offset, datePrecision });
  assert.equal(startsWithin(day('2026-12-24'), '2026-12-24', 3), true);
  assert.equal(startsWithin(day('2026-12-27'), '2026-12-24', 3), true);
  assert.equal(startsWithin(day('2026-12-28'), '2026-12-24', 3), false);
  assert.equal(startsWithin(day('2026-12-23'), '2026-12-24', 3), false);
  assert.equal(startsWithin(day('2026-12-26', 'month'), '2026-12-24', 3), false);
  assert.equal(startsWithin(day(null), '2026-12-24', 3), false);
});
