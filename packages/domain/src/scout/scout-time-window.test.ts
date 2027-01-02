import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildNotEndedCondition, buildTemporalCondition } from '../events/buildEventsQueryCondition.js';
import { buildScoutTimeCondition } from './scout-time-window.js';

// The Time matrix of the story's Dev Notes: one case per row, with the exact values.
const MATRIX: ReadonlyArray<{
  name: string; now: string; tz: string; today: string; localNow: string;
  weekend: [string, string]; month: [string, string];
}> = [
  { name: 'Monday', now: '2026-12-21T05:00:00Z', tz: 'Asia/Jakarta', today: '2026-12-21', localNow: '2026-12-21T12:00:00', weekend: ['2026-12-26', '2026-12-27'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'Friday', now: '2026-12-25T07:00:00Z', tz: 'Asia/Jakarta', today: '2026-12-25', localNow: '2026-12-25T14:00:00', weekend: ['2026-12-26', '2026-12-27'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'Saturday', now: '2026-12-26T05:00:00Z', tz: 'Asia/Jakarta', today: '2026-12-26', localNow: '2026-12-26T12:00:00', weekend: ['2026-12-26', '2026-12-27'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'Sunday', now: '2026-12-27T05:00:00Z', tz: 'Asia/Jakarta', today: '2026-12-27', localNow: '2026-12-27T12:00:00', weekend: ['2026-12-27', '2026-12-27'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'last day of a month (Saturday)', now: '2026-02-28T05:00:00Z', tz: 'UTC', today: '2026-02-28', localNow: '2026-02-28T05:00:00', weekend: ['2026-02-28', '2026-03-01'], month: ['2026-02-01', '2026-02-28'] },
  { name: 'last day of a year (Thursday)', now: '2026-12-31T05:00:00Z', tz: 'UTC', today: '2026-12-31', localNow: '2026-12-31T05:00:00', weekend: ['2027-01-02', '2027-01-03'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'local Sunday 23:59:59', now: '2026-12-27T16:59:59Z', tz: 'Asia/Jakarta', today: '2026-12-27', localNow: '2026-12-27T23:59:59', weekend: ['2026-12-27', '2026-12-27'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'local Monday 00:00:00', now: '2026-12-27T17:00:00Z', tz: 'Asia/Jakarta', today: '2026-12-28', localNow: '2026-12-28T00:00:00', weekend: ['2027-01-02', '2027-01-03'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'local 31 Dec 23:59:59', now: '2026-12-31T16:59:59Z', tz: 'Asia/Jakarta', today: '2026-12-31', localNow: '2026-12-31T23:59:59', weekend: ['2027-01-02', '2027-01-03'], month: ['2026-12-01', '2026-12-31'] },
  { name: 'local 1 Jan 00:00:00', now: '2026-12-31T17:00:00Z', tz: 'Asia/Jakarta', today: '2027-01-01', localNow: '2027-01-01T00:00:00', weekend: ['2027-01-02', '2027-01-03'], month: ['2027-01-01', '2027-01-31'] },
];

const notEnded = (localNow: string, today: string) => ({
  field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: localNow, today },
});

describe('Scout time windows, Time matrix (AC 4)', () => {
  for (const row of MATRIX) {
    it(`THIS_WEEKEND and THIS_MONTH: ${row.name}`, () => {
      const now = new Date(row.now);
      assert.deepEqual(buildScoutTimeCondition('THIS_WEEKEND', now, row.tz), {
        operator: 'and',
        conditions: [
          { field: 'scheduleDateRange', operator: 'overlaps', value: { from: row.weekend[0], to: row.weekend[1] } },
          notEnded(row.localNow, row.today),
        ],
      });
      assert.deepEqual(buildScoutTimeCondition('THIS_MONTH', now, row.tz), {
        operator: 'and',
        conditions: [
          {
            field: 'scheduleDateRange',
            operator: 'overlaps',
            value: { from: row.month[0], to: row.month[1], pastCutoff: { instant: now.toISOString(), hidePastEventsAfterDays: 0 } },
          },
          notEnded(row.localNow, row.today),
        ],
      });
    });
  }

  it('the weekdays of the matrix are the ones the story names', () => {
    const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
    assert.equal(weekday('2026-12-21'), 1);
    assert.equal(weekday('2026-12-25'), 5);
    assert.equal(weekday('2026-12-26'), 6);
    assert.equal(weekday('2026-12-27'), 0);
    assert.equal(weekday('2026-02-28'), 6);
    assert.equal(weekday('2026-12-31'), 4);
  });

  it('TODAY and NEXT_7_DAYS are buildTemporalCondition, unchanged', () => {
    const now = new Date('2026-12-25T07:00:00Z');
    for (const time of ['TODAY', 'NEXT_7_DAYS']) {
      assert.deepEqual(buildScoutTimeCondition(time, now, 'Asia/Jakarta'), buildTemporalCondition(time, now, 'Asia/Jakarta'));
    }
  });

  it('every window ends with the shared notEnded leaf', () => {
    const now = new Date('2026-12-25T07:00:00Z');
    for (const time of ['TODAY', 'NEXT_7_DAYS', 'THIS_WEEKEND', 'THIS_MONTH']) {
      const group = buildScoutTimeCondition(time, now, 'Asia/Jakarta') as { conditions: unknown[] };
      assert.deepEqual(group.conditions[1], buildNotEndedCondition(now, 'Asia/Jakarta'));
    }
  });

  it('returns undefined for a value that is not one of the four windows (UPCOMING is not a Scout window)', () => {
    const now = new Date('2026-12-25T07:00:00Z');
    for (const time of ['UPCOMING', 'NEXT_YEAR', '']) {
      assert.equal(buildScoutTimeCondition(time, now, 'UTC'), undefined);
    }
  });
});

describe('a month-only event and the two windows (AC 4)', () => {
  // Test-local copy of the one rule of `precisionSql` in packages/graphql-select/drizzle-where.ts: a month-only
  // event matches only when the window has no end, or holds the whole month.
  type Window = { from: string; to: string | null };
  const matches = (window: Window, row: { start: string; end: string }) =>
    window.to === null || (window.from <= row.start && window.to >= row.end);
  const monthRow = { start: '2026-12-01', end: '2026-12-31' };
  const windowOf = (time: string, nowIso: string, tz: string): Window => {
    const group = buildScoutTimeCondition(time, new Date(nowIso), tz) as { conditions: Array<{ value: Window }> };
    return group.conditions[0].value;
  };

  it('is found by THIS_MONTH on the last day of the month and never by THIS_WEEKEND', () => {
    const lastDay = '2026-12-31T05:00:00Z';
    assert.equal(matches(windowOf('THIS_MONTH', lastDay, 'UTC'), monthRow), true);
    assert.equal(matches(windowOf('THIS_WEEKEND', lastDay, 'UTC'), monthRow), false);
    assert.equal(matches(windowOf('THIS_MONTH', '2026-12-25T07:00:00Z', 'Asia/Jakarta'), monthRow), true); // a Friday of the month
    assert.equal(matches(windowOf('THIS_WEEKEND', '2026-12-25T07:00:00Z', 'Asia/Jakarta'), monthRow), false);
    assert.equal(matches(windowOf('THIS_WEEKEND', '2026-12-27T05:00:00Z', 'Asia/Jakarta'), monthRow), false);
  });
});
