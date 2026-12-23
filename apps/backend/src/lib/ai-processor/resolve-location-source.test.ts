import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LocationDetails } from '@festgrid/shared-types';
import type { GeolocationQuery, LocationLadderStepName } from '@festgrid/domain/geolocation';
import { GeolocationNotFoundError } from '../geolocation/geoapify-client.js';
import { proximityFor, resolveLocationSource, type LocationSourceDeps } from './resolve-location-source.js';

// A made-up venue and province; the cities are public names, because only a listed city can reject.
const KEYWORDS = ['Gedung Fiktif', 'Kota Bandung', 'Provinsi Rekaan'];
const RIGHT: LocationDetails = { coordinates: { latitude: -7, longitude: 110 }, city: 'Bandung', province: 'Provinsi Rekaan', countryCode: 'id' };
const WRONG_CITY: LocationDetails = { coordinates: { latitude: -6, longitude: 109 }, city: 'Kota Bogor', province: 'Provinsi Rekaan', countryCode: 'id' };

function harness(answer: (query: GeolocationQuery, call: number) => LocationDetails | 'not-found' | Error, overrides: Partial<LocationSourceDeps> = {}) {
  const queries: GeolocationQuery[] = [];
  const failures: string[] = [];
  const rejected: LocationLadderStepName[] = [];
  const deps: LocationSourceDeps = {
    lookup: async (query) => {
      queries.push(query);
      const result = answer(query, queries.length - 1);
      if (result === 'not-found') throw new GeolocationNotFoundError();
      if (result instanceof Error) throw result;
      return result;
    },
    defaultCountryCode: null,
    onFailure: (address) => failures.push(address),
    onCityRejected: (step) => rejected.push(step),
    ...overrides,
  };
  return { deps, queries, failures, rejected };
}

describe('resolveLocationSource', () => {
  it('stops at the first keyword step that finds a place in the right city', async () => {
    const { deps, queries } = harness(() => RIGHT);
    const outcome = await resolveLocationSource({ text: 'Gedung Fiktif', keywords: KEYWORDS }, deps);
    assert.equal(outcome.resolution, 'kw1');
    assert.equal(outcome.details, RIGHT);
    assert.equal(queries.length, 1);
    assert.equal(queries[0].kind === 'ADDRESS' && queries[0].address, 'Gedung Fiktif, Kota Bandung, Provinsi Rekaan');
  });

  it('moves to the next step when the picked candidate is in another city, and records why', async () => {
    const { deps, queries, rejected } = harness((_query, call) => (call === 0 ? WRONG_CITY : RIGHT));
    const outcome = await resolveLocationSource({ text: 'Gedung Fiktif', keywords: KEYWORDS }, deps);
    assert.deepEqual(rejected, ['kw1']);
    assert.equal(outcome.resolution, 'kw2');
    assert.equal(outcome.details, RIGHT);
    assert.equal(queries.length, 2);
  });

  it('ends with none when every step picks a wrong-city candidate', async () => {
    const { deps, rejected } = harness(() => WRONG_CITY);
    const outcome = await resolveLocationSource({ text: 'Gedung Fiktif', keywords: KEYWORDS }, deps);
    assert.equal(outcome.resolution, 'none');
    assert.equal(outcome.details, undefined);
    assert.deepEqual(rejected, ['kw1', 'kw2']);
  });

  it('keeps a candidate without a city (no signal) and one with a different province only', async () => {
    const noCity: LocationDetails = { coordinates: { latitude: -7, longitude: 110 } };
    assert.equal((await resolveLocationSource({ text: 'x', keywords: KEYWORDS }, harness(() => noCity).deps)).resolution, 'kw1');
    const otherProvince: LocationDetails = { ...RIGHT, province: 'Another Language Province' };
    assert.equal((await resolveLocationSource({ text: 'x', keywords: KEYWORDS }, harness(() => otherProvince).deps)).resolution, 'kw1');
  });

  it('does not run the check for a text without keywords (the fallback ladder)', async () => {
    const { deps, rejected } = harness(() => WRONG_CITY);
    const outcome = await resolveLocationSource({ text: 'Gedung Fiktif, Kota Bandung' }, deps);
    assert.equal(outcome.resolution, 'fb1');
    assert.deepEqual(rejected, []);
  });

  it('still applies the city check when no callback is given (the callback only reports)', async () => {
    const { deps } = harness(() => WRONG_CITY, { onCityRejected: undefined });
    assert.equal((await resolveLocationSource({ text: 'x', keywords: KEYWORDS }, deps)).resolution, 'none');
  });

  it('"not found" moves down the ladder', async () => {
    const { deps, queries } = harness((_query, call) => (call === 0 ? 'not-found' : RIGHT));
    const outcome = await resolveLocationSource({ text: 'x', keywords: KEYWORDS }, deps);
    assert.equal(outcome.resolution, 'kw2');
    assert.equal(queries.length, 2);
  });

  it('anything else ends the ladder with skipped and reports the failure once', async () => {
    const { deps, queries, failures } = harness(() => new Error('outage'));
    const outcome = await resolveLocationSource({ text: 'x', keywords: KEYWORDS }, deps);
    assert.equal(outcome.resolution, 'skipped');
    assert.equal(queries.length, 1);
    assert.equal(failures.length, 1);
  });

  it('uses the text itself when nothing can be built from it', async () => {
    const { deps, queries } = harness(() => RIGHT);
    const outcome = await resolveLocationSource({ text: '123' }, deps);
    assert.equal(outcome.resolution, 'fb1');
    assert.equal(queries[0].kind === 'ADDRESS' && queries[0].address, '123');
  });

  it('puts the hard country filter and the proximity point into the query', async () => {
    const { deps, queries } = harness(() => RIGHT, { defaultLocation: RIGHT });
    await resolveLocationSource({ text: 'x', keywords: KEYWORDS, countryCode: 'ID' }, deps);
    const query = queries[0];
    assert.equal(query.kind === 'ADDRESS' && query.countryFilter, 'ID');
    assert.deepEqual(query.kind === 'ADDRESS' && query.proximity, RIGHT.coordinates);
  });
});

describe('proximityFor', () => {
  const hintOf = (code: string | null) => ({ code: code ?? undefined, source: code ? ('string' as const) : ('none' as const) });
  it('is undefined without a default location', () => {
    assert.equal(proximityFor(undefined, hintOf(null)), undefined);
    assert.equal(proximityFor({ coordinates: undefined as never }, hintOf(null)), undefined);
  });
  it('is the default point when there is no hint', () => {
    assert.deepEqual(proximityFor(RIGHT, hintOf(null)), RIGHT.coordinates);
  });
  it('is the default point only when its country is the hint', () => {
    assert.deepEqual(proximityFor(RIGHT, hintOf('ID')), RIGHT.coordinates);
    assert.equal(proximityFor(RIGHT, hintOf('PL')), undefined);
    assert.equal(proximityFor({ coordinates: RIGHT.coordinates }, hintOf('ID')), undefined);
  });
});
