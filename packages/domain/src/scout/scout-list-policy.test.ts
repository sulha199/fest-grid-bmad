import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SCOUT_CHECK_MIN_INTERVAL_MS, SCOUT_POSITION_MAX_AGE_MS } from './config.js';
import {
  canCheckScoutList,
  evaluateScoutEntry,
  isScoutPositionWaitOver,
  isUsableCoordinates,
  shouldRefreshDevicePosition,
} from './scout-list-policy.js';

describe('isUsableCoordinates (AC 9)', () => {
  it('accepts finite values inside the ranges, edges included', () => {
    assert.equal(isUsableCoordinates({ latitude: -6.2, longitude: 106.8 }), true);
    assert.equal(isUsableCoordinates({ latitude: 90, longitude: 180 }), true);
    assert.equal(isUsableCoordinates({ latitude: -90, longitude: -180 }), true);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: 0 }), true);
  });

  it('rejects out-of-range values just past the edge', () => {
    assert.equal(isUsableCoordinates({ latitude: 90.0001, longitude: 0 }), false);
    assert.equal(isUsableCoordinates({ latitude: -90.0001, longitude: 0 }), false);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: 180.0001 }), false);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: -180.0001 }), false);
  });

  it('rejects NaN, Infinity, strings, missing fields, null, undefined and non-objects', () => {
    assert.equal(isUsableCoordinates({ latitude: Number.NaN, longitude: 0 }), false);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: Number.NaN }), false);
    assert.equal(isUsableCoordinates({ latitude: Number.POSITIVE_INFINITY, longitude: 0 }), false);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: Number.NEGATIVE_INFINITY }), false);
    assert.equal(isUsableCoordinates({ latitude: '1', longitude: 0 }), false);
    assert.equal(isUsableCoordinates({ latitude: 0, longitude: '1' }), false);
    assert.equal(isUsableCoordinates({ latitude: 0 }), false);
    assert.equal(isUsableCoordinates({ longitude: 0 }), false);
    assert.equal(isUsableCoordinates(null), false);
    assert.equal(isUsableCoordinates(undefined), false);
    assert.equal(isUsableCoordinates('x'), false);
    assert.equal(isUsableCoordinates(5), false);
  });
});

describe('evaluateScoutEntry (AC 8, 20)', () => {
  const entry = { userId: 'user-a', filtersHash: 'hash-a', day: '2026-12-25' };
  const same = { userId: 'user-a', filtersHash: 'hash-a', day: '2026-12-25' };

  it('is VALID when account, filters and day are equal', () => {
    assert.equal(evaluateScoutEntry({ entry, ...same }), 'VALID');
  });

  it('names the one difference', () => {
    assert.equal(evaluateScoutEntry({ entry, ...same, userId: 'user-b' }), 'OTHER_ACCOUNT');
    assert.equal(evaluateScoutEntry({ entry, ...same, filtersHash: 'hash-b' }), 'OTHER_FILTERS');
    assert.equal(evaluateScoutEntry({ entry, ...same, day: '2026-12-26' }), 'OTHER_DAY');
  });

  it('gives account before filters before day when several differ', () => {
    assert.equal(evaluateScoutEntry({ entry, userId: 'user-b', filtersHash: 'hash-b', day: '2026-12-26' }), 'OTHER_ACCOUNT');
    assert.equal(evaluateScoutEntry({ entry, ...same, filtersHash: 'hash-b', day: '2026-12-26' }), 'OTHER_FILTERS');
  });
});

describe('canCheckScoutList (AC 10)', () => {
  it('allows the first check', () => {
    assert.equal(canCheckScoutList({ lastCheckedAt: null, now: 0 }), true);
  });

  it('blocks just under a minute and allows exactly a minute', () => {
    assert.equal(SCOUT_CHECK_MIN_INTERVAL_MS, 60_000);
    assert.equal(canCheckScoutList({ lastCheckedAt: 1_000, now: 1_000 + 59_999 }), false);
    assert.equal(canCheckScoutList({ lastCheckedAt: 1_000, now: 1_000 + 60_000 }), true);
    assert.equal(canCheckScoutList({ lastCheckedAt: 1_000, now: 1_000 + 60_001 }), true);
  });

  it('blocks when the clock went backwards', () => {
    assert.equal(canCheckScoutList({ lastCheckedAt: 100_000, now: 50_000 }), false);
  });
});

describe('shouldRefreshDevicePosition (AC 16)', () => {
  const base = { capturedAt: 1_000, now: 1_000 + SCOUT_POSITION_MAX_AGE_MS + 1, permission: 'granted' as const };

  it('is true only for an old position with the permission granted', () => {
    assert.equal(shouldRefreshDevicePosition(base), true);
  });

  it('is false at exactly ten minutes and just under', () => {
    assert.equal(shouldRefreshDevicePosition({ ...base, now: 1_000 + SCOUT_POSITION_MAX_AGE_MS }), false);
    assert.equal(shouldRefreshDevicePosition({ ...base, now: 1_000 + SCOUT_POSITION_MAX_AGE_MS - 1 }), false);
  });

  it('is false for every permission but granted, so it never prompts', () => {
    for (const permission of ['denied', 'prompt', 'unsupported'] as const) {
      assert.equal(shouldRefreshDevicePosition({ ...base, permission }), false, permission);
    }
  });

  it('is false with no captured time', () => {
    assert.equal(shouldRefreshDevicePosition({ ...base, capturedAt: null }), false);
  });
});

describe('isScoutPositionWaitOver (AC 16)', () => {
  it('is over at exactly the limit and not before', () => {
    assert.equal(isScoutPositionWaitOver({ waitStartedAt: 100, now: 100 + 4_999, waitMs: 5_000 }), false);
    assert.equal(isScoutPositionWaitOver({ waitStartedAt: 100, now: 100 + 5_000, waitMs: 5_000 }), true);
    assert.equal(isScoutPositionWaitOver({ waitStartedAt: 100, now: 100 + 9_000, waitMs: 5_000 }), true);
  });
});
