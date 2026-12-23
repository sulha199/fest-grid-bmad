import { test } from 'node:test';
import assert from 'node:assert';
import { getDummyDateLabelParts, isDummyDateLabelActive, isRealCalendarDay } from './dummy-date-label.js';

const base = { displayIsDummy: true, eventStartDate: '2026-11-01' };

test('registration shows the END of the window and keeps the row last day', () => {
  assert.deepStrictEqual(
    getDummyDateLabelParts({ ...base, stage: 'registration', displayStartDate: '2026-11-06', displayEndDate: null, eventEndDate: '2026-11-06' }),
    { stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' },
  );
});

test('submission shows the end of its window, through the whole window', () => {
  assert.deepStrictEqual(
    getDummyDateLabelParts({ ...base, stage: 'submission', displayStartDate: '2026-11-01', displayEndDate: '2026-11-12' }),
    { stage: 'submission', day: '2026-11-12', lastDay: '2026-11-12' },
  );
});

test('a window stage with no end date falls back to the display start, then the event start', () => {
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'registration', displayStartDate: '2026-11-03' })?.day, '2026-11-03');
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'submission' })?.day, '2026-11-01');
});

test('announcement and preparation show the START; a multi-day row keeps its label through its last day', () => {
  assert.deepStrictEqual(
    getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: '2026-10-17', displayEndDate: '2026-10-19' }),
    { stage: 'announcement', day: '2026-10-17', lastDay: '2026-10-19' },
  );
  assert.deepStrictEqual(
    getDummyDateLabelParts({ ...base, stage: 'preparation', displayStartDate: null, eventEndDate: '2026-11-14' }),
    { stage: 'preparation', day: '2026-11-01', lastDay: '2026-11-14' },
  );
});

test('a window across a year boundary keeps both days as given', () => {
  assert.deepStrictEqual(
    getDummyDateLabelParts({ displayIsDummy: true, stage: 'submission', eventStartDate: '2026-12-20', displayEndDate: '2027-01-05' }),
    { stage: 'submission', day: '2027-01-05', lastDay: '2027-01-05' },
  );
});

test('event, other, a missing or unknown stage, and a non-dummy row give null', () => {
  for (const stage of ['event', 'other', undefined, null, 'mystery']) {
    assert.strictEqual(getDummyDateLabelParts({ ...base, stage }), null);
  }
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'registration', displayIsDummy: false }), null);
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'registration', displayIsDummy: null }), null);
  assert.strictEqual(getDummyDateLabelParts({ eventStartDate: '2026-11-01', stage: 'registration' }), null);
});

test('a value that is not a YYYY-MM-DD day gives null instead of a broken label', () => {
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: 'soon' }), null);
  assert.strictEqual(getDummyDateLabelParts({ displayIsDummy: true, stage: 'announcement', eventStartDate: '' }), null);
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: '2026-10-17', displayEndDate: '17/10' }), null);
});

test('a day that has the shape but is not on the calendar gives null (no rolled-over day)', () => {
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: '2026-02-30' }), null);
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'registration', displayEndDate: '2026-04-31' }), null);
  assert.strictEqual(isRealCalendarDay('2026-02-30'), false);
  assert.strictEqual(isRealCalendarDay('2026-13-01'), false);
  assert.strictEqual(isRealCalendarDay('2028-02-29'), true);
  assert.strictEqual(isRealCalendarDay(null), false);
  assert.strictEqual(isRealCalendarDay(undefined), false);
});

test('a row whose last day is before its first day gives null', () => {
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: '2026-10-19', displayEndDate: '2026-10-17' }), null);
  assert.strictEqual(getDummyDateLabelParts({ ...base, stage: 'announcement', displayStartDate: '2026-10-17', displayEndDate: '2026-10-17' })?.day, '2026-10-17');
});

test('a last day that is not a real day is never active', () => {
  assert.strictEqual(isDummyDateLabelActive('zzz', new Date('2026-11-06T00:00:00Z'), 'UTC'), false);
  assert.strictEqual(isDummyDateLabelActive('2026-02-30', new Date('2026-01-01T00:00:00Z'), 'UTC'), false);
});

test('the day rule: window stages print the end, announcement and preparation the start (the card and the timeline are pinned together in EventScheduleTimeline.test.tsx)', () => {
  const row = { displayIsDummy: true, eventStartDate: '2026-01-01', displayStartDate: '2026-02-01', displayEndDate: '2026-03-01' };
  const days = (['registration', 'submission', 'announcement', 'preparation'] as const).map((stage) => getDummyDateLabelParts({ ...row, stage })?.day);
  assert.deepStrictEqual(days, ['2026-03-01', '2026-03-01', '2026-02-01', '2026-02-01']);
});

test('the last day itself still shows, the day after does not', () => {
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-06T16:59:59Z'), 'Asia/Jakarta'), true);
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-06T17:00:00Z'), 'Asia/Jakarta'), false);
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-05T12:00:00Z'), 'Asia/Jakarta'), true);
});

test('the local day, not the UTC day, decides in a zone far ahead of UTC', () => {
  // 2026-11-06 20:00 UTC is already 2026-11-07 in Pacific/Kiritimati (UTC+14).
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-06T20:00:00Z'), 'Pacific/Kiritimati'), false);
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-06T09:59:00Z'), 'Pacific/Kiritimati'), true);
});

test('the local day, not the UTC day, decides in a zone far behind UTC', () => {
  // 2026-11-07 05:00 UTC is still 2026-11-06 in Pacific/Pago_Pago (UTC-11).
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-07T05:00:00Z'), 'Pacific/Pago_Pago'), true);
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('2026-11-07T11:00:00Z'), 'Pacific/Pago_Pago'), false);
});

test('a year boundary compares as dates', () => {
  assert.strictEqual(isDummyDateLabelActive('2027-01-01', new Date('2026-12-31T12:00:00Z'), 'UTC'), true);
  assert.strictEqual(isDummyDateLabelActive('2026-12-31', new Date('2027-01-01T00:00:00Z'), 'UTC'), false);
});

test('a missing or invalid time zone falls back to the runtime zone without throwing', () => {
  const now = new Date();
  const expected = isDummyDateLabelActive('9999-12-31', now, undefined);
  assert.strictEqual(expected, true);
  assert.strictEqual(isDummyDateLabelActive('9999-12-31', now, 'Not/AZone'), true);
  assert.strictEqual(isDummyDateLabelActive('1970-01-01', now, 'Not/AZone'), false);
  assert.strictEqual(isDummyDateLabelActive('1970-01-01', now, ''), false);
});

test('an invalid instant is never active', () => {
  assert.strictEqual(isDummyDateLabelActive('2026-11-06', new Date('nope'), 'UTC'), false);
});
