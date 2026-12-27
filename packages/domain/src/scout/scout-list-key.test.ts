import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventCategory, EventType } from '@festgrid/shared-types';
import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import { SCOUT_MOVE_MIN_METERS, SCOUT_MOVE_RADIUS_SHARE } from './config.js';
import { buildScoutListKey, hasDeviceMoved } from './scout-list-key.js';
import type { ScoutPlaces } from './build-scout-condition.js';

const empty: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };
const filter = (over: Partial<ScoutFilterParts>): ScoutFilterParts => ({ ...empty, ...over });
const HOME: Coordinates = { latitude: -6.2, longitude: 106.8 };
const places = (over: Partial<ScoutPlaces> = {}): ScoutPlaces => ({
  devicePosition: { latitude: -6.3, longitude: 106.9 },
  savedLocations: new Map([['loc-home', HOME]]),
  ...over,
});
const key = (filters: ScoutFilterParts[], p = places(), timezone = 'Asia/Jakarta') => buildScoutListKey({ filters, places: p, timezone });

const a = filter({ types: [EventType.WORKSHOP, EventType.PERFORMANCE], categories: [EventCategory.MUSIC, EventCategory.ARTS_AND_CULTURE], keyword: 'batik', time: 'TODAY' });
const b = filter({ keyword: '#jazz', location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 5000 } });

describe('buildScoutListKey (AC 7)', () => {
  it('is the same for reordered filters and reordered types and categories', () => {
    const reordered = filter({ types: [EventType.PERFORMANCE, EventType.WORKSHOP], categories: [EventCategory.ARTS_AND_CULTURE, EventCategory.MUSIC], keyword: 'batik', time: 'TODAY' });
    assert.equal(key([a, b]), key([b, reordered]));
  });

  it('differs for a moved saved location, a changed radius, time, keyword or zone', () => {
    const base = key([b]);
    assert.notEqual(base, key([b], places({ savedLocations: new Map([['loc-home', { latitude: -6.2001, longitude: 106.8 }]]) })));
    assert.notEqual(base, key([filter({ ...b, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 6000 } })]));
    assert.notEqual(base, key([filter({ ...b, time: 'THIS_MONTH' })]));
    assert.notEqual(base, key([filter({ ...b, keyword: '#blues' })]));
    assert.notEqual(base, key([b], places(), 'Asia/Makassar'));
  });

  it('is the same for a saved location renamed to another id at the same point, and holds no id', () => {
    const other = places({ savedLocations: new Map([['loc-other', HOME]]) });
    const renamed = filter({ ...b, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-other', radiusMeters: 5000 } });
    assert.equal(key([b]), key([renamed], other));
    assert.ok(!key([b]).includes('loc-home'));
    assert.ok(key([b]).includes('-6.2') && key([b]).includes('106.8'));
  });

  it('holds the coordinates of a picked place', () => {
    const picked = filter({ location: { kind: 'PICKED_PLACE', label: 'x', coordinates: { latitude: -7.25, longitude: 112.75 }, radiusMeters: 2000 } });
    assert.ok(key([picked]).includes('-7.25') && key([picked]).includes('112.75'));
  });

  it('never holds the device position, and a moved device gives the same key', () => {
    const device = filter({ types: [EventType.WORKSHOP], location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
    const one = key([device], places({ devicePosition: { latitude: -6.123456, longitude: 106.654321 } }));
    const two = key([device], places({ devicePosition: { latitude: -7.987654, longitude: 107.123987 } }));
    assert.equal(one, two);
    for (const text of ['-6.123456', '106.654321', '-7.987654', '107.123987']) assert.ok(!one.includes(text));
    assert.notEqual(one, key([filter({ ...device, location: { kind: 'CURRENT_POSITION', radiusMeters: 6000 } })]));
  });

  it('leaves a filter with a problem out, so it changes the key', () => {
    const broken = filter({ types: [EventType.WORKSHOP], keyword: '#' });
    const gone = filter({ types: [EventType.WORKSHOP], location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-deleted', radiusMeters: 5000 } });
    assert.equal(key([a, broken, gone]), key([a]));
    assert.notEqual(key([a, b]), key([a]));
    const noDevice = filter({ types: [EventType.WORKSHOP], location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
    assert.equal(key([a, noDevice], places({ devicePosition: null })), key([a]));
    assert.notEqual(key([a, noDevice]), key([a]));
  });

  it('is a stable text for no usable filter, and separates the zone', () => {
    assert.equal(key([]), '[[],"Asia/Jakarta"]');
    assert.notEqual(key([]), key([], places(), 'UTC'));
  });
});

describe('hasDeviceMoved (AC 7)', () => {
  const device = (radiusMeters: number) => filter({ location: { kind: 'CURRENT_POSITION', radiusMeters } });
  const from: Coordinates = { latitude: -6.2, longitude: 106.8 };
  const northBy = (degrees: number): Coordinates => ({ latitude: from.latitude + degrees, longitude: from.longitude });
  const metres = (to: Coordinates) => computeDistanceKm(from, to) * 1000;

  it('is false without a device filter, whatever the distance', () => {
    assert.equal(hasDeviceMoved({ from, to: northBy(1), filters: [] }), false);
    assert.equal(hasDeviceMoved({ from, to: northBy(1), filters: [a, b] }), false);
  });

  it('uses the minimum distance for a small radius (equal is not moved, just over is)', () => {
    assert.equal(SCOUT_MOVE_MIN_METERS, 500);
    const near = northBy(0.0045);
    const d = metres(near);
    assert.ok(d > 499 && d < 502, String(d));
    // Radius 1,000 m: 10% is 100 m, so 500 m is the threshold.
    assert.equal(hasDeviceMoved({ from, to: northBy(0.0044), filters: [device(1000)] }), false);
    assert.equal(hasDeviceMoved({ from, to: northBy(0.0046), filters: [device(1000)] }), true);
  });

  it('keeps the 500 m floor tight on the small-radius side (just under is not moved, just over is)', () => {
    // The distance is a spherical-law-of-cosines value, quantised to about 0.00001 m near 500 m, so no
    // point lies at exactly 500 m (searched; the grid steps over it). These two neighbours straddle the
    // floor as tightly as the formula allows: one 0.000002 m under it, one 0.000007 m over it.
    const under = northBy(0.004496608054135986);
    const over = northBy(0.004496608054135987);
    assert.ok(metres(under) < SCOUT_MOVE_MIN_METERS && SCOUT_MOVE_MIN_METERS - metres(under) < 0.00001, String(metres(under)));
    assert.ok(metres(over) > SCOUT_MOVE_MIN_METERS && metres(over) - SCOUT_MOVE_MIN_METERS < 0.00001, String(metres(over)));
    // Radius 1,000 m (10% is 100 m) and radius 5,000 m (10% is exactly the floor) both use the 500 m floor.
    for (const radius of [1000, 5000]) {
      assert.equal(SCOUT_MOVE_RADIUS_SHARE * radius <= SCOUT_MOVE_MIN_METERS, true);
      assert.equal(hasDeviceMoved({ from, to: under, filters: [device(radius)] }), false, `under, radius ${radius}`);
      assert.equal(hasDeviceMoved({ from, to: over, filters: [device(radius)] }), true, `over, radius ${radius}`);
    }
  });

  it('is not moved at exactly the threshold and moved just over it, with a large radius', () => {
    const to = northBy(0.0135);
    const d = metres(to); // about 1,501 m
    const radius = d / SCOUT_MOVE_RADIUS_SHARE; // the radius whose 10% is exactly d
    assert.equal(SCOUT_MOVE_RADIUS_SHARE * radius, d);
    assert.equal(hasDeviceMoved({ from, to, filters: [device(radius)] }), false); // equal
    assert.equal(hasDeviceMoved({ from, to, filters: [device(radius * 0.999)] }), true); // just over
    assert.equal(hasDeviceMoved({ from, to, filters: [device(radius * 1.001)] }), false);
  });

  it('lets the smallest radius among several device filters count', () => {
    const to = northBy(0.0135); // about 1,501 m
    assert.equal(hasDeviceMoved({ from, to, filters: [device(50_000), device(5000)] }), true); // 10% of 5,000 = 500
    assert.equal(hasDeviceMoved({ from, to, filters: [device(50_000)] }), false); // 10% of 50,000 = 5,000
    assert.equal(hasDeviceMoved({ from, to, filters: [device(50_000), b, device(40_000)] }), false);
  });

  it('is false for the same point', () => {
    assert.equal(hasDeviceMoved({ from, to: from, filters: [device(1000)] }), false);
  });
});
