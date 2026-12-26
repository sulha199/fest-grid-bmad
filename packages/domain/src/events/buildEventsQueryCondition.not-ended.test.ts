import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNotEndedCondition,
  buildTemporalCondition,
  resolveTodayISO,
  resolveZonedNowISO,
} from './buildEventsQueryCondition.js';
import type { GroupCondition } from '../query/queryDsl.js';

// Story 16.4 (AC 8, G3-5): the `notEnded` leaf was written twice inside `buildTemporalCondition`; it
// is now one exported builder. The existing temporal tests prove the output did not change; these
// cases prove the builder equals the leaf that `TODAY` and `NEXT_7_DAYS` carry.
describe('buildNotEndedCondition (Story 16.4, AC 8)', () => {
  const now = new Date('2026-12-26T17:30:00Z');

  for (const timezone of ['Asia/Jakarta', 'Pacific/Honolulu', null, undefined] as const) {
    it(`equals the notEnded child of TODAY and NEXT_7_DAYS (zone: ${String(timezone)})`, () => {
      const leaf = buildNotEndedCondition(now, timezone);
      for (const window of ['TODAY', 'NEXT_7_DAYS']) {
        const group = buildTemporalCondition(window, now, timezone) as GroupCondition;
        assert.deepEqual(group.conditions[1], leaf);
      }
    });
  }

  it('carries the viewer\'s wall clock and day, not the UTC ones', () => {
    assert.deepEqual(buildNotEndedCondition(now, 'Asia/Jakarta'), {
      field: 'scheduleEndedBoundary',
      operator: 'notEnded',
      value: { now: '2026-12-27T00:30:00', today: '2026-12-27' },
    });
    assert.equal(resolveZonedNowISO(now, 'Asia/Jakarta'), '2026-12-27T00:30:00');
    assert.equal(resolveTodayISO(now, 'Asia/Jakarta'), '2026-12-27');
  });

  it('degrades to the UTC instant and day without a zone', () => {
    assert.deepEqual(buildNotEndedCondition(now), {
      field: 'scheduleEndedBoundary',
      operator: 'notEnded',
      value: { now: now.toISOString(), today: '2026-12-26' },
    });
  });
});
