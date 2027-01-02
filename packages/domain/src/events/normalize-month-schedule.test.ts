import { test } from 'node:test';
import assert from 'node:assert';
import { isWholeMonthRange, normalizeMonthSchedule } from './normalize-month-schedule.js';

test('normalizeMonthSchedule: any date of a 31-day month gives its first and last day, times null', () => {
  const expected = { startDate: '2027-05-01', endDate: '2027-05-31', startTime: null, endTime: null };
  for (const date of ['2027-05-01', '2027-05-17', '2027-05-31']) assert.deepStrictEqual(normalizeMonthSchedule(date), expected);
});

test('normalizeMonthSchedule: 30-day months, December and January', () => {
  assert.strictEqual(normalizeMonthSchedule('2027-04-09').endDate, '2027-04-30');
  assert.strictEqual(normalizeMonthSchedule('2027-12-25').endDate, '2027-12-31');
  assert.strictEqual(normalizeMonthSchedule('2027-12-25').startDate, '2027-12-01');
  assert.strictEqual(normalizeMonthSchedule('2028-01-31').endDate, '2028-01-31');
});

test('normalizeMonthSchedule: February in a leap year, a common year and a century year', () => {
  assert.strictEqual(normalizeMonthSchedule('2028-02-10').endDate, '2028-02-29');
  assert.strictEqual(normalizeMonthSchedule('2027-02-10').endDate, '2027-02-28');
  assert.strictEqual(normalizeMonthSchedule('2100-02-10').endDate, '2100-02-28');
  assert.strictEqual(normalizeMonthSchedule('2000-02-10').endDate, '2000-02-29');
});

test('isWholeMonthRange: true only for the first to the last day of one month', () => {
  assert.strictEqual(isWholeMonthRange('2027-05-01', '2027-05-31'), true);
  assert.strictEqual(isWholeMonthRange('2028-02-01', '2028-02-29'), true);
  assert.strictEqual(isWholeMonthRange('2027-05-01', '2027-05-30'), false);
  assert.strictEqual(isWholeMonthRange('2027-05-02', '2027-05-31'), false);
  assert.strictEqual(isWholeMonthRange('2027-05-01', '2027-06-30'), false);
  assert.strictEqual(isWholeMonthRange('2027-05-01', null), false);
});
