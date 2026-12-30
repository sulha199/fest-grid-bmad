import test from 'node:test';
import assert from 'node:assert/strict';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import { collectScoutDistancePlaces, resolveScoutCardDistanceKm } from './scout-card-distance.js';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';

// Story 16.10 (owner, 2026-12-30). Fictional points only.

const CENTER = { latitude: 10, longitude: 20 };
const EVENT = { latitude: 10, longitude: 20.045 }; // about 4.9 km east of CENTER
const DEVICE = { latitude: 10.2, longitude: 20 };

function filter(location: ScoutFilterParts['location']): ScoutFilterParts {
  return { types: [], categories: [], keyword: null, time: null, location };
}

test('collect: picked, saved and device places with their radius in km; everywhere has none', () => {
  const saved = new Map([['loc-1', { latitude: 11, longitude: 21 }]]);
  const places = collectScoutDistancePlaces({
    filters: [
      filter(null),
      filter({ kind: 'PICKED_PLACE', label: 'Fictional square', coordinates: CENTER, radiusMeters: 5000 }),
      filter({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 2500 }),
      filter({ kind: 'CURRENT_POSITION', radiusMeters: 1000 }),
    ],
    savedLocations: saved,
    devicePosition: DEVICE,
  });
  assert.deepEqual(places, [
    { coordinates: CENTER, radiusKm: 5 },
    { coordinates: { latitude: 11, longitude: 21 }, radiusKm: 2.5 },
    { coordinates: DEVICE, radiusKm: 1 },
  ]);
});

test('collect: a place that is gone, unknown, missing or unusable is not a place', () => {
  const places = collectScoutDistancePlaces({
    filters: [
      filter({ kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 1000 }),
      filter({ kind: 'SAVED_LOCATION', locationPreferenceId: 'unknown', radiusMeters: 1000 }),
      filter({ kind: 'CURRENT_POSITION', radiusMeters: 1000 }),
      filter({ kind: 'PICKED_PLACE', label: 'Broken', coordinates: { latitude: Number.NaN, longitude: 1 }, radiusMeters: 1000 }),
      filter({ kind: 'PICKED_PLACE', label: 'Off the globe', coordinates: { latitude: 91, longitude: 1 }, radiusMeters: 1000 }),
    ],
    savedLocations: new Map(),
    devicePosition: null,
  });
  assert.deepEqual(places, []);
});

test('resolve: the nearest of several covering places wins', () => {
  const far = { coordinates: { latitude: 10, longitude: 20.08 }, radiusKm: 50 };
  const near = { coordinates: { latitude: 10, longitude: 20.04 }, radiusKm: 50 };
  const km = resolveScoutCardDistanceKm({ event: EVENT, places: [far, near], devicePosition: DEVICE });
  assert.equal(km, computeDistanceKm(near.coordinates, EVENT));
});

test('resolve: a nearer place whose radius does not contain the event is ignored, a farther one that does is used', () => {
  const tooSmall = { coordinates: { latitude: 10, longitude: 20.044 }, radiusKm: 0.01 };
  const wide = { coordinates: CENTER, radiusKm: 10 };
  assert.equal(resolveScoutCardDistanceKm({ event: EVENT, places: [tooSmall, wide], devicePosition: null }), computeDistanceKm(CENTER, EVENT));
});

test('resolve: distance equal to the radius is covered', () => {
  const radiusKm = computeDistanceKm(CENTER, EVENT);
  assert.equal(resolveScoutCardDistanceKm({ event: EVENT, places: [{ coordinates: CENTER, radiusKm }], devicePosition: DEVICE }), radiusKm);
  const justShort = resolveScoutCardDistanceKm({ event: EVENT, places: [{ coordinates: CENTER, radiusKm: radiusKm - 0.001 }], devicePosition: DEVICE });
  assert.equal(justShort, computeDistanceKm(DEVICE, EVENT));
});

test('resolve: no covering place falls back to the device position; without it, null', () => {
  const places = [{ coordinates: { latitude: 50, longitude: 50 }, radiusKm: 5 }];
  assert.equal(resolveScoutCardDistanceKm({ event: EVENT, places, devicePosition: DEVICE }), computeDistanceKm(DEVICE, EVENT));
  assert.equal(resolveScoutCardDistanceKm({ event: EVENT, places, devicePosition: null }), null);
  assert.equal(resolveScoutCardDistanceKm({ event: EVENT, places: [], devicePosition: { latitude: Number.NaN, longitude: 0 } }), null);
});

test('resolve: an event with no usable coordinates has no distance', () => {
  const places = [{ coordinates: CENTER, radiusKm: 100 }];
  assert.equal(resolveScoutCardDistanceKm({ event: null, places, devicePosition: DEVICE }), null);
  assert.equal(resolveScoutCardDistanceKm({ event: undefined, places, devicePosition: DEVICE }), null);
  assert.equal(resolveScoutCardDistanceKm({ event: { latitude: Number.NaN, longitude: 1 }, places, devicePosition: DEVICE }), null);
});
