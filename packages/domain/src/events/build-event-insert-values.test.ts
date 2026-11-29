import { test } from 'node:test';
import assert from 'node:assert';
import { buildEventInsertValues } from './build-event-insert-values.js';
import { ExtractedEventMessage } from './types.js';
import { transformGeminiResponseToEventInfo } from './transform-gemini-response-to-event-info.js';
import { EventType, EventCategory } from '@festgrid/shared-types';

test('buildEventInsertValues - maps fields correctly', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-1',
    sourceSocialMediaAccountId: 'account-1',
    eventName: 'Summer Jam',
    types: [EventType.FESTIVAL],
    categories: [EventCategory.MUSIC],
    confidenceScore: 0.95,
    location: 'Central Park',
    organizerName: 'Organizer A',
    contactInfo: 'organizer@example.com',
    description: 'A great music festival',
    schedules: [
      {
        isMainSchedule: true,
        eventStartDate: '2026-08-15',
        eventEndDate: '2026-08-16',
        eventStartTime: '12:00:00',
        eventEndTime: '22:00:00',
        title: 'Day 1',
        performers: ['Band A', 'Artist B'],
        location: 'Main Stage',
        ticketPrice: '$50',
        locationDetails: {
          coordinates: {
            latitude: 40.785091,
            longitude: -73.968285,
          },
          placeName: 'Central Park Main Stage',
        },
        timezone: 'America/New_York',
        timezoneStatus: 'RESOLVED',
      },
    ],
  };

  const result = buildEventInsertValues(message, null);

  assert.deepStrictEqual(result.event, {
    postId: 'post-1',
    sourceSocialMediaAccountId: 'account-1',
    eventName: 'Summer Jam',
    types: ['FESTIVAL'],
    categories: ['MUSIC'],
    location: 'Central Park',
    locationKeywords: null,
    organizerName: 'Organizer A',
    contactInfo: 'organizer@example.com',
    hasPrivateContact: false,
    description: 'A great music festival',
    confidenceScore: 0.95,
    links: null,
    extractionOrdinal: undefined,
  });

  assert.strictEqual(result.schedules.length, 1);
  assert.deepStrictEqual(result.schedules[0], {
    isMainSchedule: true,
    eventStartDate: '2026-08-15',
    eventEndDate: '2026-08-16',
    eventStartTime: '12:00:00',
    eventEndTime: '22:00:00',
    title: 'Day 1',
    performers: ['Band A', 'Artist B'],
    location: 'Main Stage',
    locationKeywords: null,
    ticketPrice: '$50',
    locationDetails: {
      coordinates: {
        latitude: 40.785091,
        longitude: -73.968285,
      },
      placeName: 'Central Park Main Stage',
    },
    locationResolution: null,
    latitude: 40.785091,
    longitude: -73.968285,
    timezone: 'America/New_York',
    timezoneStatus: 'RESOLVED',
    applicableDaysOfWeek: null,
  });
});

test('buildEventInsertValues - applies placeholder when location is absent', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-2',
    sourceSocialMediaAccountId: 'account-2',
    eventName: 'Virtual Meetup',
    types: [EventType.GATHERING],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.8,
    schedules: [],
  };

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.event.location, 'Location not specified');
  assert.strictEqual(result.event.hasPrivateContact, false);
  assert.deepStrictEqual(result.schedules, []);
  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - maps hasPrivateContact: true through explicitly', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-4',
    sourceSocialMediaAccountId: 'account-4',
    eventName: 'Private Contact Event',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.7,
    hasPrivateContact: true,
    schedules: [],
  };

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.event.hasPrivateContact, true);
  assert.strictEqual(result.event.contactInfo, null);
  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - passes links through when present on the message', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-5',
    sourceSocialMediaAccountId: 'account-5',
    eventName: 'Event With Links',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.6,
    schedules: [],
    links: [{ url: 'https://example.com/tickets', label: 'Tickets' }],
  };

  const result = buildEventInsertValues(message, null);
  assert.deepStrictEqual(result.event.links, [{ url: 'https://example.com/tickets', label: 'Tickets' }]);
  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - defaults links to null when absent on the message', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-6',
    sourceSocialMediaAccountId: 'account-6',
    eventName: 'Event Without Links',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.6,
    schedules: [],
  };

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.event.links, null);
  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - handles absent coordinates and timezone fields', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-3',
    sourceSocialMediaAccountId: 'account-3',
    eventName: 'Mysterious Event',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.5,
    schedules: [
      {
        isMainSchedule: true,
        eventStartDate: '2026-09-01',
      },
    ],
  };

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.schedules[0].latitude, null);
  assert.strictEqual(result.schedules[0].longitude, null);
  assert.strictEqual(result.schedules[0].timezone, null);
  assert.strictEqual(result.schedules[0].timezoneStatus, null);
});

// Story 0.36 AC5 — isMainSchedule normalization, so `schedules` never has more than one
// isMainSchedule: true entry before it reaches the DB insert (which now enforces exactly
// that via the idx_schedules_one_main_per_event partial unique index).
function messageWithSchedules(schedules: ExtractedEventMessage['schedules']): ExtractedEventMessage {
  return {
    postId: 'post-main-schedule',
    sourceSocialMediaAccountId: 'account-main-schedule',
    eventName: 'Multi-Day Event',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    schedules,
  };
}

test('buildEventInsertValues - isMainSchedule normalization: exactly one true stays unchanged', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: false, eventStartDate: '2026-09-01' },
    { isMainSchedule: true, eventStartDate: '2026-09-02' },
    { isMainSchedule: false, eventStartDate: '2026-09-03' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [false, true, false]);
});

test('buildEventInsertValues - isMainSchedule normalization: multiple true keeps only the first', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: true, eventStartDate: '2026-09-01' },
    { isMainSchedule: true, eventStartDate: '2026-09-02' },
    { isMainSchedule: true, eventStartDate: '2026-09-03' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [true, false, false]);
});

test('buildEventInsertValues - isMainSchedule normalization: zero true promotes the chronologically-earliest by date', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: false, eventStartDate: '2026-09-03' },
    { isMainSchedule: false, eventStartDate: '2026-09-01' },
    { isMainSchedule: false, eventStartDate: '2026-09-02' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [false, true, false]);
});

test('buildEventInsertValues - isMainSchedule normalization: zero true with a same-date tiebreak by start time', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '20:00:00' },
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '10:00:00' },
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '15:00:00' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [false, true, false]);
});

test('buildEventInsertValues - isMainSchedule normalization: zero true, all dates/times equal, first array entry wins (stable)', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '10:00:00' },
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '10:00:00' },
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '10:00:00' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [true, false, false]);
});

test('buildEventInsertValues - isMainSchedule normalization: zero true, missing start times sort last (nulls last)', () => {
  const result = buildEventInsertValues(messageWithSchedules([
    { isMainSchedule: false, eventStartDate: '2026-09-01' },
    { isMainSchedule: false, eventStartDate: '2026-09-01', eventStartTime: '09:00:00' },
  ]), null);

  assert.deepStrictEqual(result.schedules.map((s) => s.isMainSchedule), [false, true]);
});

// Story 3.7g — platform-prefixed event slug construction (AD-16 Rules 1/3/4). The base slug is
// `{platformSlug}_{postType}_{platformPostId}`, built only when the source post is fully
// resolvable; every other case must omit the `slug` key so Drizzle's own `events.slug`
// `$defaultFn` (legacy hex) fires unchanged (AC2).
function messageForSlugTests(): ExtractedEventMessage {
  return {
    postId: 'post-slug',
    sourceSocialMediaAccountId: 'account-slug',
    eventName: 'Slug Test Event',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    schedules: [],
  };
}

test('buildEventInsertValues - builds the platform-prefixed slug when the source post is fully resolvable', () => {
  const result = buildEventInsertValues(messageForSlugTests(), {
    platform: 'instagram',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'p',
  });

  assert.strictEqual(result.event.slug, 'ig_p_Cx9uWttkSN');
});

test('buildEventInsertValues - carries platformPostType verbatim (e.g. "reel"), never normalized', () => {
  const result = buildEventInsertValues(messageForSlugTests(), {
    platform: 'instagram',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'reel',
  });

  assert.strictEqual(result.event.slug, 'ig_reel_Cx9uWttkSN');
});

test('buildEventInsertValues - omits slug when platformPostId is null (unparseable at scrape time)', () => {
  const result = buildEventInsertValues(messageForSlugTests(), {
    platform: 'instagram',
    platformPostId: null,
    platformPostType: 'p',
  });

  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - omits slug when sourcePost is null (post row not found)', () => {
  const result = buildEventInsertValues(messageForSlugTests(), null);

  assert.strictEqual('slug' in result.event, false);
});

test('buildEventInsertValues - omits slug when the platform does not resolve via getPlatformSlug(), never guessing', () => {
  const result = buildEventInsertValues(messageForSlugTests(), {
    platform: 'tiktok',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'p',
  });

  assert.strictEqual('slug' in result.event, false);
});

// Story 3.6t — extractionOrdinal passthrough, the `~{ordinal}` slug suffix, conditional
// detailLevel, and applicableDaysOfWeek mapping.

test('buildEventInsertValues - extractionOrdinal is passed through unchanged onto event.extractionOrdinal, including undefined', () => {
  const messageWithOrdinal: ExtractedEventMessage = { ...messageForSlugTests(), extractionOrdinal: 2 };
  const resultWithOrdinal = buildEventInsertValues(messageWithOrdinal, null);
  assert.strictEqual(resultWithOrdinal.event.extractionOrdinal, 2);

  const messageWithoutOrdinal = messageForSlugTests();
  const resultWithoutOrdinal = buildEventInsertValues(messageWithoutOrdinal, null);
  assert.strictEqual(resultWithoutOrdinal.event.extractionOrdinal, undefined);
});

test('buildEventInsertValues - ordinal 0 with a resolvable sourcePost produces no ~ suffix', () => {
  const message: ExtractedEventMessage = { ...messageForSlugTests(), extractionOrdinal: 0 };
  const result = buildEventInsertValues(message, {
    platform: 'instagram',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'p',
  });

  assert.strictEqual(result.event.slug, 'ig_p_Cx9uWttkSN');
});

test('buildEventInsertValues - ordinal 2 with a resolvable sourcePost appends the ~2 suffix', () => {
  const message: ExtractedEventMessage = { ...messageForSlugTests(), extractionOrdinal: 2 };
  const result = buildEventInsertValues(message, {
    platform: 'instagram',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'p',
  });

  assert.strictEqual(result.event.slug, 'ig_p_Cx9uWttkSN~2');
});

test('buildEventInsertValues - ordinal undefined/0 with no resolvable sourcePost still omits the slug key entirely', () => {
  const messageOrdinalUndefined = messageForSlugTests();
  const resultUndefined = buildEventInsertValues(messageOrdinalUndefined, null);
  assert.strictEqual('slug' in resultUndefined.event, false);

  const messageOrdinalZero: ExtractedEventMessage = { ...messageForSlugTests(), extractionOrdinal: 0 };
  const resultZero = buildEventInsertValues(messageOrdinalZero, null);
  assert.strictEqual('slug' in resultZero.event, false);

  // Also confirm the suffix never fires on top of the legacy-hex fallback path when the
  // platform itself fails to resolve (sourcePost non-null but getPlatformSlug() returns falsy).
  const messageOrdinalTwo: ExtractedEventMessage = { ...messageForSlugTests(), extractionOrdinal: 2 };
  const resultUnresolvedPlatform = buildEventInsertValues(messageOrdinalTwo, {
    platform: 'tiktok',
    platformPostId: 'Cx9uWttkSN',
    platformPostType: 'p',
  });
  assert.strictEqual('slug' in resultUnresolvedPlatform.event, false);
});

test('buildEventInsertValues - detailLevel "stub" passed through onto event.detailLevel', () => {
  const result = buildEventInsertValues(messageForSlugTests(), null, 'stub');
  assert.strictEqual(result.event.detailLevel, 'stub');
});

test('buildEventInsertValues - detailLevel omitted leaves the key physically absent so the DB default fires', () => {
  const result = buildEventInsertValues(messageForSlugTests(), null);
  assert.strictEqual('detailLevel' in result.event, false);
});

test('buildEventInsertValues - a schedule with applicableDaysOfWeek set is passed through onto the result', () => {
  const message = messageWithSchedules([
    { isMainSchedule: true, eventStartDate: '2026-09-01', applicableDaysOfWeek: ['SAT', 'SUN'] },
  ]);
  const result = buildEventInsertValues(message, null);
  assert.deepStrictEqual(result.schedules[0].applicableDaysOfWeek, ['SAT', 'SUN']);
});

test('buildEventInsertValues - a schedule with applicableDaysOfWeek absent defaults to null', () => {
  const message = messageWithSchedules([{ isMainSchedule: true, eventStartDate: '2026-09-01' }]);
  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.schedules[0].applicableDaysOfWeek, null);
});

test('buildEventInsertValues - stores an overnight schedule with no end date as ending the next day', () => {
  const base = { isMainSchedule: true, eventStartDate: '2026-10-19', eventStartTime: '21:00:00', eventEndTime: '02:00:00' };
  const message: ExtractedEventMessage = {
    postId: 'post-1',
    sourceSocialMediaAccountId: 'account-1',
    eventName: 'Late Night Set',
    types: [EventType.FESTIVAL],
    categories: [EventCategory.MUSIC],
    confidenceScore: 0.9,
    schedules: [
      base,
      { ...base, isMainSchedule: false, eventStartTime: '19:00:00', eventEndTime: '22:00:00' },
      { ...base, isMainSchedule: false, eventEndDate: '2026-10-21' },
    ],
  };

  const { schedules } = buildEventInsertValues(message, null);

  assert.deepStrictEqual(
    schedules.map((s) => s.eventEndDate),
    ['2026-10-20', null, '2026-10-21']
  );
});

test('buildEventInsertValues - carries locationKeywords for the event and each schedule, null when absent', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-kw',
    sourceSocialMediaAccountId: 'account-kw',
    eventName: 'Bus Samsat Keliling',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    location: 'Kabupaten Sleman',
    locationKeywords: ['Sleman'],
    schedules: [
      { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Pasar Porosjayan', locationKeywords: ['Pasar Porosjayan', 'Gamping', 'Sleman'] },
      { isMainSchedule: false, eventStartDate: '2026-11-07', location: 'Kalurahan Caturtunggal' },
    ],
  };

  const result = buildEventInsertValues(message, null);

  assert.deepStrictEqual(result.event.locationKeywords, ['Sleman']);
  assert.deepStrictEqual(result.schedules[0].locationKeywords, ['Pasar Porosjayan', 'Gamping', 'Sleman']);
  assert.strictEqual(result.schedules[1].locationKeywords, null);
});

test('buildEventInsertValues - normalizes locationKeywords of a message no normalizer touched, one shape for none', () => {
  const message: ExtractedEventMessage = {
    postId: 'post-kw2',
    sourceSocialMediaAccountId: 'account-kw2',
    eventName: 'Raw Message',
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    location: 'Sleman',
    locationKeywords: [' Sleman ', 'sleman', 'Berbagai lokasi'],
    schedules: [
      { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Hall', locationKeywords: [] },
      { isMainSchedule: false, eventStartDate: '2026-11-03', location: 'Hall', locationKeywords: ['TBA'] },
    ],
  };
  const result = buildEventInsertValues(message, null);
  assert.deepStrictEqual(result.event.locationKeywords, ['Sleman']);
  assert.strictEqual(result.schedules[0].locationKeywords, null, 'an empty array is stored as null');
  assert.strictEqual(result.schedules[1].locationKeywords, null);
});

test('buildEventInsertValues - maps locationResolution onto the schedule, null when no lookup was attempted', () => {
  const message = {
    postId: 'post-1',
    sourceSocialMediaAccountId: 'acc-1',
    eventName: 'Resolution Event',
    types: [],
    categories: [],
    confidenceScore: 0.9,
    schedules: [
      { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Hall A', locationResolution: 'kw2' as const },
      { isMainSchedule: false, eventStartDate: '2026-11-03' },
    ],
  } as unknown as Parameters<typeof buildEventInsertValues>[0];
  const { schedules } = buildEventInsertValues(message, null);
  assert.strictEqual(schedules[0].locationResolution, 'kw2');
  assert.strictEqual(schedules[1].locationResolution, null);
});

test('an online resolution travels from the transform to the insert values, with no location details', () => {
  const message = transformGeminiResponseToEventInfo(
    {
      eventName: 'Fun Run Daring',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Zoom Meeting' }],
      confidenceScore: 0.9,
    } as Parameters<typeof transformGeminiResponseToEventInfo>[0],
    {
      postId: 'post-1',
      sourceSocialMediaAccountId: 'acc-1',
      resolvedScheduleLocations: new Map(),
      resolvedScheduleResolutions: new Map([[0, 'online' as const]]),
    }
  );
  const { schedules } = buildEventInsertValues(message, null);
  assert.strictEqual(schedules[0].locationResolution, 'online');
  assert.strictEqual(schedules[0].locationDetails ?? null, null);
});

function dotTimeMessage(schedules: Array<Partial<NonNullable<ExtractedEventMessage['schedules']>[number]>>): ExtractedEventMessage {
  return {
    postId: 'post-dot',
    sourceSocialMediaAccountId: 'account-1',
    eventName: 'Malam Musik',
    types: [EventType.FESTIVAL],
    categories: [EventCategory.MUSIC],
    location: 'Jakarta',
    schedules: schedules.map((s) => ({
      isMainSchedule: true,
      eventStartDate: '2026-11-20',
      ...s,
    })) as NonNullable<ExtractedEventMessage['schedules']>,
  } as ExtractedEventMessage;
}

test('buildEventInsertValues - dot-separated times are stored as valid HH:MM:SS', () => {
  const { schedules } = buildEventInsertValues(
    dotTimeMessage([{ eventStartTime: '20.10:00', eventEndTime: '22.00' }]),
    null
  );
  assert.strictEqual(schedules[0].eventStartTime, '20:10:00');
  assert.strictEqual(schedules[0].eventEndTime, '22:00:00');
});

test('buildEventInsertValues - an overnight pair written with dots still gets the next-day end date', () => {
  const { schedules } = buildEventInsertValues(
    dotTimeMessage([{ eventStartTime: '21.00', eventEndTime: '02.00' }]),
    null
  );
  assert.strictEqual(schedules[0].eventStartTime, '21:00:00');
  assert.strictEqual(schedules[0].eventEndTime, '02:00:00');
  assert.strictEqual(schedules[0].eventEndDate, '2026-11-21');
});

test('buildEventInsertValues - an unparseable time becomes null and the rest of the schedule survives', () => {
  const { schedules } = buildEventInsertValues(
    dotTimeMessage([{ eventStartTime: '20:00 - 22:00', eventEndTime: 'selesai', title: 'Day 1', location: 'Hall A' }]),
    null
  );
  assert.strictEqual(schedules[0].eventStartTime, null);
  assert.strictEqual(schedules[0].eventEndTime, null);
  assert.strictEqual(schedules[0].eventEndDate, null);
  assert.strictEqual(schedules[0].title, 'Day 1');
  assert.strictEqual(schedules[0].location, 'Hall A');
  assert.strictEqual(schedules[0].eventStartDate, '2026-11-20');
});

test('buildEventInsertValues - main-schedule promotion orders by the normalized start time', () => {
  const { schedules } = buildEventInsertValues(
    dotTimeMessage([
      { isMainSchedule: false, eventStartTime: '20.00' },
      { isMainSchedule: false, eventStartTime: '9.30' },
    ]),
    null
  );
  assert.deepStrictEqual(schedules.map((s) => s.isMainSchedule), [false, true]);
});

test('buildEventInsertValues - an account_default resolution from the transform reaches the schedule insert values (Story 11.19)', () => {
  const inherited = { coordinates: { latitude: -7.7, longitude: 110.4 }, formattedAddress: 'Venue Street 1' };
  const message = transformGeminiResponseToEventInfo(
    {
      eventName: 'No Place Named',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15' }],
      confidenceScore: 0.9,
    },
    {
      postId: 'post-ad',
      sourceSocialMediaAccountId: 'account-ad',
      inheritedDefaultLocation: inherited,
      resolvedScheduleLocations: new Map([[0, inherited]]),
      resolvedScheduleResolutions: new Map([[0, 'account_default' as const]]),
    }
  );

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.event.location, 'Venue Street 1');
  assert.strictEqual(result.schedules[0].locationResolution, 'account_default');
  assert.deepStrictEqual(result.schedules[0].locationDetails, inherited);
});

test('buildEventInsertValues - a post without a place on a non-qualifying account stores the placeholder and no pin (Story 11.19)', () => {
  const message = transformGeminiResponseToEventInfo(
    {
      eventName: 'No Place Named',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15' }],
      confidenceScore: 0.9,
    },
    {
      postId: 'post-ad2',
      sourceSocialMediaAccountId: 'account-ad2',
      resolvedScheduleLocations: new Map(),
    }
  );

  const result = buildEventInsertValues(message, null);
  assert.strictEqual(result.event.location, 'Location not specified');
  assert.strictEqual(result.schedules[0].locationResolution, null);
  assert.ok(!result.schedules[0].locationDetails);
});
