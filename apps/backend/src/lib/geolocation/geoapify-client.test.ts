// Story 0.i7z ratchet — AD-14 Rule 1 ("Every mapper populates the signal") / Story 0.i7z AC 1.
// The deepEqual/deepStrictEqual assertions below on the full mapped `LocationDetails` object
// fail if `confidence`, `matchType`, or `countryCode` are dropped from `geocodeAddress`,
// `reverseGeocode`, or `getPlaceDetails` output.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { 
  geocodeAddress, 
  reverseGeocode, 
  getPlaceDetails, 
  getAddressPredictions,
  GeolocationNotFoundError, 
  GeolocationApiError 
} from './geoapify-client.js';

process.env.GEOAPIFY_API_KEY = 'test-api-key';

test('geoapify-client geocodeAddress success returns array of candidates', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: [{
          lat: 41.8781,
          lon: -87.6298,
          formatted: '123 Main St, Chicago, IL',
          place_id: 'place123',
          timezone: { name: 'America/Chicago' },
          rank: { confidence: 0.95, match_type: 'full_match' },
          country_code: 'us'
        }]
      })
    };
  });

  const result = await geocodeAddress('123 Main St, Chicago');
  
  assert.equal(fetchMock.mock.calls.length, 1);
  const url = fetchMock.mock.calls[0].arguments[0] as string;
  assert.ok(url.includes('api.geoapify.com/v1/geocode/search'));
  assert.ok(url.includes('text=123%20Main%20St%2C%20Chicago'));
  // geocodeAddress requests up to 5 candidates for Story 0.i7b re-ranking.
  assert.ok(url.includes('limit=5'));
  // No countryFilter passed -> no filter parameter (preserves default countrycode:auto).
  assert.ok(!url.includes('bias='));

  assert.equal(Array.isArray(result), true);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0], {
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    formattedAddress: '123 Main St, Chicago, IL',
    placeId: 'place123',
    timezone: 'America/Chicago',
    provider: 'GEOAPIFY',
    confidence: 0.95,
    matchType: 'full_match',
    countryCode: 'us'
  });
  
  fetchMock.mock.restore();
});

test('geoapify-client geocodeAddress retains all candidates each with independent confidence/matchType', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: [
          {
            lat: 50.8503, lon: 4.3517, formatted: 'Main Sq, Brussels', place_id: 'p1',
            timezone: { name: 'Europe/Brussels' },
            rank: { confidence: 0.9, match_type: 'full_match' }, country_code: 'be'
          },
          {
            lat: 52.5200, lon: 13.4050, formatted: 'Main Sq, Berlin', place_id: 'p2',
            timezone: { name: 'Europe/Berlin' },
            rank: { confidence: 0.72, match_type: 'postcode_match' }, country_code: 'de'
          },
          {
            lat: 51.5074, lon: -0.1278, formatted: 'Main Sq, London', place_id: 'p3',
            timezone: { name: 'Europe/London' },
            rank: { confidence: 0.4, match_type: 'city_match' }, country_code: 'gb'
          }
        ]
      })
    };
  });

  const result = await geocodeAddress('Main Square');
  assert.equal(result.length, 3);
  // Each candidate carries its own confidence/matchType/countryCode, independently.
  assert.deepEqual(result[0].confidence, 0.9);
  assert.deepEqual(result[0].matchType, 'full_match');
  assert.deepEqual(result[0].countryCode, 'be');
  assert.deepEqual(result[1].confidence, 0.72);
  assert.deepEqual(result[1].matchType, 'postcode_match');
  assert.deepEqual(result[1].countryCode, 'de');
  assert.deepEqual(result[2].confidence, 0.4);
  assert.deepEqual(result[2].matchType, 'city_match');
  assert.deepEqual(result[2].countryCode, 'gb');

  fetchMock.mock.restore();
});

test('geoapify-client geocodeAddress retains only the top 5 candidates for >5 results', async () => {
  const results = Array.from({ length: 8 }, (_, i) => ({
    lat: 10 + i, lon: 20 + i, formatted: `Loc ${i}`, place_id: `p${i}`,
    timezone: { name: 'UTC' },
    rank: { confidence: 1 - i / 10, match_type: 'match' },
    country_code: 'aa'
  }));
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return { ok: true, json: async () => ({ results }) };
  });

  const result = await geocodeAddress('Somewhere');
  assert.equal(result.length, 5);
  assert.equal(result[0].placeId, 'p0');
  assert.equal(result[4].placeId, 'p4');
  // Candidate beyond the top 5 is discarded.
  assert.ok(!result.some((r) => r.placeId === 'p5'));

  fetchMock.mock.restore();
});

test('geoapify-client geocodeAddress adds filter=countrycode only when countryFilter is passed, and bias=proximity only when proximity is', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: [{
          lat: 41.8781, lon: -87.6298, formatted: '123 Main St', place_id: 'place123',
          timezone: { name: 'America/Chicago' },
          rank: { confidence: 0.9, match_type: 'full_match' }, country_code: 'us'
        }]
      })
    };
  });

  await geocodeAddress('123 Main St', { countryFilter: 'us' });
  const withFilterUrl = new URL(fetchMock.mock.calls[0].arguments[0] as string);
  assert.equal(withFilterUrl.searchParams.get('filter'), 'countrycode:us');
  assert.equal(withFilterUrl.searchParams.get('bias'), null, 'the country is a hard filter, never a soft bias');

  // An upper-case code is sent lower-case; the account's own location is the (only) bias, longitude first (`proximity:lon,lat`).
  fetchMock.mock.resetCalls();
  await geocodeAddress('Pasar Porosjayan', { countryFilter: 'ID', proximity: { latitude: -7.72, longitude: 110.35 } });
  const both = new URL(fetchMock.mock.calls[0].arguments[0] as string);
  assert.equal(both.searchParams.get('filter'), 'countrycode:id');
  assert.equal(both.searchParams.get('bias'), 'proximity:110.35,-7.72');

  fetchMock.mock.resetCalls();
  await geocodeAddress('Pasar Porosjayan', { proximity: { latitude: -7.72, longitude: 110.35 } });
  assert.equal(new URL(fetchMock.mock.calls[0].arguments[0] as string).searchParams.get('bias'), 'proximity:110.35,-7.72');

  fetchMock.mock.resetCalls();
  await geocodeAddress('123 Main St');
  const withoutBiasUrl = fetchMock.mock.calls[0].arguments[0] as string;
  assert.ok(!withoutBiasUrl.includes('bias=') && !withoutBiasUrl.includes('filter='));

  fetchMock.mock.restore();
});

test('geoapify-client geocodeAddress empty results throws GeolocationNotFoundError', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({ results: [] })
    };
  });

  await assert.rejects(
    async () => await geocodeAddress('Unknown Place'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (err: any) => err instanceof GeolocationNotFoundError
  );
  
  fetchMock.mock.restore();
});

test('geoapify-client reverseGeocode success', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: [{
          lat: 41.8781,
          lon: -87.6298,
          formatted: '123 Main St, Chicago, IL',
          place_id: 'place123',
          timezone: { name: 'America/Chicago' },
          rank: { confidence: 0.88, match_type: 'full_match' },
          country_code: 'us'
        }]
      })
    };
  });

  const result = await reverseGeocode({ latitude: 41.8781, longitude: -87.6298 });
  
  assert.deepEqual(result, {
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    formattedAddress: '123 Main St, Chicago, IL',
    placeId: 'place123',
    timezone: 'America/Chicago',
    provider: 'GEOAPIFY',
    confidence: 0.88,
    matchType: 'full_match',
    countryCode: 'us'
  });
  
  fetchMock.mock.restore();
});

test('geoapify-client getPlaceDetails success', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        features: [{
          properties: {
            lat: 41.8781,
            lon: -87.6298,
            formatted: '123 Main St, Chicago, IL',
            name: 'Main St Park',
            timezone: { name: 'America/Chicago' },
            country_code: 'us'
          }
        }]
      })
    };
  });

  const result = await getPlaceDetails('place123');
  
  assert.deepEqual(result, {
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    formattedAddress: '123 Main St, Chicago, IL',
    placeId: 'place123',
    placeName: 'Main St Park',
    timezone: 'America/Chicago',
    provider: 'GEOAPIFY',
    // Place Details has no `rank`; synthetic confidence convention (Design Decision 2).
    confidence: 1,
    matchType: 'PLACE_ID_EXACT',
    countryCode: 'us'
  });
  
  fetchMock.mock.restore();
});

test('geoapify-client getPlaceDetails omits countryCode when properties.country_code absent', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        features: [{
          properties: {
            lat: 41.8781,
            lon: -87.6298,
            formatted: '123 Main St, Chicago, IL',
            name: 'Main St Park',
            timezone: { name: 'America/Chicago' }
            // No country_code — treated defensively as optional, like city/province.
          }
        }]
      })
    };
  });

  const result = await getPlaceDetails('place123');
  assert.deepEqual(result, {
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    formattedAddress: '123 Main St, Chicago, IL',
    placeId: 'place123',
    placeName: 'Main St Park',
    timezone: 'America/Chicago',
    provider: 'GEOAPIFY',
    confidence: 1,
    matchType: 'PLACE_ID_EXACT'
  });
  // countryCode key must not exist at all (undefined would break deepEqual).
  assert.equal('countryCode' in result, false);

  fetchMock.mock.restore();
});

// Venue type (BACKLOG: venue-type design): Geoapify's category is stored raw as
// `LocationDetails.venueType` -- nothing else in the backend ever wrote it, so every venueType
// filter matched nothing. Set only when Geoapify returns one (street/city results carry none).
test('geoapify-client geocodeAddress stores the Geoapify category of a place result as venueType', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [
        { lat: -7.79, lon: 110.36, formatted: 'Malioboro Mall, Yogyakarta', place_id: 'p1', category: 'commercial.shopping_mall' },
        { lat: -7.8, lon: 110.4, formatted: 'Jl. Kaliurang, Sleman', place_id: 'p2' },
      ],
    }),
  }));

  const result = await geocodeAddress('Malioboro Mall Yogyakarta');
  assert.equal(result[0].venueType, 'commercial.shopping_mall');
  assert.ok(!('venueType' in result[1]), 'a result with no category must not carry a venueType key');

  fetchMock.mock.restore();
});

test('geoapify-client reverseGeocode stores the Geoapify category as venueType', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [{ lat: -7.79, lon: 110.36, formatted: 'Taman Pintar, Yogyakarta', place_id: 'p3', category: 'leisure.park' }],
    }),
  }));

  const result = await reverseGeocode({ latitude: -7.79, longitude: 110.36 });
  assert.equal(result.venueType, 'leisure.park');

  fetchMock.mock.restore();
});

test('geoapify-client getPlaceDetails stores the most specific category as venueType', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      features: [{
        properties: {
          lat: -7.79,
          lon: 110.36,
          formatted: 'Malioboro Mall, Yogyakarta',
          name: 'Malioboro Mall',
          categories: ['building', 'building.commercial', 'commercial', 'commercial.shopping_mall'],
        },
      }],
    }),
  }));

  const result = await getPlaceDetails('place-1');
  assert.equal(result.venueType, 'commercial.shopping_mall');

  fetchMock.mock.restore();
});

test('geoapify-client getPlaceDetails omits venueType when categories is absent, empty or malformed', async () => {
  for (const categories of [undefined, [], 'commercial', [null, 42, '']]) {
    const fetchMock = mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => ({ features: [{ properties: { lat: 1, lon: 2, formatted: 'x', categories } }] }),
    }));

    const result = await getPlaceDetails('place-2');
    assert.ok(!('venueType' in result), `venueType must be absent for categories=${JSON.stringify(categories)}`);

    fetchMock.mock.restore();
  }
});

test('geoapify-client non-2xx throws GeolocationApiError', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: false,
      status: 401
    };
  });

  await assert.rejects(
    async () => await getPlaceDetails('place123'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (err: any) => err instanceof GeolocationApiError && err.status === 401
  );
  
  fetchMock.mock.restore();
});

test('geoapify-client getAddressPredictions success with multi-result response', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: [
          { place_id: 'p1', formatted: 'Location 1' },
          { place_id: 'p2', formatted: 'Location 2' }
        ]
      })
    };
  });

  const results = await getAddressPredictions('Test Input');
  assert.equal(fetchMock.mock.calls.length, 1);
  const url = fetchMock.mock.calls[0].arguments[0] as string;
  assert.ok(url.includes('api.geoapify.com/v1/geocode/autocomplete'));
  assert.ok(url.includes('text=Test%20Input'));
  assert.ok(url.includes('limit=5'));

  assert.deepEqual(results, [
    { placeId: 'p1', description: 'Location 1' },
    { placeId: 'p2', description: 'Location 2' }
  ]);

  fetchMock.mock.restore();
});

test('geoapify-client getAddressPredictions success with empty results', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: true,
      json: async () => ({
        results: []
      })
    };
  });

  const results = await getAddressPredictions('Test Input');
  assert.deepEqual(results, []);

  fetchMock.mock.restore();
});

test('geoapify-client getAddressPredictions non-2xx throws GeolocationApiError', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => {
    return {
      ok: false,
      status: 500
    };
  });

  await assert.rejects(
    async () => await getAddressPredictions('Test Input'),
    (err: any) => err instanceof GeolocationApiError && err.status === 500
  );

  fetchMock.mock.restore();
});

test('geoapify-client geocodeAddress treats a 400 (a query Geoapify rejects) as not found, other failures as an API error', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 400, json: async () => ({}) }));
  try {
    await assert.rejects(geocodeAddress('Somewhere', { countryFilter: 'QQ' }), GeolocationNotFoundError);
    fetchMock.mock.restore();
    const serverError = mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503, json: async () => ({}) }));
    try {
      await assert.rejects(geocodeAddress('Somewhere'), (error: unknown) => error instanceof GeolocationApiError && error.status === 503);
    } finally {
      serverError.mock.restore();
    }
  } finally {
    try {
      fetchMock.mock.restore();
    } catch {
      // already restored above
    }
  }
});

const timedCalls = [
  { name: 'geocodeAddress', call: () => geocodeAddress('1 Made Up Street'), timeoutMs: 5000 },
  { name: 'reverseGeocode', call: () => reverseGeocode({ latitude: 1, longitude: 2 }), timeoutMs: 4000 },
  { name: 'getPlaceDetails', call: () => getPlaceDetails('made-up-place'), timeoutMs: 4000 },
  { name: 'getAddressPredictions', call: () => getAddressPredictions('made up'), timeoutMs: 3000 },
];

for (const { name, call, timeoutMs } of timedCalls) {
  test(`geoapify-client ${name} passes a time limit and reports a timeout as GeolocationApiError 504`, async (t) => {
    const controller = new AbortController();
    const timeoutMock = mock.method(AbortSignal, 'timeout', () => controller.signal);
    mock.method(globalThis, 'fetch', (async (_input: unknown, init?: { signal?: AbortSignal }) => {
      assert.equal(init?.signal, controller.signal);
      controller.abort(new DOMException('timed out', 'TimeoutError'));
      throw controller.signal.reason;
    }) as never);
    t.after(() => mock.restoreAll());

    await assert.rejects(call(), (error: unknown) => {
      assert.ok(error instanceof GeolocationApiError);
      assert.equal(error.status, 504);
      assert.ok(!error.message.includes('apiKey'));
      return true;
    });
    assert.equal(timeoutMock.mock.calls[0].arguments[0], timeoutMs);
  });
}

test('geoapify-client leaves a network error as it is', async (t) => {
  mock.method(globalThis, 'fetch', (async () => {
    throw new TypeError('fetch failed');
  }) as never);
  t.after(() => mock.restoreAll());

  await assert.rejects(geocodeAddress('1 Made Up Street'), TypeError);
});
