import { test } from 'node:test';
import assert from 'node:assert';
import { applyMonthPrecision, formatMonthPrecisionLog, hasMonthPrecisionActivity, type MonthPrecisionCounts } from './apply-month-precision.js';
import { isWholeMonthRange } from './normalize-month-schedule.js';
import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';

// All fixtures are fictional.
const schedule = (extra: Partial<GeminiSchedulePayload> = {}): GeminiSchedulePayload => ({ isMainSchedule: true, eventStartDate: '2027-05-15', ...extra });
const event = (schedules: GeminiSchedulePayload[], eventName = 'Fictional Fair'): GeminiEventPayload => ({ eventName, types: [], categories: [], schedules, confidenceScore: 0.9 });
const only = (events: GeminiEventPayload[]) => events[0].schedules[0];
const ZERO: MonthPrecisionCounts = { monthRows: 0, monthTimeDropped: 0, monthSpanKeptAsDay: 0, monthWeekdaysKeptAsDay: 0, monthDateInvalid: 0 };

test('a month row becomes the whole month: first and last day, times removed, precision kept', () => {
  const result = applyMonthPrecision([event([schedule({ datePrecision: 'month' })])]);
  assert.deepStrictEqual(only(result.events), { isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' });
  assert.deepStrictEqual(result.counts, { ...ZERO, monthRows: 1 });
});

test('an end date in the same month is ignored; the model-invented first day and a non-first start day both give the first', () => {
  const sameMonth = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2027-05-01', eventEndDate: '2027-05-20' })])]);
  assert.strictEqual(only(sameMonth.events).eventEndDate, '2027-05-31');
  assert.strictEqual(only(sameMonth.events).eventStartDate, '2027-05-01');
  const earlierEnd = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventEndDate: '2027-04-30' })])]);
  assert.strictEqual(only(earlierEnd.events).eventEndDate, '2027-05-31');
  assert.strictEqual(earlierEnd.counts.monthRows, 1);
});

test('times are removed and counted once per row that carried a non-empty time (start, end, both, blank or null)', () => {
  const rows = [
    schedule({ datePrecision: 'month', eventStartTime: '19:00:00' }),
    schedule({ datePrecision: 'month', eventEndTime: '21:00:00' }),
    schedule({ datePrecision: 'month', eventStartTime: '19:00:00', eventEndTime: '21:00:00' }),
    schedule({ datePrecision: 'month', eventStartTime: '  ', eventEndTime: '' }),
    schedule({ datePrecision: 'month', eventStartTime: null as unknown as undefined }),
  ];
  const result = applyMonthPrecision([event(rows)]);
  assert.strictEqual(result.counts.monthTimeDropped, 3);
  assert.strictEqual(result.counts.monthRows, 5);
  for (const row of result.events[0].schedules) {
    assert.ok(!('eventStartTime' in row) && !('eventEndTime' in row));
  }
});

test('a month row with an empty or null weekday list becomes a month row without the key; other fields survive', () => {
  const result = applyMonthPrecision([
    event([
      schedule({ datePrecision: 'month', applicableDaysOfWeek: [], title: 'Fictional Market', location: 'Fictional Hall', performers: ['A'] }),
      schedule({ datePrecision: 'month', applicableDaysOfWeek: null as unknown as undefined }),
    ]),
  ]);
  assert.deepStrictEqual(result.events[0].schedules[0], {
    isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month', title: 'Fictional Market', location: 'Fictional Hall', performers: ['A'],
  });
  assert.ok(!('applicableDaysOfWeek' in result.events[0].schedules[1]));
  assert.strictEqual(result.counts.monthRows, 2);
});

test('an end date in a later month keeps the day range as the model returned it, times included, and counts monthSpanKeptAsDay', () => {
  const given = schedule({ datePrecision: 'month', eventStartDate: '2027-05-10', eventEndDate: '2027-06-30', eventStartTime: '09:00:00', eventEndTime: '17:00:00' });
  const result = applyMonthPrecision([event([given])]);
  assert.deepStrictEqual(only(result.events), { isMainSchedule: true, eventStartDate: '2027-05-10', eventEndDate: '2027-06-30', eventStartTime: '09:00:00', eventEndTime: '17:00:00' });
  assert.deepStrictEqual(result.counts, { ...ZERO, monthSpanKeptAsDay: 1 });
  // a later year and a December to January span count as a later month too
  const year = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2027-12-05', eventEndDate: '2028-01-05' })])]);
  assert.strictEqual(year.counts.monthSpanKeptAsDay, 1);
});

test('a malformed end date is ignored for the span test (it never counts as a later month)', () => {
  const result = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventEndDate: 'soon' }), schedule({ datePrecision: 'month', eventEndDate: null as unknown as undefined })])]);
  assert.deepStrictEqual(result.counts, { ...ZERO, monthRows: 2 });
  assert.strictEqual(result.events[0].schedules[0].eventEndDate, '2027-05-31');
});

test('a month row with weekdays stays a day row as given and counts monthWeekdaysKeptAsDay', () => {
  const given = schedule({ datePrecision: 'month', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', applicableDaysOfWeek: ['FRIDAY'], eventStartTime: '18:00:00' });
  const result = applyMonthPrecision([event([given])]);
  assert.deepStrictEqual(only(result.events), { isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', applicableDaysOfWeek: ['FRIDAY'], eventStartTime: '18:00:00' });
  assert.deepStrictEqual(result.counts, { ...ZERO, monthWeekdaysKeptAsDay: 1 });
});

test('a start date that is not a calendar date stays a day row as given and counts monthDateInvalid (every invalid shape)', () => {
  const bad = ['2027-13-05', '2027-00-10', '2027-05-00', '2027-05-32', '2027-02-30', '2027-02-29', '0099-05-10', 'May 2027', '2027-5-1', '', '2027-05-01T10:00'];
  for (const value of bad) {
    const result = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: value })])]);
    assert.deepStrictEqual(only(result.events), { isMainSchedule: true, eventStartDate: value }, value);
    assert.deepStrictEqual(result.counts, { ...ZERO, monthDateInvalid: 1 }, value);
  }
  const leap = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2028-02-29' })])]);
  assert.strictEqual(leap.counts.monthRows, 1);
});

test('a day, null or absent precision leaves the row as it is, with the day and null key removed', () => {
  const absent = schedule({ eventEndDate: '2027-05-16' });
  const result = applyMonthPrecision([event([absent, schedule({ datePrecision: 'day' }), schedule({ datePrecision: null })])]);
  assert.deepStrictEqual(result.events[0].schedules[0], absent);
  assert.deepStrictEqual(result.events[0].schedules[1], schedule());
  assert.deepStrictEqual(result.events[0].schedules[2], schedule());
  assert.ok(!('datePrecision' in result.events[0].schedules[1]) && !('datePrecision' in result.events[0].schedules[2]));
  assert.deepStrictEqual(result.counts, ZERO);
});

test('a post with several events and mixed rows: no event or schedule is dropped, counts add up', () => {
  const events = [
    event([schedule({ datePrecision: 'month' }), schedule({ eventStartDate: '2027-06-12', eventStartTime: '10:00:00' })], 'Fictional Fair A'),
    event([schedule({ datePrecision: 'month', eventStartDate: '2027-02-03', eventEndDate: '2027-03-09' }), schedule({ datePrecision: 'month', eventStartDate: '2027-02-30' })], 'Fictional Fair B'),
    event([], 'Fictional Fair C'),
  ];
  const result = applyMonthPrecision(events);
  assert.deepStrictEqual(result.events.map((e) => [e.eventName, e.schedules.length]), [['Fictional Fair A', 2], ['Fictional Fair B', 2], ['Fictional Fair C', 0]]);
  assert.deepStrictEqual(result.counts, { ...ZERO, monthRows: 1, monthSpanKeptAsDay: 1, monthDateInvalid: 1 });
  assert.deepStrictEqual(result.events[0].schedules[1], { isMainSchedule: true, eventStartDate: '2027-06-12', eventStartTime: '10:00:00' });
});

test('the input is never mutated and the result shares no event or schedule object with it', () => {
  const input = [event([schedule({ datePrecision: 'month', eventStartTime: '10:00:00', applicableDaysOfWeek: [] }), schedule({ datePrecision: 'day' })])];
  const snapshot = JSON.stringify(input);
  const result = applyMonthPrecision(input);
  assert.strictEqual(JSON.stringify(input), snapshot);
  assert.notStrictEqual(result.events[0], input[0]);
  assert.notStrictEqual(result.events[0].schedules[0], input[0].schedules[0]);
  assert.notStrictEqual(result.events[0].schedules[1], input[0].schedules[1]);
});

test('idempotent: applying it twice gives the same events', () => {
  const input = [
    event([
      schedule({ datePrecision: 'month', eventStartTime: '10:00:00' }),
      schedule({ datePrecision: 'month', eventStartDate: '2027-05-10', eventEndDate: '2027-07-01' }),
      schedule({ datePrecision: 'month', applicableDaysOfWeek: ['MONDAY'] }),
      schedule({ datePrecision: 'month', eventStartDate: 'bad' }),
      schedule({ datePrecision: 'day' }),
    ]),
  ];
  const once = applyMonthPrecision(input);
  const twice = applyMonthPrecision(once.events);
  assert.deepStrictEqual(twice.events, once.events);
});

test('property: every month row it emits is one whole month with null times, for every day of two years (leap February, December, 30- and 31-day months)', () => {
  let rows = 0;
  for (const year of [2027, 2028]) {
    for (let month = 1; month <= 12; month++) {
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      for (let day = 1; day <= last; day++) {
        const start = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const withTimes = schedule({ datePrecision: 'month', eventStartDate: start, eventEndDate: start, eventStartTime: '08:00:00', eventEndTime: '09:00:00' });
        const row = applyMonthPrecision([event([withTimes])]).events[0].schedules[0];
        rows++;
        assert.strictEqual(row.datePrecision, 'month', start);
        assert.ok(isWholeMonthRange(row.eventStartDate, row.eventEndDate ?? null), `${start} -> ${row.eventStartDate}..${row.eventEndDate}`);
        assert.ok(!('eventStartTime' in row) && !('eventEndTime' in row), start);
      }
    }
  }
  assert.strictEqual(rows, 365 + 366);
  assert.strictEqual(applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2028-02-10' })])]).events[0].schedules[0].eventEndDate, '2028-02-29');
  assert.strictEqual(applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2027-02-10' })])]).events[0].schedules[0].eventEndDate, '2027-02-28');
});

test('hasMonthPrecisionActivity and the log line: numbers and the post id only, none when every count is 0', () => {
  assert.strictEqual(hasMonthPrecisionActivity(ZERO), false);
  assert.strictEqual(formatMonthPrecisionLog('processAiJob', 'post-1', ZERO), null);
  for (const key of Object.keys(ZERO) as (keyof MonthPrecisionCounts)[]) {
    assert.strictEqual(hasMonthPrecisionActivity({ ...ZERO, [key]: 1 }), true, key);
  }
  assert.strictEqual(
    formatMonthPrecisionLog('processExtractionStep', 'post-2', { monthRows: 3, monthTimeDropped: 1, monthSpanKeptAsDay: 2, monthWeekdaysKeptAsDay: 4, monthDateInvalid: 5 }),
    '[processExtractionStep] month-precision post=post-2 monthRows=3 monthTimeDropped=1 monthSpanKeptAsDay=2 monthWeekdaysKeptAsDay=4 monthDateInvalid=5'
  );
});

test('Story 11.34 (stepped path): one month item dated with two different invented days in two answers has one dedupe key after normalising', async () => {
  const { newEventsByKey } = await import('../posts/extraction-cursor.js');
  const stepOne = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2027-05-09' })], 'Fictional Fair')]).events;
  const stepTwo = applyMonthPrecision([event([schedule({ datePrecision: 'month', eventStartDate: '2027-05-23' })], 'Fictional Fair')]).events;
  const first = newEventsByKey([], stepOne);
  assert.strictEqual(first.fresh.length, 1);
  assert.deepStrictEqual(first.keys, ['fictional fair|2027-05-01']);
  const second = newEventsByKey(first.keys, stepTwo);
  assert.strictEqual(second.fresh.length, 0, 'the second answer finds the key and has nothing new');
  // Without the normalisation the two answers would have been two events.
  const raw = newEventsByKey(newEventsByKey([], [event([schedule({ eventStartDate: '2027-05-09' })])]).keys, [event([schedule({ eventStartDate: '2027-05-23' })])]);
  assert.strictEqual(raw.fresh.length, 1);
});
