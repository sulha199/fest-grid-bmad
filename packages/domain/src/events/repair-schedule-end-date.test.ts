import { test } from 'node:test';
import assert from 'node:assert';
import { repairScheduleEndDate, repairScheduleEndDates } from './repair-schedule-end-date.js';
import type { GeminiEventPayload } from './types.js';

test('a range over New Year with the year not moved on ends in the next year', () => {
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '2026-01-03'), '2027-01-03');
  assert.strictEqual(repairScheduleEndDate('2026-12-27', '2026-01-10'), '2027-01-10');
});

test('a mistyped end year takes the start year', () => {
  assert.strictEqual(repairScheduleEndDate('2026-12-18', '2023-12-23'), '2026-12-23');
  assert.strictEqual(repairScheduleEndDate('2026-12-18', '2025-12-18'), '2026-12-18');
});

test('no end date when the repaired range is longer than 183 days', () => {
  assert.strictEqual(repairScheduleEndDate('2026-07-01', '2026-06-01'), undefined);
  assert.strictEqual(repairScheduleEndDate('2026-10-01', '2026-04-02'), '2027-04-02');
  assert.strictEqual(repairScheduleEndDate('2026-10-01', '2026-04-03'), undefined);
});

test('no end date when the repaired day does not exist', () => {
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '2024-02-29'), undefined);
});

test('a valid, empty or unreadable end date is left alone', () => {
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '2026-12-25'), '2026-12-25');
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '2027-01-03'), '2027-01-03');
  assert.strictEqual(repairScheduleEndDate('2026-12-25', undefined), undefined);
  assert.strictEqual(repairScheduleEndDate('2026-12-25', null), null);
  assert.strictEqual(repairScheduleEndDate('2026-12-25', ''), '');
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '3 Jan'), '3 Jan');
  assert.strictEqual(repairScheduleEndDate('2026-12-25', '2026-02-31'), '2026-02-31');
  assert.strictEqual(repairScheduleEndDate('soon', '2026-01-03'), '2026-01-03');
});

test('the pass repairs the rows that need it, counts them and leaves its input unchanged', () => {
  const events = [{
    eventName: 'A',
    schedules: [
      { eventStartDate: '2026-12-25', eventEndDate: '2026-01-03' },
      { eventStartDate: '2026-07-01', eventEndDate: '2026-06-01' },
      { eventStartDate: '2026-12-25' },
    ],
  }] as unknown as GeminiEventPayload[];
  const before = structuredClone(events);

  const result = repairScheduleEndDates(events);

  assert.deepStrictEqual(result.counts, { moved: 1, dropped: 1 });
  assert.deepStrictEqual(result.events[0].schedules, [
    { eventStartDate: '2026-12-25', eventEndDate: '2027-01-03' },
    { eventStartDate: '2026-07-01' },
    { eventStartDate: '2026-12-25' },
  ]);
  assert.deepStrictEqual(events, before);
});
