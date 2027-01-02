import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { QueryCondition } from '../query/queryDsl.js';
import { isGroupCondition } from '../query/queryDsl.js';
import { buildTemporalCondition } from './buildEventsQueryCondition.js';
import {
  buildHeaderTimeCondition,
  buildThisWeekendCondition,
  isCalendarDate,
  parseHeaderTime,
  type HeaderTimeValue,
} from './header-time.js';

// 2027-01-02 is a Saturday. In Jakarta (UTC+7) this instant is already Sunday 2027-01-03, 01:00.
const SATURDAY_UTC = new Date('2027-01-02T05:00:00Z');
const JAKARTA_SUNDAY = new Date('2027-01-02T18:00:00Z');

// Test-local copy of the `collectExactDates` closure inside `Query.events`: descend `and` groups only.
function collectExactDates(condition: QueryCondition, found: string[] = []): string[] {
  if (isGroupCondition(condition)) {
    if (condition.operator === 'and') condition.conditions.forEach((child) => collectExactDates(child, found));
    return found;
  }
  if (condition.field === 'scheduleDateRange' && condition.operator === 'overlaps' && condition.value.from === condition.value.to) {
    found.push(condition.value.from);
  }
  return found;
}

const overlaps = (from: string, to: string) => ({ field: 'scheduleDateRange', operator: 'overlaps', value: { from, to } });

describe('isCalendarDate', () => {
  it('accepts only a real yyyy-mm-dd date', () => {
    assert.equal(isCalendarDate('2027-02-28'), true);
    assert.equal(isCalendarDate('2028-02-29'), true);
    for (const bad of ['2027-02-30', '2027-13-01', '2027-00-10', '2027-1-5', '27-01-05', '0027-01-05', '2027-01-05T00:00', '', 'TODAY']) {
      assert.equal(isCalendarDate(bad), false, bad);
    }
  });
});

describe('parseHeaderTime (AC 7)', () => {
  const today = '2027-01-02';

  it('accepts the three keywords', () => {
    for (const value of ['TODAY', 'TOMORROW', 'WEEKEND']) assert.equal(parseHeaderTime(value, today), value);
  });

  it('accepts today and a later real date', () => {
    assert.equal(parseHeaderTime('2027-01-02', today), '2027-01-02');
    assert.equal(parseHeaderTime('2027-03-05', today), '2027-03-05');
    assert.equal(parseHeaderTime('2028-02-29', today), '2028-02-29');
  });

  it('gives null for every other value (the list opens as Any)', () => {
    for (const bad of ['NEXT_7_DAYS', 'UPCOMING', 'today', '', '2027-02-30', '2027-1-5', '2027-01-01', '2026-12-31', 'garbage']) {
      assert.equal(parseHeaderTime(bad, today), null, bad);
    }
    assert.equal(parseHeaderTime(null, today), null);
    assert.equal(parseHeaderTime(undefined, today), null);
  });
});

describe('buildHeaderTimeCondition (AC 8, 9)', () => {
  const notEnded = (now: string, today: string) => ({ field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now, today } });

  it('TODAY is the Today condition in a one-child or', () => {
    assert.deepEqual(buildHeaderTimeCondition('TODAY', SATURDAY_UTC, 'UTC'), {
      operator: 'or',
      conditions: [buildTemporalCondition('TODAY', SATURDAY_UTC, 'UTC')],
    });
  });

  it('TODAY counts the viewer day, not the UTC day', () => {
    assert.deepEqual(buildHeaderTimeCondition('TODAY', JAKARTA_SUNDAY, 'Asia/Jakarta'), {
      operator: 'or',
      conditions: [{ operator: 'and', conditions: [overlaps('2027-01-03', '2027-01-03'), notEnded('2027-01-03T01:00:00', '2027-01-03')] }],
    });
  });

  it('TOMORROW is the next day of the viewer, across a month and a year boundary', () => {
    assert.deepEqual(buildHeaderTimeCondition('TOMORROW', SATURDAY_UTC, 'UTC'), { operator: 'or', conditions: [overlaps('2027-01-03', '2027-01-03')] });
    assert.deepEqual(buildHeaderTimeCondition('TOMORROW', new Date('2026-12-31T20:00:00Z'), 'UTC'), { operator: 'or', conditions: [overlaps('2027-01-01', '2027-01-01')] });
    assert.deepEqual(buildHeaderTimeCondition('TOMORROW', new Date('2026-12-31T20:00:00Z'), 'Asia/Jakarta'), { operator: 'or', conditions: [overlaps('2027-01-02', '2027-01-02')] });
    assert.deepEqual(buildHeaderTimeCondition('TOMORROW', new Date('2028-02-28T10:00:00Z')), { operator: 'or', conditions: [overlaps('2028-02-29', '2028-02-29')] });
  });

  it('WEEKEND is the moved Scout weekend rule in a one-child or', () => {
    assert.deepEqual(buildHeaderTimeCondition('WEEKEND', SATURDAY_UTC, 'UTC'), {
      operator: 'or',
      conditions: [{ operator: 'and', conditions: [overlaps('2027-01-02', '2027-01-03'), notEnded('2027-01-02T05:00:00', '2027-01-02')] }],
    });
    // A weekday: from Saturday to Sunday of the same week; the zone decides the weekday.
    assert.deepEqual(buildThisWeekendCondition(new Date('2027-01-04T05:00:00Z'), 'UTC'), {
      operator: 'and',
      conditions: [overlaps('2027-01-09', '2027-01-10'), notEnded('2027-01-04T05:00:00', '2027-01-04')],
    });
    // Sunday in the viewer zone (Saturday in UTC): from equals to.
    assert.deepEqual((buildHeaderTimeCondition('WEEKEND', JAKARTA_SUNDAY, 'Asia/Jakarta') as { conditions: QueryCondition[] }).conditions[0], {
      operator: 'and',
      conditions: [overlaps('2027-01-03', '2027-01-03'), notEnded('2027-01-03T01:00:00', '2027-01-03')],
    });
    // No zone: the UTC day and the UTC instant.
    assert.deepEqual(buildThisWeekendCondition(SATURDAY_UTC), {
      operator: 'and',
      conditions: [overlaps('2027-01-02', '2027-01-03'), notEnded('2027-01-02T05:00:00.000Z', '2027-01-02')],
    });
  });

  it('a later date is that one day', () => {
    assert.deepEqual(buildHeaderTimeCondition('2027-03-05', SATURDAY_UTC, 'UTC'), { operator: 'or', conditions: [overlaps('2027-03-05', '2027-03-05')] });
  });

  it('a date equal to the viewer\'s today is the Today condition', () => {
    assert.deepEqual(buildHeaderTimeCondition('2027-01-03', JAKARTA_SUNDAY, 'Asia/Jakarta'), buildHeaderTimeCondition('TODAY', JAKARTA_SUNDAY, 'Asia/Jakarta'));
    assert.deepEqual(buildHeaderTimeCondition('2027-01-02', SATURDAY_UTC, 'UTC'), buildHeaderTimeCondition('TODAY', SATURDAY_UTC, 'UTC'));
  });

  it('no header value pins an exact date (the default order stays)', () => {
    const values: HeaderTimeValue[] = ['TODAY', 'TOMORROW', 'WEEKEND', '2027-01-02', '2027-03-05'];
    for (const value of values) {
      for (const [now, tz] of [[SATURDAY_UTC, 'UTC'], [JAKARTA_SUNDAY, 'Asia/Jakarta']] as const) {
        const condition = buildHeaderTimeCondition(value, now, tz);
        assert.equal(isGroupCondition(condition) && condition.operator, 'or', value);
        assert.equal((condition as { conditions: unknown[] }).conditions.length, 1, value);
        assert.deepEqual(collectExactDates(condition), [], value);
        // The walker is not blind: the same window under an `and` would be found.
        assert.equal(collectExactDates({ operator: 'and', conditions: [condition] }).length, 0, value);
      }
    }
    assert.deepEqual(collectExactDates({ operator: 'and', conditions: [overlaps('2027-01-02', '2027-01-02') as QueryCondition] }), ['2027-01-02']);
    assert.deepEqual(collectExactDates({ field: 'types', operator: 'in', value: [] }), []);
  });
});
