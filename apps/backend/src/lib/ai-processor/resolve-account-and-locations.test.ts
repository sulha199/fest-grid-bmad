import test, { mock } from 'node:test';
import * as assert from 'node:assert';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, postAccountAssociations } from '@festgrid/database';
import { eq, inArray } from 'drizzle-orm';
import { resolveAccountAndLocations, setResolveLocationSeam, resolveLocationSeam } from './resolve-account-and-locations.js';
import { LocationDetails } from '@festgrid/shared-types';
import { GeminiSchedulePayload } from '@festgrid/domain';
import { GeolocationNotFoundError } from '../geolocation/geoapify-client.js';
import { createGeocodeSession } from '../geolocation/geocode-session.js';

test('resolveAccountAndLocations integration tests', async (t) => {
  const originalResolveLocationSeam = resolveLocationSeam;
  const testProfileAccountId = 'platform-acc-' + Date.now();
  const testProfileId = 'profile-resolve-' + Date.now();

  const mockDefaultLocation: LocationDetails = {
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    formattedAddress: 'Chicago, IL, USA',
    placeName: 'Chicago'
  };

  let profile: any;

  // Insert test profile
  const [insertedProfile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: testProfileAccountId,
      platform: 'instagram',
      displayName: 'Chicago Fest Account',
      username: 'chicago_fest_' + Date.now(),
      defaultLocation: mockDefaultLocation
    })
    .returning();

  profile = insertedProfile;

  t.after(async () => {
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  t.afterEach(() => {
    // Reset seam
    setResolveLocationSeam(originalResolveLocationSeam);
  });

  const ID_CONFIG = { keywordGeocoding: true, defaultCountryCode: 'ID' };
  const NO_HINT_CONFIG = { keywordGeocoding: true, defaultCountryCode: null };
  const found = (label = 'Resolved'): LocationDetails => ({ coordinates: { latitude: -7.7, longitude: 110.4 }, formattedAddress: label });
  const placeSchedule = (location: string, extra: Partial<GeminiSchedulePayload> = {}): GeminiSchedulePayload => ({
    isMainSchedule: true,
    eventStartDate: '2026-11-15',
    location,
    ...extra,
  });

  async function withProfile(defaultLocation: LocationDetails | null, run: (profileId: string) => Promise<void>) {
    const [row] = await db
      .insert(socialMediaAccountProfiles)
      .values({
        accountId: 'platform-acc-x-' + Math.random().toString(36).slice(2),
        platform: 'instagram',
        displayName: 'X',
        username: 'x_' + Math.random().toString(36).slice(2),
        accountType: 'ORGANIZER_VENUE_EVENT',
        accountTypeStatus: 'CONFIRMED',
        ...(defaultLocation ? { defaultLocation } : {}),
      })
      .returning();
    try {
      await run(row.id);
    } finally {
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, row.id));
    }
  }

  await t.test("the account's own location is the proximity point only when its country is the text's hint country (or there is no hint)", async () => {
    const queries: any[] = [];
    setResolveLocationSeam(async (query) => {
      queries.push(query);
      return found();
    });
    const chicago: LocationDetails = { ...mockDefaultLocation, countryCode: 'us' };
    await withProfile(chicago, async (id) => {
      // Same country as the hint: used.
      await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: { keywordGeocoding: true, defaultCountryCode: 'US' } });
      assert.deepStrictEqual(queries[0].proximity, chicago.coordinates);

      // Another country than the hint (a wrong default): ignored, so it cannot discard correct matches.
      queries.length = 0;
      await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: ID_CONFIG });
      assert.ok(!('proximity' in queries[0]));

      // The text's own code is the hint, not the platform default.
      queries.length = 0;
      await resolveAccountAndLocations(id, [placeSchedule('Doylestown', { locationCountryCode: 'US' })], undefined, { config: ID_CONFIG });
      assert.deepStrictEqual(queries[0].proximity, chicago.coordinates);

      // No hint at all: used as before.
      queries.length = 0;
      await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: NO_HINT_CONFIG });
      assert.deepStrictEqual(queries[0].proximity, chicago.coordinates);
    });
    // A default of unknown country is not trusted against a hint.
    await withProfile(mockDefaultLocation, async (id) => {
      queries.length = 0;
      await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: ID_CONFIG });
      assert.ok(!('proximity' in queries[0]));
    });
    // No default location: nothing to be near.
    await withProfile(null, async (id) => {
      queries.length = 0;
      await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: NO_HINT_CONFIG });
      assert.ok(!('proximity' in queries[0]));
    });
  });

  await t.test('keywords ladder under a string code: step 2 after "not found", a hard filter and no unfiltered pass', async () => {
    const asked: any[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query);
      if (query.kind === 'ADDRESS' && query.address === 'Pasar Porosjayan, Gamping, Sleman') throw new GeolocationNotFoundError();
      return found('Gamping area');
    });
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(
        id,
        [placeSchedule('Pasar Porosjayan, Gamping', { locationKeywords: ['Pasar Porosjayan', 'Gamping', 'Sleman'], locationCountryCode: 'ID' })],
        undefined,
        { config: NO_HINT_CONFIG }
      );
      assert.deepStrictEqual(
        asked.map((q) => [q.address, q.countryFilter]),
        [
          ['Pasar Porosjayan, Gamping, Sleman', 'ID'],
          ['Gamping, Sleman', 'ID'],
        ]
      );
      assert.equal(result.resolvedScheduleResolutions.get(0), 'kw2');
      assert.equal(result.resolvedScheduleLocations.get(0)?.formattedAddress, 'Gamping area');

      // Both steps miss: nothing plausible, and still no unfiltered pass after a trusted code.
      asked.length = 0;
      setResolveLocationSeam(async (query) => {
        asked.push(query);
        throw new GeolocationNotFoundError();
      });
      const missed = await resolveAccountAndLocations(
        id,
        [placeSchedule('Nowhere Hall', { locationKeywords: ['Nowhere Hall', 'Sleman'], locationCountryCode: 'ID' })],
        undefined,
        { config: NO_HINT_CONFIG }
      );
      assert.equal(asked.length, 2);
      assert.equal(missed.resolvedScheduleResolutions.get(0), 'none');
      assert.equal(missed.resolvedScheduleLocations.size, 0);
    });
  });

  await t.test('no keywords and no code: the cleaned text under the platform default, filtered first then everywhere', async () => {
    const asked: any[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query);
      if (query.kind === 'ADDRESS' && query.countryFilter) throw new GeolocationNotFoundError();
      return found('Abroad');
    });
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(id, [placeSchedule('Grand Mercure Yogyakarta (Lt. 3)')], undefined, { config: ID_CONFIG });
      assert.deepStrictEqual(
        asked.map((q) => [q.address, q.countryFilter]),
        [
          ['Grand Mercure Yogyakarta', 'ID'],
          ['Grand Mercure Yogyakarta', undefined],
        ]
      );
      assert.equal(result.resolvedScheduleResolutions.get(0), 'fb1');
    });
  });

  await t.test('an outage ends the ladder: the schedule is skipped, not "none", and the failure is logged once', async () => {
    const asked: string[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query.kind === 'ADDRESS' ? query.address : '?');
      throw new Error('Geoapify 503');
    });
    const errorMock = mock.method(console, 'error', () => {});
    try {
      await withProfile(null, async (id) => {
        const result = await resolveAccountAndLocations(
          id,
          [placeSchedule('Hall A', { locationKeywords: ['Hall A', 'Sleman'], locationCountryCode: 'ID' }), placeSchedule('Hall A', { locationKeywords: ['Hall A', 'Sleman'], locationCountryCode: 'ID' })],
          undefined,
          { config: NO_HINT_CONFIG }
        );
        assert.deepStrictEqual(asked, ['Hall A, Sleman']);
        assert.equal(result.resolvedScheduleResolutions.get(0), 'skipped');
        assert.equal(result.resolvedScheduleResolutions.get(1), 'skipped');
        assert.equal(errorMock.mock.calls.length, 1);
      });
    } finally {
      errorMock.mock.restore();
    }
  });

  await t.test('an event with no schedule location uses the event-level keywords and code', async () => {
    const asked: any[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query);
      return found();
    });
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(id, [{ isMainSchedule: true, eventStartDate: '2026-11-15' }], 'Kabupaten Sleman', {
        event: { locationKeywords: ['Sleman', 'Yogyakarta'], locationCountryCode: 'ID' },
        config: NO_HINT_CONFIG,
      });
      assert.deepStrictEqual(asked.map((q) => [q.address, q.countryFilter]), [['Sleman, Yogyakarta', 'ID']]);
      assert.equal(result.resolvedScheduleResolutions.get(0), 'kw1');
    });
  });

  await t.test('an account with no type: the default address is never looked up and nothing is recorded (Story 11.19)', async () => {
    const asked: any[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query);
      return found('Chicago');
    });
    const result = await resolveAccountAndLocations(profile.id, [{ isMainSchedule: true, eventStartDate: '2026-11-15' }], undefined, { config: ID_CONFIG });
    assert.strictEqual(asked.length, 0);
    assert.equal(result.resolvedScheduleLocations.size, 0);
    assert.equal(result.resolvedScheduleResolutions.size, 0);
    assert.strictEqual(result.inheritedDefaultLocation, undefined);
    assert.strictEqual(result.defaultLocation, undefined); // an unclassified account: its stored default is not used
  });

  await t.test('kill switch off: the plain single-address lookup, no filter, no ladder, nothing recorded', async () => {
    const asked: any[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query);
      return found();
    });
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(
        id,
        [placeSchedule('Hall A (Lt. 3)', { locationKeywords: ['Hall A', 'Sleman'], locationCountryCode: 'ID' })],
        undefined,
        { config: { keywordGeocoding: false, defaultCountryCode: 'ID' } }
      );
      assert.deepStrictEqual(asked.map((q) => [q.address, q.countryFilter]), [['Hall A (Lt. 3)', undefined]]);
      assert.equal(result.resolvedScheduleLocations.size, 1);
      assert.equal(result.resolvedScheduleResolutions.size, 0);
    });
  });

  await t.test('a shared session: a place used by several calls (events) is looked up once, and a spent budget skips the rest once-logged', async () => {
    let calls = 0;
    setResolveLocationSeam(async (query, options) => {
      options?.beforeGeocode?.();
      calls++;
      return found(query.kind === 'ADDRESS' ? query.address : '?');
    });
    const warnMock = mock.method(console, 'warn', () => {});
    try {
      await withProfile(null, async (id) => {
        const session = createGeocodeSession({ budget: 2 });
        const hall = placeSchedule('Hall A', { locationKeywords: ['Hall A'], locationCountryCode: 'ID' });
        const first = await resolveAccountAndLocations(id, [hall], undefined, { session, config: NO_HINT_CONFIG });
        const again = await resolveAccountAndLocations(id, [hall], undefined, { session, config: NO_HINT_CONFIG });
        assert.equal(calls, 1, 'the same place in a second event does not reach the geocoder again');
        assert.equal(first.resolvedScheduleResolutions.get(0), 'kw1');
        assert.equal(again.resolvedScheduleResolutions.get(0), 'kw1');

        const hallB = placeSchedule('Hall B', { locationKeywords: ['Hall B'], locationCountryCode: 'ID' });
        const hallC = placeSchedule('Hall C', { locationKeywords: ['Hall C'], locationCountryCode: 'ID' });
        const hallD = placeSchedule('Hall D', { locationKeywords: ['Hall D'], locationCountryCode: 'ID' });
        const rest = await resolveAccountAndLocations(id, [hallB, hallC, hallD], undefined, { session, config: NO_HINT_CONFIG });
        assert.equal(session.spent, 2);
        assert.equal(rest.resolvedScheduleResolutions.get(0), 'kw1');
        assert.equal(rest.resolvedScheduleResolutions.get(1), 'skipped');
        assert.equal(rest.resolvedScheduleResolutions.get(2), 'skipped');
        assert.equal(rest.resolvedScheduleLocations.size, 1);
        assert.equal(warnMock.mock.calls.filter((c) => String(c.arguments[0]).includes('geocode-budget-exhausted')).length, 1);
      });
    } finally {
      warnMock.mock.restore();
    }
  });

  await t.test('looks each distinct address up once: 20 schedules on 2 addresses (and the event-level fallback) make 2 lookups', async () => {
    const asked: string[] = [];
    setResolveLocationSeam(async (query) => {
      asked.push(query.kind === 'ADDRESS' ? query.address : '?');
      if (query.kind === 'ADDRESS' && query.address === 'Various places') throw new Error('No geolocation match found');
      return { coordinates: { latitude: 41.86, longitude: -87.61 }, formattedAddress: 'Resolved ' + (query.kind === 'ADDRESS' ? query.address : '') };
    });
    const errors: unknown[][] = [];
    const errorMock = mock.method(console, 'error', (...args: unknown[]) => {
      errors.push(args);
    });
    try {
      const schedules = Array.from({ length: 20 }, (_, i) => ({
        isMainSchedule: i === 0,
        eventStartDate: '2026-11-' + String(i + 1).padStart(2, '0'),
        // 10 dates name a hall, 10 name nothing and take the event-level fallback (which does not resolve).
        ...(i % 2 === 0 ? { location: 'Hall A' } : {}),
      }));
      const result = await resolveAccountAndLocations(profile.id, schedules, 'Various places');
      assert.deepStrictEqual(asked, ['Hall A', 'Various places']);
      // The resolved hall is shared by its 10 schedules; the unresolved address by none.
      assert.deepStrictEqual([...result.resolvedScheduleLocations.keys()], [0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
      assert.equal(result.resolvedScheduleLocations.get(18)?.formattedAddress, 'Resolved Hall A');
      // One log line for the address that did not resolve, naming every schedule it affected.
      assert.equal(errors.length, 1);
      assert.match(String(errors[0][0]), /schedule index 1, 3, 5, 7, 9, 11, 13, 15, 17, 19 with address "Various places"/);
    } finally {
      errorMock.mock.restore();
    }
  });

  await t.test('Case A: should resolve explicit schedule locations', async () => {
    const schedules: GeminiSchedulePayload[] = [
      { isMainSchedule: true, eventStartDate: '2026-08-15', location: 'Soldier Field' },
      { isMainSchedule: false, eventStartDate: '2026-08-16' } // will fallback to top-level/default
    ];

    // Mock geolocation resolver
    let lastQueryAddress = '';
    setResolveLocationSeam(async (query) => {
      if (query.kind === 'ADDRESS') {
        lastQueryAddress = query.address;
        return {
          coordinates: { latitude: 41.8623, longitude: -87.6167 },
          formattedAddress: query.address + ', Resolved'
        };
      }
      throw new Error('Unexpected query');
    });

    const result = await resolveAccountAndLocations(profile.id, schedules, 'Navy Pier');

    assert.strictEqual(result.sourceSocialMediaAccountId, testProfileAccountId);
    assert.strictEqual(result.defaultLocation, undefined); // an unclassified account: its stored default is not used

    // schedules[0] has explicit location 'Soldier Field'
    const loc0 = result.resolvedScheduleLocations.get(0);
    assert.ok(loc0);
    assert.strictEqual(loc0.formattedAddress, 'Soldier Field, Resolved');

    // schedules[1] fallback to top-level location 'Navy Pier'
    const loc1 = result.resolvedScheduleLocations.get(1);
    assert.ok(loc1);
    assert.strictEqual(loc1.formattedAddress, 'Navy Pier, Resolved');
  });

  await t.test('Case B: no text anywhere on an unclassified account: no lookup of the default address, no pin', async () => {
    const schedules: GeminiSchedulePayload[] = [
      { isMainSchedule: true, eventStartDate: '2026-08-15' }
    ];
    let calls = 0;
    setResolveLocationSeam(async () => {
      calls += 1;
      throw new Error('Unexpected query');
    });

    const result = await resolveAccountAndLocations(profile.id, schedules, undefined);

    assert.strictEqual(calls, 0);
    assert.strictEqual(result.resolvedScheduleLocations.get(0), undefined);
  });

  await t.test('Case C: resolveLocation failure for one schedule does not block others', async () => {
    const schedules: GeminiSchedulePayload[] = [
      { isMainSchedule: true, eventStartDate: '2026-08-15', location: 'Broken Location' },
      { isMainSchedule: false, eventStartDate: '2026-08-16', location: 'Working Location' }
    ];

    setResolveLocationSeam(async (query) => {
      if (query.kind === 'ADDRESS') {
        if (query.address === 'Broken Location') {
          throw new Error('Geoapify rate limit or network error');
        }
        return {
          coordinates: { latitude: 12, longitude: 34 },
          formattedAddress: 'Working, Resolved'
        };
      }
      throw new Error('Unexpected query');
    });

    const result = await resolveAccountAndLocations(profile.id, schedules, undefined);

    assert.strictEqual(result.resolvedScheduleLocations.get(0), undefined); // Broken, omitted
    const loc1 = result.resolvedScheduleLocations.get(1);
    assert.ok(loc1); // Working, resolved!
    assert.strictEqual(loc1.formattedAddress, 'Working, Resolved');
  });

  // Story 11.9: an online-only text is never geocoded, never gets the account default, and is recorded as `online`.
  const OFF_CONFIG = { keywordGeocoding: false, defaultCountryCode: 'ID' };
  const countingSeam = () => {
    const queries: any[] = [];
    setResolveLocationSeam(async (query) => {
      queries.push(query);
      return found();
    });
    return queries;
  };

  await t.test('online-only own text: no lookup, no location, marked online, and no fallback to the account default', async () => {
    const queries = countingSeam();
    const info = mock.method(console, 'info', () => {});
    try {
      await withProfile(mockDefaultLocation, async (id) => {
        const result = await resolveAccountAndLocations(id, [placeSchedule('Zoom Meeting')], undefined, { config: ID_CONFIG });
        assert.strictEqual(queries.length, 0);
        assert.strictEqual(result.resolvedScheduleLocations.size, 0);
        assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'online');
        const lines = info.mock.calls.map((c) => String(c.arguments[0]));
        assert.deepStrictEqual(lines, ['[resolveLocations] schedule=0 step=online']);
      });
    } finally {
      info.mock.restore();
    }
  });

  await t.test('online-only event-level text for a schedule without text of its own: same, and no default address either', async () => {
    const queries = countingSeam();
    await withProfile(mockDefaultLocation, async (id) => {
      const blank: GeminiSchedulePayload = { isMainSchedule: true, eventStartDate: '2026-11-15' };
      const result = await resolveAccountAndLocations(id, [blank], 'Online', { config: ID_CONFIG });
      assert.strictEqual(queries.length, 0);
      assert.strictEqual(result.resolvedScheduleLocations.size, 0);
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'online');
    });
  });

  await t.test('a place as own text is geocoded even when the event-level text is online-only', async () => {
    const queries = countingSeam();
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], 'Online', { config: ID_CONFIG });
      assert.ok(queries.length > 0);
      assert.ok(result.resolvedScheduleLocations.get(0));
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'fb1');
    });
  });

  await t.test('an online-only own text stays online even when the event-level text is a place', async () => {
    const queries = countingSeam();
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(id, [placeSchedule('Online')], 'Pasar Porosjayan', {
        event: { locationKeywords: ['Pasar Porosjayan'] },
        config: ID_CONFIG,
      });
      assert.strictEqual(queries.length, 0);
      assert.strictEqual(result.resolvedScheduleLocations.size, 0);
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'online');
    });
  });

  await t.test('a hybrid text still runs the unchanged ladder', async () => {
    const queries = countingSeam();
    const info = mock.method(console, 'info', () => {});
    try {
      await withProfile(null, async (id) => {
        const result = await resolveAccountAndLocations(id, [placeSchedule('Online di Hotel X')], undefined, { config: ID_CONFIG });
        assert.ok(queries.length > 0);
        assert.ok(result.resolvedScheduleLocations.get(0));
        assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'fb1');
        assert.match(String(info.mock.calls[0].arguments[0]), /^\[resolveLocations\] schedule=0 step=fb1 hint=/);
      });
    } finally {
      info.mock.restore();
    }
  });

  await t.test('kill switch off: an online-only text is still skipped and marked online; a place text is unchanged', async () => {
    const queries = countingSeam();
    await withProfile(null, async (id) => {
      const online = await resolveAccountAndLocations(id, [placeSchedule('Instagram Live')], undefined, { config: OFF_CONFIG });
      assert.strictEqual(queries.length, 0);
      assert.strictEqual(online.resolvedScheduleLocations.size, 0);
      assert.strictEqual(online.resolvedScheduleResolutions.get(0), 'online');

      const place = await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], undefined, { config: OFF_CONFIG });
      assert.strictEqual(queries.length, 1);
      assert.ok(place.resolvedScheduleLocations.get(0));
      assert.strictEqual(place.resolvedScheduleResolutions.size, 0);
    });
  });

  await t.test('a text whose keywords are all online-only is skipped; one place keyword keeps the ladder', async () => {
    const queries = countingSeam();
    await withProfile(mockDefaultLocation, async (id) => {
      const channel = await resolveAccountAndLocations(
        id,
        [{ ...placeSchedule('YouTube Channel Contoh'), locationKeywords: ['YouTube'] }],
        undefined,
        { config: ID_CONFIG }
      );
      assert.strictEqual(queries.length, 0);
      assert.strictEqual(channel.resolvedScheduleLocations.size, 0);
      assert.strictEqual(channel.resolvedScheduleResolutions.get(0), 'online');

      const mixed = await resolveAccountAndLocations(
        id,
        [{ ...placeSchedule('Studio Contoh'), locationKeywords: ['YouTube', 'Yogyakarta'] }],
        undefined,
        { config: ID_CONFIG }
      );
      assert.ok(queries.length > 0);
      assert.ok(mixed.resolvedScheduleLocations.get(0));
    });
  });

  await t.test('a schedule with its own place text is not judged by the online keywords of the event', async () => {
    const queries = countingSeam();
    await withProfile(null, async (id) => {
      const result = await resolveAccountAndLocations(id, [placeSchedule('Pasar Porosjayan')], 'Online', {
        event: { locationKeywords: ['Zoom'] },
        config: ID_CONFIG,
      });
      assert.ok(queries.length > 0);
      assert.ok(result.resolvedScheduleLocations.get(0));
    });
  });

  await t.test('an online schedule spends nothing of a shared GeocodeSession', async () => {
    countingSeam();
    const session = createGeocodeSession({ budget: 5 });
    const spend = mock.method(session, 'spend');
    await withProfile(null, async (id) => {
      await resolveAccountAndLocations(id, [placeSchedule('Google Meet'), placeSchedule('YouTube Live Streaming')], undefined, { config: ID_CONFIG, session });
    });
    assert.strictEqual(spend.mock.callCount(), 0);
    assert.strictEqual(session.spent, 0);
  });

  // ---- Story 11.19: the account default location is inherited only from a confirmed organizer or venue deciding account ----
  type Kind = 'ORGANIZER_VENUE_EVENT' | 'PERSONAL' | 'CURATOR_GUIDE' | null;
  type Status = 'CONFIRMED' | 'AWAITING_APPROVAL' | null;
  const orgDefault: LocationDetails = {
    coordinates: { latitude: -7.8, longitude: 110.37 },
    formattedAddress: 'Venue Road 1, Yogyakarta',
    placeName: 'Venue Hall',
    countryCode: 'id',
  };
  const noText: GeminiSchedulePayload = { isMainSchedule: true, eventStartDate: '2026-11-15' };
  const createdProfileIds: string[] = [];
  const createdPostIds: string[] = [];

  async function makeAccount(accountType: Kind, accountTypeStatus: Status, defaultLocation: LocationDetails | null = orgDefault) {
    const [row] = await db
      .insert(socialMediaAccountProfiles)
      .values({
        accountId: 'platform-acc-i-' + Math.random().toString(36).slice(2),
        platform: 'instagram',
        displayName: 'I',
        username: 'i_' + Math.random().toString(36).slice(2),
        accountType,
        accountTypeStatus,
        ...(defaultLocation ? { defaultLocation } : {}),
      })
      .returning();
    createdProfileIds.push(row.id);
    return row;
  }

  async function makePostWithPublisher(postsAccountId: string, publisherId?: string) {
    const [post] = await db
      .insert(posts)
      .values({
        accountId: postsAccountId,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/inh-' + Math.random().toString(36).slice(2),
        publishedAt: new Date('2026-01-01T00:00:00Z'),
      })
      .returning();
    createdPostIds.push(post.id);
    if (publisherId) await db.insert(postAccountAssociations).values({ postId: post.id, accountId: publisherId, role: 'PUBLISHER' });
    return post;
  }

  t.after(async () => {
    if (createdPostIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, createdPostIds));
      await db.delete(posts).where(inArray(posts.id, createdPostIds));
    }
    if (createdProfileIds.length > 0) await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, createdProfileIds));
  });

  const MATRIX: Array<[Kind, Status, boolean]> = [
    ['ORGANIZER_VENUE_EVENT', 'CONFIRMED', true],
    ['ORGANIZER_VENUE_EVENT', 'AWAITING_APPROVAL', false],
    ['ORGANIZER_VENUE_EVENT', null, false],
    ['CURATOR_GUIDE', 'CONFIRMED', false],
    ['CURATOR_GUIDE', 'AWAITING_APPROVAL', false],
    ['PERSONAL', 'CONFIRMED', false],
    ['PERSONAL', 'AWAITING_APPROVAL', false],
    [null, null, false],
  ];
  for (const [kind, status, inherits] of MATRIX) {
    for (const keywordGeocoding of [true, false]) {
      await t.test(`no text, ${kind}/${status}, kill switch ${keywordGeocoding ? 'on' : 'off'}: ${inherits ? 'inherits the stored default, marked account_default, no lookup' : 'no pin, no mark, no lookup'}`, async () => {
        const queries = countingSeam();
        const session = createGeocodeSession({ budget: 5 });
        const info = mock.method(console, 'info', () => {});
        try {
          const account = await makeAccount(kind, status);
          const result = await resolveAccountAndLocations(account.id, [noText], undefined, {
            config: { keywordGeocoding, defaultCountryCode: 'ID' },
            session,
          });
          assert.strictEqual(queries.length, 0);
          assert.strictEqual(session.spent, 0);
          const lines = info.mock.calls.map((c) => String(c.arguments[0]));
          if (inherits) {
            assert.deepStrictEqual(result.resolvedScheduleLocations.get(0), orgDefault);
            assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'account_default');
            assert.deepStrictEqual(result.inheritedDefaultLocation, orgDefault);
            assert.deepStrictEqual(lines, ['[resolveLocations] schedule=0 step=account_default']);
          } else {
            assert.strictEqual(result.resolvedScheduleLocations.size, 0);
            assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
            assert.strictEqual(result.inheritedDefaultLocation, undefined);
            assert.deepStrictEqual(lines, []);
          }
          // The default stays available for the timezone tier and the inference backfill only for a confirmed organizer.
          assert.deepStrictEqual(result.defaultLocation, inherits ? orgDefault : undefined);
        } finally {
          info.mock.restore();
        }
      });
    }
  }

  await t.test('a confirmed organizer whose default has no coordinates inherits nothing', async () => {
    const queries = countingSeam();
    const account = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED', { formattedAddress: 'Somewhere' } as LocationDetails);
    const result = await resolveAccountAndLocations(account.id, [noText], undefined, { config: ID_CONFIG });
    assert.strictEqual(queries.length, 0);
    assert.strictEqual(result.resolvedScheduleLocations.size, 0);
    assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
    assert.strictEqual(result.inheritedDefaultLocation, undefined);
  });

  await t.test('a confirmed organizer without any default inherits nothing', async () => {
    const account = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED', null);
    const result = await resolveAccountAndLocations(account.id, [noText], undefined, { config: ID_CONFIG });
    assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
    assert.strictEqual(result.inheritedDefaultLocation, undefined);
  });

  for (const [kind, status] of MATRIX) {
    await t.test(`own text on ${kind}/${status}: the ladder runs unchanged`, async () => {
      const queries = countingSeam();
      const account = await makeAccount(kind, status);
      const result = await resolveAccountAndLocations(account.id, [placeSchedule('Pasar Porosjayan')], undefined, { config: ID_CONFIG });
      assert.ok(queries.length > 0);
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'fb1');
      assert.notStrictEqual(result.resolvedScheduleResolutions.get(0), 'account_default');
    });

    await t.test(`event-level text on ${kind}/${status}: the ladder runs unchanged`, async () => {
      const queries = countingSeam();
      const account = await makeAccount(kind, status);
      const result = await resolveAccountAndLocations(account.id, [noText], 'Pasar Porosjayan', { config: ID_CONFIG });
      assert.ok(queries.length > 0);
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'fb1');
    });
  }

  await t.test('an online-only text on an organizer account is online and never inherits (11.9 wins)', async () => {
    const queries = countingSeam();
    const account = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    for (const [schedules, eventText] of [[[placeSchedule('Zoom Meeting')], undefined], [[noText], 'Online']] as const) {
      const result = await resolveAccountAndLocations(account.id, [...schedules], eventText, { config: ID_CONFIG });
      assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'online');
      assert.strictEqual(result.resolvedScheduleLocations.size, 0);
    }
    assert.strictEqual(queries.length, 0);
  });

  await t.test('kill switch off with own text on an organizer: the plain lookup, nothing recorded, no inheritance', async () => {
    const queries = countingSeam();
    const account = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const result = await resolveAccountAndLocations(account.id, [placeSchedule('Pasar Porosjayan')], undefined, {
      config: { keywordGeocoding: false, defaultCountryCode: 'ID' },
    });
    assert.deepStrictEqual(queries.map((q: any) => q.address), ['Pasar Porosjayan']);
    assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
  });

  await t.test('only the schedules without text inherit; a schedule with text keeps its ladder result', async () => {
    countingSeam();
    const account = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const result = await resolveAccountAndLocations(account.id, [placeSchedule('Pasar Porosjayan'), noText], undefined, { config: ID_CONFIG });
    assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'fb1');
    assert.strictEqual(result.resolvedScheduleResolutions.get(1), 'account_default');
    assert.deepStrictEqual(result.resolvedScheduleLocations.get(1), orgDefault);
  });

  await t.test('with a postId, a PUBLISHER for another account decides: an organizer publisher on a curator post inherits its default', async () => {
    const queries = countingSeam();
    const curator = await makeAccount('CURATOR_GUIDE', 'CONFIRMED', { ...orgDefault, formattedAddress: 'Curator Home' });
    const organizer = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const post = await makePostWithPublisher(curator.id, organizer.id);
    const result = await resolveAccountAndLocations(curator.id, [noText], undefined, { config: ID_CONFIG, postId: post.id });
    assert.strictEqual(queries.length, 0);
    assert.deepStrictEqual(result.inheritedDefaultLocation, orgDefault);
    assert.deepStrictEqual(result.resolvedScheduleLocations.get(0), orgDefault);
    assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'account_default');
    // The timezone/backfill default is the posts.account_id profile's only when that profile is a confirmed organizer: a curator's is not used.
    assert.strictEqual(result.defaultLocation, undefined);
  });

  await t.test('with a postId, a curator PUBLISHER on an organizer post: no pin', async () => {
    countingSeam();
    const organizer = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const curator = await makeAccount('CURATOR_GUIDE', 'CONFIRMED');
    const post = await makePostWithPublisher(organizer.id, curator.id);
    const result = await resolveAccountAndLocations(organizer.id, [noText], undefined, { config: ID_CONFIG, postId: post.id });
    assert.strictEqual(result.resolvedScheduleLocations.size, 0);
    assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
    assert.strictEqual(result.inheritedDefaultLocation, undefined);
  });

  await t.test('a postId with no PUBLISHER row: the accountId profile decides', async () => {
    countingSeam();
    const organizer = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const post = await makePostWithPublisher(organizer.id);
    const result = await resolveAccountAndLocations(organizer.id, [noText], undefined, { config: ID_CONFIG, postId: post.id });
    assert.strictEqual(result.resolvedScheduleResolutions.get(0), 'account_default');
  });

  await t.test('no postId option: the accountId profile decides even when the post has a publisher', async () => {
    countingSeam();
    const curator = await makeAccount('CURATOR_GUIDE', 'CONFIRMED');
    const organizer = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    await makePostWithPublisher(curator.id, organizer.id);
    const result = await resolveAccountAndLocations(curator.id, [noText], undefined, { config: ID_CONFIG });
    assert.strictEqual(result.resolvedScheduleResolutions.size, 0);
  });

  // ---- Owner decision 2026-12-23: the account default is a proximity point and a timezone tier only for a confirmed organizer ----
  for (const [kind, status, eligible] of MATRIX) {
    await t.test(`bias: ${kind}/${status} ${eligible ? 'passes its default as the proximity point' : 'passes no proximity and returns no default'}`, async () => {
      const queries = countingSeam();
      const account = await makeAccount(kind, status);
      const result = await resolveAccountAndLocations(account.id, [placeSchedule('Made Up Hall')], undefined, { config: NO_HINT_CONFIG });
      if (eligible) {
        assert.deepStrictEqual(queries[0].proximity, orgDefault.coordinates);
        assert.deepStrictEqual(result.defaultLocation, orgDefault);
      } else {
        assert.ok(queries.length > 0);
        assert.ok(queries.every((q) => !('proximity' in q)));
        assert.strictEqual(result.defaultLocation, undefined);
      }
    });
  }

  await t.test('bias with a postId follows the deciding account: an organizer publisher on a curator post biases, a curator publisher on an organizer post does not', async () => {
    const queries = countingSeam();
    const curator = await makeAccount('CURATOR_GUIDE', 'CONFIRMED', { ...orgDefault, formattedAddress: 'Curator Home' });
    const organizer = await makeAccount('ORGANIZER_VENUE_EVENT', 'CONFIRMED');
    const curatorPost = await makePostWithPublisher(curator.id, organizer.id);
    await resolveAccountAndLocations(curator.id, [placeSchedule('Made Up Hall')], undefined, { config: NO_HINT_CONFIG, postId: curatorPost.id });
    assert.deepStrictEqual(queries[0].proximity, orgDefault.coordinates);

    queries.length = 0;
    const organizerPost = await makePostWithPublisher(organizer.id, curator.id);
    await resolveAccountAndLocations(organizer.id, [placeSchedule('Made Up Hall')], undefined, { config: NO_HINT_CONFIG, postId: organizerPost.id });
    assert.ok(queries.every((q) => !('proximity' in q)));
  });
});
