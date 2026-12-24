import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderByProximity } from './order-by-proximity.js';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import { CENTRE, candidate, venueAt } from './__tests__/fixtures.js';

test('example 8: week first, then within 30 km, then the original position (Q, S, P, R)', () => {
  const items = [
    candidate('P', { startDate: '2026-12-29', venues: [venueAt(50)] }),
    candidate('Q', { startDate: '2026-12-30', venues: [venueAt(5)] }),
    candidate('R', { startDate: '2027-01-05', venues: [venueAt(2)] }),
    candidate('S', { startDate: '2026-12-31', venues: [venueAt(10)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['Q', 'S', 'P', 'R']);
});

test('exactly 30 km is near, a little more is not', () => {
  const items = [
    candidate('far', { startDate: '2026-12-29', venues: [venueAt(31)] }),
    candidate('near', { startDate: '2026-12-29', venues: [venueAt(29.9)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['near', 'far']);
});

test('a venue at exactly the near distance is near (<= is inclusive)', () => {
  const edge = venueAt(30);
  const config = { ...DEFAULT_DISCOVERY_CONFIG, areaNearKm: computeDistanceKm(edge, CENTRE) };
  const items = [
    candidate('far', { startDate: '2026-12-29', venues: [venueAt(31)] }),
    candidate('edge', { startDate: '2026-12-29', venues: [edge] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE, config }), ['edge', 'far']);
});

test('a repeated id is kept once, at its first position', () => {
  const items = [
    candidate('a', { startDate: '2027-01-05' }),
    candidate('b', { startDate: '2026-12-29' }),
    candidate('a', { startDate: '2026-12-29' }),
  ];
  assert.deepEqual(orderByProximity({ items, location: null }), ['b', 'a']);
});

test('without a location the original position decides inside a week', () => {
  const items = [
    candidate('b', { startDate: '2026-12-30', venues: [venueAt(50)] }),
    candidate('a', { startDate: '2026-12-29', venues: [venueAt(1)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: null }), ['b', 'a']);
});

test('a candidate with no venue is not near; any venue within 30 km counts', () => {
  const items = [
    candidate('none', { startDate: '2026-12-29', venues: [] }),
    candidate('two', { startDate: '2026-12-29', venues: [venueAt(80), venueAt(5)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['two', 'none']);
});

test('example 10: a month-only date comes after the day-precision events of the same ISO week', () => {
  const items = [
    candidate('month', { startDate: '2027-05-03', datePrecision: 'month', venues: [venueAt(1)] }),
    candidate('day', { startDate: '2027-05-07', venues: [venueAt(60)] }),
    candidate('earlier-week', { startDate: '2027-04-30', venues: [venueAt(60)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['earlier-week', 'day', 'month']);
});

test('a null start date sorts last', () => {
  const items = [candidate('none', { startDate: null }), candidate('dated', { startDate: '2026-12-29' })];
  assert.deepEqual(orderByProximity({ items, location: null }), ['dated', 'none']);
});

test('ISO week 53 crosses the year boundary: 28 Dec 2026 and 1 Jan 2027 are one week', () => {
  const items = [
    candidate('jan', { startDate: '2027-01-01', venues: [venueAt(60)] }),
    candidate('dec', { startDate: '2026-12-28', venues: [venueAt(1)] }),
    candidate('next-week', { startDate: '2027-01-04', venues: [venueAt(1)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['dec', 'jan', 'next-week']);
});

test('an explicit config is honoured (a 5 km proximity radius)', () => {
  const config = { ...DEFAULT_DISCOVERY_CONFIG, areaNearKm: 5 };
  const items = [
    candidate('a', { startDate: '2026-12-29', venues: [venueAt(10)] }),
    candidate('b', { startDate: '2026-12-29', venues: [venueAt(1)] }),
  ];
  assert.deepEqual(orderByProximity({ items, location: CENTRE, config }), ['b', 'a']);
  assert.deepEqual(orderByProximity({ items, location: CENTRE }), ['a', 'b'], 'both are within the default 30 km');
  assert.deepEqual(orderByProximity({ items: [], location: CENTRE }), []);
});
