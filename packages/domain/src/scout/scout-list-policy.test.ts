import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SCOUT_CHECK_MIN_INTERVAL_MS, SCOUT_POSITION_MAX_AGE_MS } from './config.js';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import {
  canCheckScoutList,
  deriveScoutListInputs,
  evaluateScoutEntry,
  isHeldScoutListCurrent,
  isScoutPositionWaitOver,
  isUsableCoordinates,
  pickScoutAnchor,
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

  it('allows a check when the clock went backwards, from one millisecond back on', () => {
    assert.equal(canCheckScoutList({ lastCheckedAt: 100_000, now: 100_000 }), false); // the same instant is age 0
    assert.equal(canCheckScoutList({ lastCheckedAt: 100_000, now: 100_000 - 1 }), true);
    assert.equal(canCheckScoutList({ lastCheckedAt: 100_000, now: 50_000 }), true);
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

const filterOf = (id: string, over: Partial<ScoutFilterParts> = {}): ScoutFilterParts & { id: string } => ({
  id,
  types: [],
  categories: [],
  keyword: 'fictional',
  time: null,
  location: null,
  ...over,
});
const NEAR = filterOf('near', { location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
const SAVED = filterOf('saved', { location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 5000 } });
const HERE = { latitude: -6.2, longitude: 106.8 };

describe('deriveScoutListInputs (AC 9, 16)', () => {
  const base = { filters: [NEAR], savedLocations: new Map(), coordinate: HERE, permission: 'granted' as const, waitOver: false };

  it('a filter with a usable device position takes part and has no problem', () => {
    const result = deriveScoutListInputs(base);
    assert.deepEqual(result.usable, [NEAR]);
    assert.equal(result.problems.size, 0);
    assert.equal(result.needsDevice, false);
    assert.deepEqual(result.places.devicePosition, HERE);
  });

  it('awaits a missing position without a problem until the wait is over, then reports it', () => {
    const waiting = deriveScoutListInputs({ ...base, coordinate: null });
    assert.equal(waiting.needsDevice, true);
    assert.equal(waiting.problems.size, 0);
    assert.deepEqual(waiting.usable, []);
    const over = deriveScoutListInputs({ ...base, coordinate: null, waitOver: true });
    assert.equal(over.problems.get('near'), 'DEVICE_POSITION_MISSING');
    assert.equal(over.needsDevice, true);
  });

  it('a denied or unsupported permission is a problem at once, with no wait', () => {
    for (const permission of ['denied', 'unsupported'] as const) {
      const result = deriveScoutListInputs({ ...base, coordinate: null, permission });
      assert.equal(result.problems.get('near'), 'DEVICE_POSITION_MISSING', permission);
      assert.equal(result.needsDevice, false, permission);
    }
  });

  it('a NaN or out-of-range position counts as missing', () => {
    for (const coordinate of [{ latitude: Number.NaN, longitude: 1 }, { latitude: 91, longitude: 0 }, 'x', undefined]) {
      const result = deriveScoutListInputs({ ...base, coordinate, permission: 'denied' });
      assert.equal(result.places.devicePosition, null);
      assert.equal(result.problems.get('near'), 'DEVICE_POSITION_MISSING');
    }
  });

  it('a saved location that is missing or out of range is SAVED_LOCATION_MISSING and never waited for', () => {
    const missing = deriveScoutListInputs({ ...base, filters: [SAVED] });
    assert.equal(missing.problems.get('saved'), 'SAVED_LOCATION_MISSING');
    assert.equal(missing.needsDevice, false);
    const bad = deriveScoutListInputs({ ...base, filters: [SAVED], savedLocations: new Map([['loc-1', { latitude: 91, longitude: 0 }]]) });
    assert.equal(bad.problems.get('saved'), 'SAVED_LOCATION_MISSING');
    assert.equal(bad.places.savedLocations.size, 0);
    const good = deriveScoutListInputs({ ...base, filters: [SAVED], savedLocations: new Map([['loc-1', HERE]]) });
    assert.deepEqual(good.usable, [SAVED]);
  });

  it('a filter that also lacks something else is not awaited: the position would not make it usable', () => {
    const broken = filterOf('broken', { keyword: '___', location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
    const result = deriveScoutListInputs({ ...base, filters: [broken], coordinate: null });
    assert.equal(result.needsDevice, false);
    assert.equal(result.problems.get('broken'), 'DEVICE_POSITION_MISSING'); // reported now, not awaited
  });

  it('keeps the usable filters in the order handed in', () => {
    const other = filterOf('other', { keyword: 'otherword' });
    assert.deepEqual(deriveScoutListInputs({ ...base, filters: [other, NEAR] }).usable.map((f) => f.id), ['other', 'near']);
  });
});

describe('pickScoutAnchor (AC 13)', () => {
  it('is the top card when the new list has it', () => {
    assert.equal(pickScoutAnchor('b', ['a', 'b', 'c'], ['x', 'b']), 'b');
  });

  it('is the first later card of the old list that the new list has, when the top card is gone', () => {
    assert.equal(pickScoutAnchor('b', ['a', 'b', 'c', 'd'], ['x', 'd', 'a']), 'd');
  });

  it('is none with no top card, with a top card the old list never held, or when nothing later survives', () => {
    assert.equal(pickScoutAnchor(null, ['a'], ['a']), null);
    assert.equal(pickScoutAnchor('zz', ['a'], ['a']), null);
    assert.equal(pickScoutAnchor('b', ['a', 'b', 'c'], ['a', 'x']), null);
    assert.equal(pickScoutAnchor('c', ['a', 'b', 'c'], []), null);
  });
});

describe('isHeldScoutListCurrent (AC 10)', () => {
  const held = { userId: 'u1', filtersHash: 'h1', day: '2026-12-25', devicePosition: null };
  const args = { held, userId: 'u1', filtersHash: 'h1', day: '2026-12-25', devicePosition: null, usableFilters: [NEAR] };

  it('is true for the same account, filters and day, with no device position held', () => {
    assert.equal(isHeldScoutListCurrent(args), true);
  });

  it('is false for nothing held, another account, other filters or another day', () => {
    assert.equal(isHeldScoutListCurrent({ ...args, held: { ...held, userId: null } }), false);
    assert.equal(isHeldScoutListCurrent({ ...args, userId: 'u2' }), false);
    assert.equal(isHeldScoutListCurrent({ ...args, filtersHash: 'h2' }), false);
    assert.equal(isHeldScoutListCurrent({ ...args, day: '2026-12-26' }), false);
    assert.equal(isHeldScoutListCurrent({ ...args, held: { ...held, filtersHash: null, day: null } }), false);
  });

  it('with a held device position: a short move is current, a far move or no position now is not', () => {
    const built = { ...held, devicePosition: HERE };
    assert.equal(isHeldScoutListCurrent({ ...args, held: built, devicePosition: { latitude: -6.2001, longitude: 106.8 } }), true);
    assert.equal(isHeldScoutListCurrent({ ...args, held: built, devicePosition: { latitude: -6.9, longitude: 107.6 } }), false);
    assert.equal(isHeldScoutListCurrent({ ...args, held: built, devicePosition: null }), false);
  });
});
