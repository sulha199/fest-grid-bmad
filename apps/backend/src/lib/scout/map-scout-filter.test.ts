import test from 'node:test';
import * as assert from 'node:assert';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import { scoutFilterInputToParts, scoutFilterPartsToColumns, scoutFilterRowToGraphQL, type ScoutFilterDbRow } from './map-scout-filter.js';

const baseRow: ScoutFilterDbRow = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  position: 2,
  types: [],
  categories: [],
  keyword: null,
  timeWindow: null,
  locationKind: null,
  savedLocationId: null,
  placeLabel: null,
  latitude: null,
  longitude: null,
  radiusMeters: null,
  notificationRequested: false,
  deletedAt: null,
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-02T00:00:00.000Z'),
};

test('scoutFilterInputToParts: null lists become [], null parts are "not filled", lat/lng become latitude/longitude', () => {
  const empty = scoutFilterInputToParts({ types: null, categories: null, keyword: null, time: null, location: null });
  assert.deepStrictEqual(empty, { types: [], categories: [], keyword: null, time: null, location: null });
  const bare = scoutFilterInputToParts({});
  assert.deepStrictEqual(bare, empty);
  const picked = scoutFilterInputToParts({
    types: ['MARKET'],
    keyword: 'jazz',
    time: 'THIS_WEEKEND',
    location: { kind: 'PICKED_PLACE', radiusMeters: 5000, label: 'Somewhere', coordinates: { lat: -6.2, lng: 106.8 } },
  });
  assert.deepStrictEqual(picked.location, { kind: 'PICKED_PLACE', radiusMeters: 5000, label: 'Somewhere', coordinates: { latitude: -6.2, longitude: 106.8 } });
  assert.strictEqual(picked.time, 'THIS_WEEKEND');
});

test('scoutFilterInputToParts keeps only the fields the client filled (so the validator sees the sent shape)', () => {
  const cp = scoutFilterInputToParts({ location: { kind: 'CURRENT_POSITION', radiusMeters: 3000, locationPreferenceId: null, label: null, coordinates: null } });
  assert.deepStrictEqual(cp.location, { kind: 'CURRENT_POSITION', radiusMeters: 3000 });
  const wrong = scoutFilterInputToParts({ location: { kind: 'PICKED_PLACE', radiusMeters: 3000, locationPreferenceId: 'abc' } });
  assert.strictEqual((wrong.location as unknown as Record<string, unknown>).locationPreferenceId, 'abc');
});

test('scoutFilterPartsToColumns: every location column the kind does not use is NULL, for each kind and for none', () => {
  const none: ScoutFilterParts = { types: [], categories: [], keyword: 'a', time: null, location: null };
  assert.deepStrictEqual(scoutFilterPartsToColumns(none), {
    types: [], categories: [], keyword: 'a', timeWindow: null,
    locationKind: null, savedLocationId: null, placeLabel: null, latitude: null, longitude: null, radiusMeters: null,
  });
  const current = scoutFilterPartsToColumns({ ...none, location: { kind: 'CURRENT_POSITION', radiusMeters: 2000 } });
  assert.deepStrictEqual([current.locationKind, current.radiusMeters, current.savedLocationId, current.placeLabel, current.latitude, current.longitude], ['CURRENT_POSITION', 2000, null, null, null, null]);
  const saved = scoutFilterPartsToColumns({ ...none, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 4000 } });
  assert.deepStrictEqual([saved.locationKind, saved.radiusMeters, saved.savedLocationId, saved.placeLabel, saved.latitude, saved.longitude], ['SAVED_LOCATION', 4000, 'loc-1', null, null, null]);
  const picked = scoutFilterPartsToColumns({ ...none, time: 'TODAY', location: { kind: 'PICKED_PLACE', label: 'X', coordinates: { latitude: 1, longitude: 2 } as never, radiusMeters: 9000 } });
  assert.deepStrictEqual([picked.locationKind, picked.radiusMeters, picked.savedLocationId, picked.placeLabel, picked.latitude, picked.longitude, picked.timeWindow], ['PICKED_PLACE', 9000, null, 'X', 1, 2, 'TODAY']);
});

test('scoutFilterRowToGraphQL: no location, current position, picked place', () => {
  const none = scoutFilterRowToGraphQL({ row: baseRow, activeSavedLocationId: null });
  assert.strictEqual(none.location, null);
  assert.strictEqual(none.deletedAt, null);
  assert.strictEqual(none.createdAt, '2026-12-01T00:00:00.000Z');
  assert.strictEqual(none.position, 2);
  assert.strictEqual(none.id, baseRow.id);
  assert.ok(!('userId' in none), 'the user id never leaves the server');
  const cur = scoutFilterRowToGraphQL({ row: { ...baseRow, locationKind: 'CURRENT_POSITION', radiusMeters: 1500 }, activeSavedLocationId: null });
  assert.deepStrictEqual(cur.location, { kind: 'CURRENT_POSITION', radiusMeters: 1500 });
  const picked = scoutFilterRowToGraphQL({
    row: { ...baseRow, locationKind: 'PICKED_PLACE', radiusMeters: 5000, placeLabel: 'L', latitude: -6.1, longitude: 106.9, deletedAt: new Date('2026-12-05T00:00:00.000Z'), notificationRequested: true },
    activeSavedLocationId: null,
  });
  assert.deepStrictEqual(picked.location, { kind: 'PICKED_PLACE', radiusMeters: 5000, label: 'L', coordinates: { lat: -6.1, lng: 106.9 } });
  assert.strictEqual(picked.deletedAt, '2026-12-05T00:00:00.000Z');
  assert.strictEqual(picked.notificationRequested, true);
});

test('scoutFilterRowToGraphQL: a saved location that is gone (hard-deleted or soft-deleted) reads as null, the kind and radius stay', () => {
  const stored = { ...baseRow, locationKind: 'SAVED_LOCATION' as const, radiusMeters: 7000, savedLocationId: '33333333-3333-4333-8333-333333333333' };
  const present = scoutFilterRowToGraphQL({ row: stored, activeSavedLocationId: stored.savedLocationId });
  assert.deepStrictEqual(present.location, { kind: 'SAVED_LOCATION', radiusMeters: 7000, locationPreferenceId: stored.savedLocationId });
  const softDeleted = scoutFilterRowToGraphQL({ row: stored, activeSavedLocationId: null });
  assert.deepStrictEqual(softDeleted.location, { kind: 'SAVED_LOCATION', radiusMeters: 7000, locationPreferenceId: null });
  const hardDeleted = scoutFilterRowToGraphQL({ row: { ...stored, savedLocationId: null }, activeSavedLocationId: null });
  assert.deepStrictEqual(hardDeleted.location, { kind: 'SAVED_LOCATION', radiusMeters: 7000, locationPreferenceId: null });
});
