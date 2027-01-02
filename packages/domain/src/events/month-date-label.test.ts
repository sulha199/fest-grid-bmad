import { test } from 'node:test';
import assert from 'node:assert';
import { getMonthDateParts, getMonthRowStatus } from './month-date-label.js';

const may = { datePrecision: 'month', stage: 'event', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31' };

test('a month row gives its month, its last day and its stage', () => {
  assert.deepStrictEqual(getMonthDateParts(may), { stage: 'event', month: '2027-05-01', lastDay: '2027-05-31' });
});

test('display dates win over the event dates, and a missing stage reads as event', () => {
  assert.deepStrictEqual(
    getMonthDateParts({ datePrecision: 'month', eventStartDate: '2027-04-01', displayStartDate: '2027-05-01', displayEndDate: '2027-05-31' }),
    { stage: 'event', month: '2027-05-01', lastDay: '2027-05-31' },
  );
});

test('leap February and December are whole months', () => {
  assert.deepStrictEqual(getMonthDateParts({ ...may, stage: 'registration', eventStartDate: '2028-02-01', eventEndDate: '2028-02-29' }), {
    stage: 'registration',
    month: '2028-02-01',
    lastDay: '2028-02-29',
  });
  assert.ok(getMonthDateParts({ ...may, eventStartDate: '2027-12-01', eventEndDate: '2027-12-31' }));
});

test('a day row, a missing precision and a malformed month row give null', () => {
  assert.strictEqual(getMonthDateParts({ ...may, datePrecision: 'day' }), null);
  assert.strictEqual(getMonthDateParts({ ...may, datePrecision: null }), null);
  assert.strictEqual(getMonthDateParts({ ...may, datePrecision: undefined }), null);
  assert.strictEqual(getMonthDateParts({ ...may, eventEndDate: '2027-05-30' }), null);
  assert.strictEqual(getMonthDateParts({ ...may, eventEndDate: null }), null);
  assert.strictEqual(getMonthDateParts({ ...may, eventEndDate: undefined }), null);
  assert.strictEqual(getMonthDateParts({ ...may, eventStartDate: '2027-05-02' }), null);
  assert.strictEqual(getMonthDateParts({ ...may, eventStartDate: 'not a date' }), null);
});

const parts = { month: '2027-05-01', lastDay: '2027-05-31' };

test('status: the day before, the first day, the last day and the day after (UTC)', () => {
  assert.strictEqual(getMonthRowStatus(parts, new Date('2027-04-30T12:00:00Z'), 'UTC'), 'UPCOMING');
  assert.strictEqual(getMonthRowStatus(parts, new Date('2027-05-01T00:00:00Z'), 'UTC'), 'THIS_MONTH');
  assert.strictEqual(getMonthRowStatus(parts, new Date('2027-05-31T23:59:59Z'), 'UTC'), 'THIS_MONTH');
  assert.strictEqual(getMonthRowStatus(parts, new Date('2027-06-01T00:00:00Z'), 'UTC'), 'ENDED');
});

test('status follows the venue zone, east and west of UTC', () => {
  // 2027-04-30 20:00 UTC is already 1 May in Jakarta (UTC+7) and still 30 April in New York.
  const instant = new Date('2027-04-30T20:00:00Z');
  assert.strictEqual(getMonthRowStatus(parts, instant, 'Asia/Jakarta'), 'THIS_MONTH');
  assert.strictEqual(getMonthRowStatus(parts, instant, 'America/New_York'), 'UPCOMING');
  // 2027-05-31 20:00 UTC is already 1 June in Jakarta, still 31 May in New York.
  const end = new Date('2027-05-31T20:00:00Z');
  assert.strictEqual(getMonthRowStatus(parts, end, 'Asia/Jakarta'), 'ENDED');
  assert.strictEqual(getMonthRowStatus(parts, end, 'America/New_York'), 'THIS_MONTH');
});

test('an invalid instant reads as upcoming and an invalid zone uses the runtime zone', () => {
  assert.strictEqual(getMonthRowStatus(parts, new Date('nope'), 'UTC'), 'UPCOMING');
  assert.strictEqual(getMonthRowStatus(parts, new Date('2000-01-01T00:00:00Z'), 'Not/AZone'), 'UPCOMING');
  assert.strictEqual(getMonthRowStatus(parts, new Date('2000-01-01T00:00:00Z'), undefined), 'UPCOMING');
});
