import test from 'node:test';
import { randomUUID } from 'node:crypto';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, postAccountAssociations } from '@festgrid/database';
import type { LocationDetails } from '@festgrid/shared-types';
import type { GeminiEventPayload } from '@festgrid/domain';
import { buildEventInsertValues } from '@festgrid/domain/events';
import { buildExtractedEventMessage } from './build-extracted-event-message.js';
import { resolveLocationSeam, setResolveLocationSeam } from './resolve-account-and-locations.js';

// Story 11.9, AC 5: the normal path and the re-extract Apply both go through `buildExtractedEventMessage`, so one test here covers both.
test('buildExtractedEventMessage carries locationResolution "online" and no locationDetails for an online-only schedule', async (t) => {
  const original = resolveLocationSeam;
  let lookups = 0;
  setResolveLocationSeam(async () => {
    lookups++;
    throw new Error('the geocoder must not be called for an online-only text');
  });
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'platform-acc-msg-' + Math.random().toString(36).slice(2),
      platform: 'instagram',
      displayName: 'Online Fest Account',
      username: 'online_fest_' + Math.random().toString(36).slice(2),
    })
    .returning();
  t.after(async () => {
    setResolveLocationSeam(original);
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const event = {
    eventName: 'Fun Run Daring',
    types: ['OTHER'],
    categories: ['OTHER'],
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15', location: 'Zoom Meeting' }],
    confidenceScore: 0.9,
  } as GeminiEventPayload;

  const { eventMessage } = await buildExtractedEventMessage(event, {
    postId: randomUUID(),
    accountId: profile.id,
    subscriberUserIds: [],
    sourcePostText: 'invented caption',
  });

  assert.strictEqual(lookups, 0);
  const schedule = eventMessage.schedules[0];
  assert.strictEqual(schedule.locationResolution, 'online');
  assert.ok(!schedule.locationDetails);

  const { schedules } = buildEventInsertValues(eventMessage, null);
  assert.strictEqual(schedules[0].locationResolution, 'online');
  assert.ok(!schedules[0].locationDetails);
});

// Story 11.19, AC 6 and 7: the decision is made once, in resolveAccountAndLocations, reached through buildExtractedEventMessage
// (processAiJob, the re-extract Apply and the stepped path all call it).
test('buildExtractedEventMessage inherits the account default only for a confirmed organizer or venue (Story 11.19)', async (t) => {
  const original = resolveLocationSeam;
  let lookups = 0;
  setResolveLocationSeam(async () => {
    lookups++;
    throw new Error('the geocoder must not be called for an inherited default');
  });
  const defaultLocation: LocationDetails = {
    coordinates: { latitude: -7.8, longitude: 110.37 },
    formattedAddress: 'Venue Road 1, Yogyakarta',
    placeName: 'Venue Hall',
  };
  const profileIds: string[] = [];
  const postIds: string[] = [];
  async function makeProfile(accountType: 'ORGANIZER_VENUE_EVENT' | 'CURATOR_GUIDE') {
    const [row] = await db
      .insert(socialMediaAccountProfiles)
      .values({
        accountId: 'platform-acc-inh-' + Math.random().toString(36).slice(2),
        platform: 'instagram',
        displayName: 'Inherit Account',
        username: 'inherit_' + Math.random().toString(36).slice(2),
        accountType,
        accountTypeStatus: 'CONFIRMED',
        defaultLocation,
      })
      .returning();
    profileIds.push(row.id);
    return row;
  }
  t.after(async () => {
    setResolveLocationSeam(original);
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, profileIds));
  });

  const event = {
    eventName: 'Pasar Malam',
    types: ['OTHER'],
    categories: ['OTHER'],
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15' }],
    confidenceScore: 0.9,
  } as GeminiEventPayload;

  await t.test('organizer account: pin, account_default and the default address as event-level text', async () => {
    const organizer = await makeProfile('ORGANIZER_VENUE_EVENT');
    const { eventMessage, defaultLocation: returnedDefault } = await buildExtractedEventMessage(event, {
      postId: randomUUID(),
      accountId: organizer.id,
      subscriberUserIds: [],
    });
    const schedule = eventMessage.schedules[0];
    assert.strictEqual(schedule.locationResolution, 'account_default');
    assert.deepStrictEqual(schedule.locationDetails, defaultLocation);
    assert.strictEqual(eventMessage.location, 'Venue Road 1, Yogyakarta');
    assert.deepStrictEqual(returnedDefault, defaultLocation); // still returned for the inference backfill
    assert.strictEqual(buildEventInsertValues(eventMessage, null).schedules[0].locationResolution, 'account_default');
    assert.strictEqual(lookups, 0);
  });

  await t.test('curator account: no pin, no resolution, no event-level text (the placeholder is stored)', async () => {
    const curator = await makeProfile('CURATOR_GUIDE');
    const { eventMessage, defaultLocation: returnedDefault } = await buildExtractedEventMessage(event, {
      postId: randomUUID(),
      accountId: curator.id,
      subscriberUserIds: [],
    });
    const schedule = eventMessage.schedules[0];
    assert.ok(!schedule.locationDetails);
    assert.ok(!schedule.locationResolution);
    assert.strictEqual(eventMessage.location, undefined);
    assert.strictEqual(returnedDefault, undefined); // a curator's stored default is not used (owner decision 2026-12-23)
    const inserted = buildEventInsertValues(eventMessage, null);
    assert.strictEqual(inserted.event.location, 'Location not specified');
    assert.strictEqual(inserted.schedules[0].locationResolution, null);
    assert.strictEqual(lookups, 0);
  });

  await t.test('the post PUBLISHER decides: passing the real postId makes an organizer publisher lend its default to a curator-attributed post', async () => {
    const curator = await makeProfile('CURATOR_GUIDE');
    const organizer = await makeProfile('ORGANIZER_VENUE_EVENT');
    const [post] = await db
      .insert(posts)
      .values({
        accountId: curator.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/msg-' + Math.random().toString(36).slice(2),
        publishedAt: new Date('2026-01-01T00:00:00Z'),
      })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: organizer.id, role: 'PUBLISHER' });
    const { eventMessage } = await buildExtractedEventMessage(event, { postId: post.id, accountId: curator.id, subscriberUserIds: [] });
    assert.strictEqual(eventMessage.schedules[0].locationResolution, 'account_default');
    assert.strictEqual(eventMessage.location, 'Venue Road 1, Yogyakarta');
  });
});

// Story 11.4, AC 19: the stage switch is read in one place, `buildExtractedEventMessage`, shared by the AI processor, the stepped path and
// the moderator Apply. Off (or unset): no stage on the message, the discarded non-`event` model stages are counted; on: the stage guard runs.
test('buildExtractedEventMessage: stages are written only with the stage switch on, and the discarded ones are counted when it is off (Story 11.4)', async (t) => {
  const original = resolveLocationSeam;
  setResolveLocationSeam(async () => {
    throw new Error('no geocoder in this test');
  });
  const originalEnv = process.env.STAGE_WRITES_ENABLED;
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'platform-acc-stage-' + Math.random().toString(36).slice(2),
      platform: 'instagram',
      displayName: 'Stage Switch Account',
      username: 'stage_switch_' + Math.random().toString(36).slice(2),
    })
    .returning();
  t.after(async () => {
    setResolveLocationSeam(original);
    if (originalEnv === undefined) delete process.env.STAGE_WRITES_ENABLED;
    else process.env.STAGE_WRITES_ENABLED = originalEnv;
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const event = {
    eventName: 'Stage Fun Run',
    types: ['OTHER'],
    categories: ['OTHER'],
    schedules: [
      { isMainSchedule: true, eventStartDate: '2026-11-15', stage: 'event', title: 'Race Day' },
      { isMainSchedule: false, eventStartDate: '2026-10-01', stage: 'registration', title: 'Pendaftaran' },
      { isMainSchedule: false, eventStartDate: '2026-11-20', title: 'Pengumuman' },
    ],
    confidenceScore: 0.9,
  } as GeminiEventPayload;
  const build = (extra: { stageWritesEnabled?: boolean } = {}) =>
    buildExtractedEventMessage(event, { postId: randomUUID(), accountId: profile.id, subscriberUserIds: [], sourcePostText: 'invented caption', ...extra });

  // Unset variable: off.
  delete process.env.STAGE_WRITES_ENABLED;
  const unset = await build();
  assert.ok(unset.eventMessage.schedules.every((s) => !('stage' in s) && !('stageSource' in s)));
  assert.strictEqual(unset.discardedStages, 1, 'one non-event model stage (registration) would have been written');

  // Any value but "true": off.
  process.env.STAGE_WRITES_ENABLED = 'TRUE';
  assert.ok((await build()).eventMessage.schedules.every((s) => !('stage' in s)));

  // "true": on, the guard fills the missing stage by the title rule.
  process.env.STAGE_WRITES_ENABLED = 'true';
  const on = await build();
  assert.deepStrictEqual(on.eventMessage.schedules.map((s) => [s.stage, s.stageSource]), [['event', 'model'], ['registration', 'model'], ['announcement', 'rule_v2']]);
  assert.strictEqual(on.discardedStages, 0);

  // An explicit value wins over the environment (the way a caller or test pins it).
  assert.ok((await build({ stageWritesEnabled: false })).eventMessage.schedules.every((s) => !('stage' in s)));
  const { schedules: values } = buildEventInsertValues(on.eventMessage, null);
  assert.deepStrictEqual(values.map((s) => [s.stage, s.stageSource]), [['event', 'model'], ['registration', 'model'], ['announcement', 'rule_v2']]);
});

// Story 12.8, review round 3 (AC 4, AD-56): a number inside a model-written address never reaches the geocoder (an external vendor) or the
// geolocation cache key; the message itself carries the scrubbed address as well.
test('buildExtractedEventMessage sends the geocoder a scrubbed address (Story 12.8)', async (t) => {
  const original = resolveLocationSeam;
  const queries: string[] = [];
  setResolveLocationSeam(async (query) => {
    queries.push(JSON.stringify(query));
    return { coordinates: { latitude: -7.8, longitude: 110.37 }, formattedAddress: 'Test Road 1', placeName: 'Test Hall' } as LocationDetails;
  });
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'platform-acc-geo-' + Math.random().toString(36).slice(2),
      platform: 'instagram',
      displayName: 'Geo Account',
      username: 'geo_acc_' + Math.random().toString(36).slice(2),
    })
    .returning();
  t.after(async () => {
    setResolveLocationSeam(original);
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });
  const event = {
    eventName: 'Fun Run Alamat',
    types: ['OTHER'],
    categories: ['OTHER'],
    location: 'Lapangan Merdeka, info 0812-0000-0077',
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15', location: 'Lapangan Merdeka, CP 0812-0000-0077' }],
    confidenceScore: 0.9,
  } as GeminiEventPayload;
  const { eventMessage } = await buildExtractedEventMessage(event, { postId: randomUUID(), accountId: profile.id, subscriberUserIds: [] });
  assert.ok(queries.length > 0, 'the geocoder was reached');
  assert.ok(queries.every((q) => !/0812|81200000077|0000-0077/.test(q)), queries.join(' | '));
  assert.ok(!JSON.stringify(eventMessage).match(/0812|81200000077/));
});
