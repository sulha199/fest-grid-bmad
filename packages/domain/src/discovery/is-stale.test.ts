import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStale } from './is-stale.js';
import { DEFAULT_DISCOVERY_CONFIG, DISCOVERY_ALGO_VERSION } from './config.js';
import { NOW, TODAY } from './__tests__/fixtures.js';
import type { DiscoveryRowMeta } from './types.js';

const FRESH: DiscoveryRowMeta = {
  generatedAt: '2026-12-24T03:00:00.000Z', // 2 hours before NOW
  forDay: TODAY,
  builtBy: 'ON_DEMAND',
  algoVersion: DISCOVERY_ALGO_VERSION,
};
const base = { row: FRESH, now: NOW, timeZone: 'UTC', latestActiveEventCreatedAt: null, inputsChangedAt: null };

test('isStale: nothing true gives false, with null inputs', () => {
  assert.equal(isStale(base), false);
});

test('isStale: older than 6 hours is stale, exactly 6 hours is not', () => {
  const sixHours = { ...FRESH, generatedAt: '2026-12-23T23:00:00.000Z' };
  const justOver = { ...FRESH, generatedAt: '2026-12-23T22:59:59.000Z' };
  assert.equal(isStale({ ...base, row: sixHours }), false);
  assert.equal(isStale({ ...base, row: justOver }), true);
});

test('isStale: forDay differs from the viewer\'s day (the day, not the zone name)', () => {
  assert.equal(isStale({ ...base, row: { ...FRESH, forDay: '2026-12-23' } }), true);
  // 05:00 UTC is 12:00 in Jakarta (same day) but 21:00 the day before in Los Angeles.
  assert.equal(isStale({ ...base, timeZone: 'Asia/Jakarta' }), false);
  assert.equal(isStale({ ...base, timeZone: 'America/Los_Angeles' }), true);
});

test('isStale: an invalid zone falls back to UTC and does not throw', () => {
  assert.equal(isStale({ ...base, timeZone: 'Not/AZone' }), false);
});

test('isStale: an active event created after generatedAt', () => {
  assert.equal(isStale({ ...base, latestActiveEventCreatedAt: '2026-12-24T03:00:01.000Z' }), true);
  assert.equal(isStale({ ...base, latestActiveEventCreatedAt: '2026-12-24T03:00:00.000Z' }), false);
  assert.equal(isStale({ ...base, latestActiveEventCreatedAt: '2026-12-24T02:00:00.000Z' }), false);
});

test('isStale: inputs changed after generatedAt', () => {
  assert.equal(isStale({ ...base, inputsChangedAt: '2026-12-24T04:00:00.000Z' }), true);
  assert.equal(isStale({ ...base, inputsChangedAt: '2026-12-24T03:00:00.000Z' }), false);
});

test('isStale: a different algorithm version, default and passed in', () => {
  assert.equal(isStale({ ...base, row: { ...FRESH, algoVersion: DISCOVERY_ALGO_VERSION + 1 } }), true);
  assert.equal(isStale({ ...base, row: { ...FRESH, algoVersion: 7 }, currentAlgoVersion: 7 }), false);
  assert.equal(isStale({ ...base, currentAlgoVersion: 7 }), true);
});

test('isStale: a row built by the daily run is stale, the other builders are not', () => {
  assert.equal(isStale({ ...base, row: { ...FRESH, builtBy: 'DAILY' } }), true);
  assert.equal(isStale({ ...base, row: { ...FRESH, builtBy: 'INLINE' } }), false);
});

test('isStale: the 6 hours come from the config when one is passed', () => {
  const config = { ...DEFAULT_DISCOVERY_CONFIG, staleAfterHours: 1 };
  assert.equal(isStale({ ...base, config }), true);
  assert.equal(isStale({ ...base, config: DEFAULT_DISCOVERY_CONFIG }), false);
});

test('isStale: an unreadable generatedAt or an invalid now is stale, never fresh', () => {
  assert.equal(isStale({ ...base, row: { ...FRESH, generatedAt: 'garbage' } }), true);
  assert.equal(isStale({ ...base, now: new Date(Number.NaN) }), true);
});
