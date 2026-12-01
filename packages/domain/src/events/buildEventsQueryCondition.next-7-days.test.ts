import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEventsQueryCondition,
  buildTemporalCondition,
  resolveZonedNowISO,
  TemporalFilter,
  AI_TEMPORAL_FILTER_VALUES,
} from './buildEventsQueryCondition.js';
import { buildFeedQueryCondition } from './buildFeedQueryCondition.js';
import { buildAccountEventsQueryCondition } from './buildAccountEventsQueryCondition.js';
import { compileFilterNodeToQueryCondition } from '../ai-event-filters/compile-filter-node.js';
import { ENDED_CASE_FIXTURES } from './__fixtures__/ended-cases.js';

const nextSevenDays = (from: string, to: string, now: string) => ({
  operator: 'and',
  conditions: [
    { field: 'scheduleDateRange', operator: 'overlaps', value: { from, to } },
    { field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now, today: from } },
  ],
});

describe('NEXT_7_DAYS (Story 11.22, AC 10)', () => {
  it('is in the enum and is not in the AI vocabulary', () => {
    assert.equal(TemporalFilter.NEXT_7_DAYS, 'NEXT_7_DAYS');
    assert.deepEqual([...AI_TEMPORAL_FILTER_VALUES], [TemporalFilter.TODAY, TemporalFilter.UPCOMING]);
  });

  it('is today .. today + 6 (seven calendar days) plus the TODAY notEnded, without a zone (UTC)', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    assert.deepEqual(buildTemporalCondition('NEXT_7_DAYS', now), nextSevenDays('2026-06-15', '2026-06-21', now.toISOString()));
  });

  it('counts the window from the viewer\'s day and uses the viewer\'s wall clock for notEnded', () => {
    const now = new Date('2026-06-14T23:30:00Z'); // 06:30 on 2026-06-15 in Jakarta
    assert.deepEqual(
      buildTemporalCondition('NEXT_7_DAYS', now, 'Asia/Jakarta'),
      nextSevenDays('2026-06-15', '2026-06-21', '2026-06-15T06:30:00')
    );
  });

  it('computes today + 6 across a month and a year end', () => {
    const decemberNow = new Date('2026-12-28T05:00:00Z');
    assert.deepEqual(buildTemporalCondition('NEXT_7_DAYS', decemberNow, 'UTC'), nextSevenDays('2026-12-28', '2027-01-03', '2026-12-28T05:00:00'));
    const monthEnd = new Date('2026-01-28T05:00:00Z');
    assert.deepEqual(buildTemporalCondition('NEXT_7_DAYS', monthEnd, 'UTC'), nextSevenDays('2026-01-28', '2026-02-03', '2026-01-28T05:00:00'));
  });

  it('is built by both branches: the top-level param and filter.temporalFilter', () => {
    const now = new Date('2026-06-14T23:30:00Z');
    const expected = nextSevenDays('2026-06-15', '2026-06-21', '2026-06-15T06:30:00');
    assert.deepEqual(
      buildEventsQueryCondition({ temporalFilter: 'NEXT_7_DAYS', currentDate: now, timezone: 'Asia/Jakarta' }),
      { operator: 'and', conditions: [expected] }
    );
    assert.deepEqual(
      buildEventsQueryCondition({ filter: { temporalFilter: 'NEXT_7_DAYS' }, currentDate: now, timezone: 'Asia/Jakarta' }),
      { operator: 'and', conditions: [expected] }
    );
  });

  it('is ANDed onto an expression together with the search', () => {
    const now = new Date('2026-06-14T23:30:00Z');
    const expression = { field: 'type', value: ['FESTIVAL'] } as never;
    const res = buildEventsQueryCondition({ expression, search: 'jazz', temporalFilter: 'NEXT_7_DAYS', currentDate: now, timezone: 'Asia/Jakarta' });
    const compiled = compileFilterNodeToQueryCondition(expression, { currentDate: now, timezone: 'Asia/Jakarta' });
    assert.ok(JSON.stringify(res).includes('"to":"2026-06-21"'));
    assert.ok(JSON.stringify(res).includes(JSON.stringify(compiled)));
    assert.ok(JSON.stringify(res).includes('jazz'));
  });

  it('feed and account builders forward timezone and currentDate on every branch', () => {
    const now = new Date('2026-06-14T23:30:00Z');
    const expected = nextSevenDays('2026-06-15', '2026-06-21', '2026-06-15T06:30:00');
    const has = (c: unknown) => JSON.stringify(c).includes(JSON.stringify(expected));
    const expression = { field: 'type', value: ['FESTIVAL'] } as never;
    for (const extra of [{}, { filter: { types: ['FESTIVAL'] } }, { expression }]) {
      assert.ok(has(buildFeedQueryCondition({ temporalFilter: 'NEXT_7_DAYS', timezone: 'Asia/Jakarta', currentDate: now, ...extra })));
    }
    for (const extra of [{}, { expression }]) {
      assert.ok(has(buildAccountEventsQueryCondition({ search: '', types: [], categories: [], profileId: 'p', temporalFilter: 'NEXT_7_DAYS', timezone: 'Asia/Jakarta', currentDate: now, ...extra })));
    }
  });
});

describe('resolveZonedNowISO (Story 11.22, AC 16)', () => {
  it('formats the wall clock in the zone with no offset', () => {
    assert.equal(resolveZonedNowISO(new Date('2026-06-14T23:30:05Z'), 'Asia/Jakarta'), '2026-06-15T06:30:05');
  });
  it('writes midnight as 00, never 24', () => {
    assert.equal(resolveZonedNowISO(new Date('2026-06-14T17:00:00Z'), 'Asia/Jakarta'), '2026-06-15T00:00:00');
  });
  it('handles a +14 and a -11 zone', () => {
    assert.equal(resolveZonedNowISO(new Date('2026-06-15T12:00:00Z'), 'Pacific/Kiritimati'), '2026-06-16T02:00:00');
    assert.equal(resolveZonedNowISO(new Date('2026-06-15T12:00:00Z'), 'Pacific/Pago_Pago'), '2026-06-15T01:00:00');
  });
  it('degrades to the UTC ISO string for a missing or invalid zone', () => {
    const at = new Date('2026-06-15T12:00:00.123Z');
    assert.equal(resolveZonedNowISO(at), at.toISOString());
    assert.equal(resolveZonedNowISO(at, null), at.toISOString());
    assert.equal(resolveZonedNowISO(at, 'Not/AZone'), at.toISOString());
  });
  it('degrades to the UTC ISO string when Intl throws', (t) => {
    const at = new Date('2026-06-15T12:00:00Z');
    const RealDateTimeFormat = Intl.DateTimeFormat;
    let calls = 0;
    // The first call is `isValidIanaTimezone`'s own validity probe (let it pass); the second throws.
    t.mock.method(Intl, 'DateTimeFormat', function (...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
      calls += 1;
      if (calls > 1) throw new Error('boom');
      return new RealDateTimeFormat(...args);
    });
    assert.equal(resolveZonedNowISO(at, 'Asia/Jakarta'), at.toISOString());
    assert.equal(calls, 2);
  });
});

describe('shared ended-cases fixture, viewer-zone cases (AC 17)', () => {
  const zoned = ENDED_CASE_FIXTURES.filter((c) => c.timezone);
  it('has the Jakarta and Los Angeles cases', () => {
    assert.ok(zoned.length >= 4);
    assert.ok(zoned.some((c) => c.timezone === 'Asia/Jakarta' && !c.expectedEnded));
    assert.ok(zoned.some((c) => c.timezone === 'Asia/Jakarta' && c.expectedEnded));
    assert.ok(zoned.some((c) => c.timezone === 'America/Los_Angeles'));
  });
  it('every zoned case builds a notEnded condition whose today is the viewer\'s day', () => {
    for (const c of zoned) {
      const res = buildTemporalCondition('TODAY', new Date(c.now), c.timezone) as { conditions: { value: { now: string; today: string } }[] };
      const { now, today } = res.conditions[1].value;
      assert.equal(now.slice(0, 10), today, c.description);
    }
  });
});
