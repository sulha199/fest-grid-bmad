import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  eventMatchCandidates,
  eventPosts,
  eventSlugAliases,
  events,
  favorites,
  manualExtractionJobs,
  postAccountAssociations,
  posts,
  schedules,
  socialMediaAccountProfiles,
  users,
} from '@festgrid/database';
import type { ManualExtractionRequestPayload, ReextractionPreviewResult } from '@festgrid/domain/posts';
import { applyPostReextraction, APPLY_GEOCODE_BUDGET } from './apply-post-reextraction.js';
import { findEventsInconsistentWithEventPosts, insertEventWithPrimaryPost } from '../events/set-event-primary-post.js';
import { setPortInvoker } from '../ports/remote.js';
import { resolveLocationSeam, setResolveLocationSeam } from '../ai-processor/resolve-account-and-locations.js';
import { registrationOptions } from '@festgrid/database';
import type { LinkRegistrationOptionDraft, RegistrationOptionDraft } from '@festgrid/domain/events';

// AD-40 (Apply) -- real-DB tests. The extraction is handed to Apply the way a finished preview job
// stores it, so nothing here calls Gemini; geocoding is stubbed to a failure (best-effort, ignored).

test('applyPostReextraction (AD-40 Apply)', async (t) => {
  // Base 36, not decimal digits: the extraction scrubs a run of 9+ digits out of an event name (Story 12.8), and a timestamp is one.
  const suffix = Date.now().toString(36);
  const originalResolve = resolveLocationSeam;
  setResolveLocationSeam(async () => {
    throw new Error('geocoder disabled in test');
  });

  const [moderator] = await db.select().from(users).limit(1);
  assert.ok(moderator, 'Must have at least one seeded user');
  const [otherUser] = await db
    .insert(users)
    .values({ email: `apply-other-${suffix}@example.com`, role: 'user' })
    .returning();

  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-apply-' + suffix, platform: 'instagram', displayName: 'Apply', username: 'apply_' + suffix })
    .returning();

  const postIds: string[] = [];
  const jobIds: string[] = [];
  const eventIds = new Set<string>();

  t.after(async () => {
    setResolveLocationSeam(originalResolve);
    // Events created by Apply are found through their links to the fixture posts.
    if (postIds.length) {
      for (const row of await db.select({ eventId: eventPosts.eventId }).from(eventPosts).where(inArray(eventPosts.postId, postIds))) {
        eventIds.add(row.eventId);
      }
    }
    const ids = [...eventIds];
    if (jobIds.length) await db.delete(manualExtractionJobs).where(inArray(manualExtractionJobs.id, jobIds));
    if (ids.length) {
      await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, ids));
      await db.delete(favorites).where(inArray(favorites.eventId, ids));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, ids));
      await db.delete(schedules).where(inArray(schedules.eventId, ids));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, ids));
      await db.delete(events).where(inArray(events.id, ids));
    }
    if (postIds.length) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
    await db.delete(users).where(eq(users.id, otherUser.id));
  });

  async function makePost(publishedAt = '2026-10-01T00:00:00Z') {
    const [post] = await db
      .insert(posts)
      .values({
        accountId: account.id,
        platform: 'instagram',
        postUrl: `https://www.instagram.com/p/apply${postIds.length}x${suffix}/`,
        platformPostId: `apply${postIds.length}x${suffix}`,
        platformPostType: 'p',
        publishedAt: new Date(publishedAt),
        content: null,
        groupingReason: 'single-event',
      })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    return post;
  }

  /** The slug `buildEventInsertValues` derives for a post's item at `ordinal` (AD-16: `ig_p_X`, `ig_p_X~n`). */
  const derivedSlug = (post: { platformPostId: string | null }, ordinal: number) => `ig_p_${post.platformPostId}${ordinal === 0 ? '' : `~${ordinal}`}`;

  async function makeEvent(
    post: { id: string; platformPostId: string | null },
    ordinal: number,
    name: string,
    date: string,
    opts: { slug?: string; schedules?: Array<{ date: string; location: string | null }> } = {}
  ) {
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: name,
      location: 'Apply Hall',
      hasPrivateContact: false,
      postId: post.id,
      extractionOrdinal: ordinal,
      sourceSocialMediaAccountId: account.accountId,
      slug: opts.slug ?? derivedSlug(post, ordinal),
    });
    assert.ok(inserted);
    eventIds.add(inserted.id);
    for (const [i, sch] of (opts.schedules ?? [{ date, location: 'Apply Hall' }]).entries()) {
      await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: sch.date, isMainSchedule: i === 0, location: sch.location });
    }
    return inserted;
  }

  const rawEvent = (name: string, date: string) => ({
    eventName: name,
    types: ['COMPETITION'],
    categories: ['SPORTS_AND_FITNESS'],
    location: 'Apply Hall',
    schedules: [{ isMainSchedule: true, eventStartDate: date, title: 'Day', location: 'Apply Hall' }],
    confidenceScore: 0.9,
  });

  async function makeJob(
    post: { id: string; postUrl: string },
    extractedEvents: unknown[],
    overrides: { userId?: string; status?: 'SUCCEEDED' | 'FAILED'; completedAt?: Date; postStored?: boolean; withExtracted?: boolean; registrationOptions?: RegistrationOptionDraft[][]; postEventCount?: number; postTitle?: string } = {}
  ) {
    const result: ReextractionPreviewResult = {
      groupingReason: 'roundup',
      postStored: overrides.postStored ?? true,
      rescraped: false,
      imagesAvailable: 1,
      imagesSent: 1,
      events: [],
      extracted:
        overrides.withExtracted === false
          ? null
          : {
              events: extractedEvents as never,
              groupingReason: 'roundup',
              postTitle: overrides.postTitle ?? 'Weekend roundup',
              childrensDataMatch: false,
              ...(overrides.postEventCount !== undefined ? { postEventCount: overrides.postEventCount } : {}),
              ...(overrides.registrationOptions ? { registrationOptions: overrides.registrationOptions } : {}),
            },
    };
    const payload: ManualExtractionRequestPayload = {
      message: { postId: post.id, accountId: account.id, content: '', postUrl: post.postUrl, publishedAt: '2026-10-01T00:00:00Z' },
      mode: 'REEXTRACT_PREVIEW',
      postStored: result.postStored,
      rescraped: false,
    };
    const [job] = await db
      .insert(manualExtractionJobs)
      .values({
        requestedByUserId: overrides.userId ?? moderator.id,
        sourceUrl: post.postUrl,
        requestPayload: payload,
        status: overrides.status ?? 'SUCCEEDED',
        resultData: result,
        completedAt: overrides.completedAt ?? new Date(),
      })
      .returning();
    jobIds.push(job.id);
    return job;
  }

  const linkRows = (postId: string) =>
    db
      .select({ eventId: eventPosts.eventId, ordinal: eventPosts.extractionOrdinal, slug: events.slug, name: events.eventName, detail: events.detailLevel, deletedAt: events.deletedAt })
      .from(eventPosts)
      .innerJoin(events, eq(events.id, eventPosts.eventId))
      .where(eq(eventPosts.postId, postId));

  await t.test('a post stored as one event becomes a roundup: the old event keeps its id and slug, favorites survive, new items link as stubs', async () => {
    const post = await makePost();
    const kulon = `Kulon Progo Half Marathon ${suffix}`;
    const existing = await makeEvent(post, 0, kulon, '2026-09-01');
    await db.insert(favorites).values({ userId: moderator.id, eventId: existing.id });

    const job = await makeJob(post, [rawEvent(`Merapi Performance Trail Run ${suffix}`, '2026-09-01'), rawEvent(kulon, '2026-09-01'), rawEvent(`PLN Mobile Electric Series ${suffix}`, '2026-09-02')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    const { summary } = result;

    assert.strictEqual(summary.reused.length, 1);
    assert.strictEqual(summary.reused[0].slug, existing.slug, 'the slug survives');
    assert.strictEqual(summary.created.length, 2);
    assert.strictEqual(summary.groupingReason, 'roundup');
    assert.deepStrictEqual(summary.orphans, []);

    const rows = await linkRows(post.id);
    assert.strictEqual(rows.length, 3, 'the post is linked to three events');
    assert.strictEqual(new Set(rows.map((r) => r.ordinal)).size, 3, 'with distinct ordinals');
    assert.ok(rows.every((r) => r.detail === 'stub'), 'every event of a roundup post is a stub');
    const reused = rows.find((r) => r.eventId === existing.id);
    assert.ok(reused, 'the original event is still linked');
    assert.strictEqual(reused.slug, existing.slug);
    assert.strictEqual(reused.deletedAt, null);

    const [fav] = await db.select().from(favorites).where(and(eq(favorites.eventId, existing.id), eq(favorites.userId, moderator.id)));
    assert.ok(fav && fav.deletedAt === null, 'the favorite is intact');

    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.groupingReason, 'roundup');
    assert.strictEqual(stored.title, 'Weekend roundup');
    assert.strictEqual(stored.extractedEventCount, 3);

    assert.deepStrictEqual(
      (await findEventsInconsistentWithEventPosts(db)).filter((id) => rows.some((r) => r.eventId === id)),
      [],
      'events.post_id and event_posts agree on every ordinal (AD-30 Rule 2)'
    );

    // The new items took the lowest free ordinals in ingestion order, around the reused event's slug.
    const created = rows.filter((r) => r.eventId !== existing.id);
    assert.ok(created.every((r) => r.slug !== existing.slug), 'no slug collision with the reused event');
    // Kulon sorts before Merapi (same date, name order), so ordinals are 0 (reused), 1, 2 in date/name order.
    assert.deepStrictEqual(
      rows.sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0)).map((r) => r.name),
      [kulon, `Merapi Performance Trail Run ${suffix}`, `PLN Mobile Electric Series ${suffix}`],
      'ordinals follow the date-then-name order ingestion uses'
    );
    const [job2] = await db.select().from(manualExtractionJobs).where(eq(manualExtractionJobs.id, job.id));
    const stored2 = job2.resultData as ReextractionPreviewResult;
    assert.strictEqual(stored2.extracted, null, 'the kept extraction is dropped once applied');
    assert.ok(stored2.appliedAt && stored2.applied);

    // A second apply of the same job is a no-op returning the first result.
    const again = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in again);
    assert.deepStrictEqual(again.summary, summary);
    assert.strictEqual((await linkRows(post.id)).length, 3, 'nothing was created twice');
  });

  await t.test('PORTS_MODE=remote and no dedup answer: APPLY_FAILED, nothing written, and the preview can still be applied', async (t) => {
    const name = `Fictional Lantern Regatta ${suffix}`;
    await makeEvent(await makePost(), 0, name, '2027-08-07');
    const post = await makePost();
    const job = await makeJob(post, [rawEvent(name, '2027-08-07')]);
    const saved = { mode: process.env.PORTS_MODE, fn: process.env.PORTS_FN };
    const restore = () => {
      setPortInvoker(undefined);
      for (const [key, value] of [['PORTS_MODE', saved.mode], ['PORTS_FN', saved.fn]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    };
    t.after(restore);
    t.mock.method(console, 'error', () => {});
    process.env.PORTS_MODE = 'remote';
    process.env.PORTS_FN = 'fictional-worker';
    let asked = 0;
    setPortInvoker(async () => {
      asked++;
      return { FunctionError: 'Unhandled' };
    });

    const failed = await applyPostReextraction(moderator.id, job.id);
    assert.ok(asked > 0, 'a decision was asked');
    assert.ok('errorCode' in failed && failed.errorCode === 'APPLY_FAILED', JSON.stringify(failed));
    assert.strictEqual((await linkRows(post.id)).length, 0, 'rolled back');

    restore();
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
  });

  // Story 11.34 (AC 7, answer to Pre-Coding Gate item (b)): re-extracting a post whose event holds a stored `month` row (written by hand, as the
  // calendar post of 2026-12-24 was) after the release must reuse the event and leave the month row alone; a real day replaces it, one row for one.
  const storedMonthEvent = async (name: string) => {
    const post = await makePost();
    const existing = await makeEvent(post, 0, name, '2027-05-01', { schedules: [] });
    await db.insert(schedules).values({
      eventId: existing.id, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month', isMainSchedule: true, location: 'Apply Hall',
    });
    return { post, existing };
  };
  const scheduleRowsOf = (eventId: string) =>
    db.select({ start: schedules.eventStartDate, end: schedules.eventEndDate, precision: schedules.datePrecision }).from(schedules).where(eq(schedules.eventId, eventId));

  await t.test('Story 11.34: an extraction that lists the stored month item as `month` reuses the event, adds no event and no schedule row, and keeps the month row', async () => {
    const name = `Fictional May Fair ${suffix}`;
    const { post, existing } = await storedMonthEvent(name);
    const monthItem = { ...rawEvent(name, '2027-05-01'), schedules: [{ isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month', location: 'Apply Hall' }] };
    const job = await makeJob(post, [monthItem]);
    const before = await linkRows(post.id);

    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));

    assert.strictEqual(result.summary.reused.length, 1);
    assert.strictEqual(result.summary.reused[0].slug, existing.slug);
    assert.strictEqual(result.summary.created.length, 0, 'no second event');
    assert.strictEqual((await linkRows(post.id)).length, before.length);
    assert.deepStrictEqual(await scheduleRowsOf(existing.id), [{ start: '2027-05-01', end: '2027-05-31', precision: 'month' }], 'no schedule row added, the month row is as it was');
  });

  await t.test('Story 11.34: the same stored event and an extraction that returns a real day: the day row is added, the month row is removed, no second event', async () => {
    const name = `Fictional June Fair ${suffix}`;
    const { post, existing } = await storedMonthEvent(name);
    const job = await makeJob(post, [{ ...rawEvent(name, '2027-05-12'), schedules: [{ isMainSchedule: true, eventStartDate: '2027-05-12', title: 'Day', location: 'Apply Hall' }] }]);

    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));

    assert.strictEqual(result.summary.reused.length, 1, JSON.stringify(result.summary));
    assert.strictEqual(result.summary.created.length, 0, 'no second event');
    assert.deepStrictEqual(await scheduleRowsOf(existing.id), [{ start: '2027-05-12', end: null, precision: 'day' }], 'one row replaces the other');
  });

  await t.test('location keywords of a previewed event are normalized and persisted on the new event and its schedules', async () => {
    const post = await makePost();
    const name = `Samsat Keliling ${suffix}`;
    const raw = {
      ...rawEvent(name, '2026-11-02'),
      location: 'Kabupaten Sleman',
      locationKeywords: ['Berbagai lokasi', ' Sleman ', 'sleman'],
      schedules: [
        { isMainSchedule: true, eventStartDate: '2026-11-02', title: 'Pasar Porosjayan', location: 'Pasar Porosjayan', locationKeywords: ['Pasar Porosjayan', 'Gamping', 'Sleman'] },
        { isMainSchedule: false, eventStartDate: '2026-11-07', title: 'Kalurahan Caturtunggal', location: 'Kalurahan Caturtunggal' },
      ],
    };
    const job = await makeJob(post, [raw]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));

    const rows = await linkRows(post.id);
    assert.strictEqual(rows.length, 1);
    const [event] = await db.select().from(events).where(eq(events.id, rows[0].eventId));
    assert.deepStrictEqual(event.locationKeywords, ['Sleman'], 'generic and duplicate entries are dropped');
    const scheduleRows = await db.select().from(schedules).where(eq(schedules.eventId, event.id));
    const byDate = new Map(scheduleRows.map((r) => [r.eventStartDate, r]));
    assert.deepStrictEqual(byDate.get('2026-11-02')?.locationKeywords, ['Pasar Porosjayan', 'Gamping', 'Sleman']);
    assert.strictEqual(byDate.get('2026-11-07')?.locationKeywords, null, 'a schedule without keywords stays null');
  });

  // Story 11.4 (AC 16, 19): Apply writes what the preview carried (facts, names, audience, mode, tiers) exactly as ingestion would, and the
  // model's stage only while the stage switch is on. Apply has no caption and no model call.
  for (const switchOn of [false, true]) {
    await t.test(`Story 11.4: Apply writes the previewed facts, names and tiers, and ${switchOn ? 'the stage with the switch on' : 'no stage with the switch off'}`, async () => {
      const original = process.env.STAGE_WRITES_ENABLED;
      if (switchOn) process.env.STAGE_WRITES_ENABLED = 'true';
      else delete process.env.STAGE_WRITES_ENABLED;
      try {
        const post = await makePost();
        const name = `Facts Fun Run ${switchOn ? 'on' : 'off'} ${suffix}`;
        const raw = {
          ...rawEvent(name, '2026-11-02'),
          prizes: [{ kind: 'MONEY', value: 'Rp 1 juta' }],
          promos: [{ kind: 'PERCENT_OFF', value: '20%' }],
          inclusions: ['Jersey'],
          isFree: true,
          coreEventName: 'Facts Fun Run',
          activityType: 'NONE',
          registrationAudience: 'PUBLIC',
          participationMode: 'move',
          eventTiers: [
            { label: '5K', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
            { label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 80000, lowConfidence: true },
          ],
          schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-02', title: 'Pendaftaran Batch 1', location: 'Apply Hall', stage: 'registration' }],
        };
        const job = await makeJob(post, [raw]);
        const result = await applyPostReextraction(moderator.id, job.id);
        assert.ok('summary' in result, JSON.stringify(result));
        const [link] = await linkRows(post.id);
        const [event] = await db.select().from(events).where(eq(events.id, link.eventId));
        assert.deepStrictEqual(event.prizes, [{ kind: 'MONEY', value: 'Rp 1 juta' }]);
        assert.deepStrictEqual(event.promos, [{ kind: 'PERCENT_OFF', value: '20%' }]);
        assert.deepStrictEqual(event.inclusions, ['Jersey']);
        assert.strictEqual(event.isFree, true, 'Apply has no caption: the value the preview checked is carried');
        assert.deepStrictEqual([event.coreEventName, event.activityType, event.registrationAudience, event.participationMode], ['Facts Fun Run', 'NONE', 'PUBLIC', 'move']);
        assert.deepStrictEqual((event.eventTiers ?? []).map((t) => [t.label, t.price, t.lowConfidence]), [['5K', 50000, false], ['10K', 80000, true]]);
        const [schedule] = await db.select().from(schedules).where(eq(schedules.eventId, event.id));
        assert.deepStrictEqual([schedule.stage, schedule.stageSource], switchOn ? ['registration', 'model'] : ['event', 'default']);
      } finally {
        if (original === undefined) delete process.env.STAGE_WRITES_ENABLED;
        else process.env.STAGE_WRITES_ENABLED = original;
      }
    });
  }

  await t.test('geocoding in one Apply shares a session: a place used by several events is looked up once and the budget leaves the rest as skipped', async () => {
    const post = await makePost();
    let lookups = 0;
    setResolveLocationSeam(async (_query, options) => {
      options?.beforeGeocode?.();
      lookups++;
      return { coordinates: { latitude: -7.7, longitude: 110.4 }, formattedAddress: 'Resolved' };
    });
    try {
      // 14 events on 13 distinct places: the last two share the 13th place, one more than the budget of 12 uncached lookups.
      const placeOf = (i: number) => `Budget Hall ${suffix} ${Math.min(i, 12)}`;
      const raws = Array.from({ length: 14 }, (_, i) => {
        const date = `2026-12-${String(i + 1).padStart(2, '0')}`;
        return {
          ...rawEvent(`Budget Event ${suffix} ${i}`, date),
          schedules: [{ isMainSchedule: true, eventStartDate: date, location: placeOf(i), locationKeywords: [placeOf(i)], locationCountryCode: 'ID' }],
        };
      });
      const job = await makeJob(post, raws);
      const result = await applyPostReextraction(moderator.id, job.id);
      assert.ok('summary' in result, JSON.stringify(result));
      assert.strictEqual(lookups, APPLY_GEOCODE_BUDGET, 'one uncached lookup per distinct place, capped by the budget');

      const rows = await linkRows(post.id);
      const scheduleRows = await db.select().from(schedules).where(inArray(schedules.eventId, rows.map((r) => r.eventId)));
      const resolutions = new Map<string, string | null>();
      for (const r of scheduleRows) resolutions.set(r.location ?? '', r.locationResolution);
      assert.strictEqual(scheduleRows.length, 14);
      for (let i = 0; i < 12; i++) assert.strictEqual(resolutions.get(placeOf(i)), 'kw1');
      assert.strictEqual(resolutions.get(placeOf(12)), 'skipped');
      assert.strictEqual(scheduleRows.filter((r) => r.locationResolution === 'skipped').length, 2);
      assert.strictEqual(scheduleRows.filter((r) => r.locationDetails === null).length, 2, 'a skipped schedule keeps its text and has no coordinates');
    } finally {
      setResolveLocationSeam(async () => {
        throw new Error('geocoder disabled in test');
      });
    }
  });

  await t.test('Story 11.19: the Apply inherits a confirmed organizer account default for a place-less schedule, and a curator account does not', async () => {
    const venue = { coordinates: { latitude: -7.8, longitude: 110.37 }, formattedAddress: 'Venue Road 1, Yogyakarta' };
    const placeless = (name: string, date: string) => ({
      eventName: name,
      types: ['COMPETITION'],
      categories: ['SPORTS_AND_FITNESS'],
      schedules: [{ isMainSchedule: true, eventStartDate: date, title: 'Day' }],
      confidenceScore: 0.9,
    });
    const run = async (accountType: 'ORGANIZER_VENUE_EVENT' | 'CURATOR_GUIDE', name: string, date: string) => {
      await db
        .update(socialMediaAccountProfiles)
        .set({ accountType, accountTypeStatus: 'CONFIRMED', defaultLocation: venue })
        .where(eq(socialMediaAccountProfiles.id, account.id));
      const post = await makePost();
      const job = await makeJob(post, [placeless(name, date)]);
      const result = await applyPostReextraction(moderator.id, job.id);
      assert.ok('summary' in result, JSON.stringify(result));
      const rows = await linkRows(post.id);
      const [event] = await db.select().from(events).where(eq(events.id, rows[0].eventId));
      const [schedule] = await db.select().from(schedules).where(eq(schedules.eventId, rows[0].eventId));
      return { event, schedule };
    };
    try {
      const organizer = await run('ORGANIZER_VENUE_EVENT', `Inherit Org ${suffix}`, '2026-12-20');
      assert.strictEqual(organizer.schedule.locationResolution, 'account_default');
      assert.deepStrictEqual(organizer.schedule.locationDetails, venue);
      assert.strictEqual(organizer.event.location, 'Venue Road 1, Yogyakarta');

      const curator = await run('CURATOR_GUIDE', `Inherit Cur ${suffix}`, '2026-12-21');
      assert.strictEqual(curator.schedule.locationResolution, null);
      assert.strictEqual(curator.schedule.locationDetails, null);
      assert.strictEqual(curator.event.location, 'Location not specified');
    } finally {
      await db
        .update(socialMediaAccountProfiles)
        .set({ accountType: null, accountTypeStatus: null, defaultLocation: null })
        .where(eq(socialMediaAccountProfiles.id, account.id));
    }
  });

  await t.test('an item matching an event a moderator soft-deleted is skipped, never recreated (PRD 3.7), and its slot stays reserved', async () => {
    const post = await makePost();
    const gone = `Deleted Fest ${suffix}`;
    const deleted = await makeEvent(post, 0, gone, '2026-09-10');
    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, deleted.id));
    const job = await makeJob(post, [rawEvent(gone, '2026-09-10'), rawEvent(`Fresh Event ${suffix}`, '2026-09-11')]);

    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    assert.strictEqual(result.summary.skippedDeleted, 1);
    assert.strictEqual(result.summary.created.length, 1);
    const rows = await linkRows(post.id);
    assert.strictEqual(rows.filter((r) => r.name === gone).length, 1, 'no second "Deleted Fest" was created');
    assert.strictEqual(rows.find((r) => r.eventId === deleted.id)?.ordinal, 0, 'the deleted event keeps its ordinal');
    assert.strictEqual(rows.find((r) => r.name === `Fresh Event ${suffix}`)?.ordinal, 1, 'the new item steps around it');
  });

  await t.test('a live event of the post that no item matches is left untouched and reported', async () => {
    const post = await makePost();
    const orphan = await makeEvent(post, 0, `Totally Unrelated Gala ${suffix}`, '2027-05-05');
    const job = await makeJob(post, [rawEvent(`Another Show ${suffix}`, '2026-09-20')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    assert.deepStrictEqual(result.summary.orphans, [{ slug: orphan.slug, eventName: orphan.eventName }]);
    const rows = await linkRows(post.id);
    assert.strictEqual(rows.find((r) => r.eventId === orphan.id)?.ordinal, 0, 'the orphan keeps its slot');
    assert.strictEqual(rows.find((r) => r.eventId === orphan.id)?.detail, 'full', 'and its detail level');
    assert.strictEqual(rows.find((r) => r.name === `Another Show ${suffix}`)?.ordinal, 1);
  });

  await t.test('an event whose primary post is another post is not demoted to a stub, but gains this post\'s link', async () => {
    const earlier = await makePost('2026-09-01T00:00:00Z');
    const post = await makePost('2026-10-01T00:00:00Z');
    const shared = `Shared Marathon ${suffix}`;
    const sharedEvent = await makeEvent(earlier, 0, shared, '2026-09-15');
    await db.insert(eventPosts).values({ eventId: sharedEvent.id, postId: post.id, extractionOrdinal: 0 });
    const job = await makeJob(post, [rawEvent(shared, '2026-09-15')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    assert.strictEqual(result.summary.reused.length, 1);
    const [after] = await db.select().from(events).where(eq(events.id, sharedEvent.id));
    assert.strictEqual(after.detailLevel, 'full', 'the earlier organizer post stays primary, so the event keeps its detail');
    assert.strictEqual(after.postId, earlier.id);
  });

  await t.test('AD-51 Rule 4: a post whose stepped extraction is still running is refused (CHAIN_IN_FLIGHT) and nothing changes', async () => {
    const post = await makePost();
    await db.update(posts).set({ extractionCursor: { version: 1, placeholder: 'only its presence matters here' } }).where(eq(posts.id, post.id));
    const job = await makeJob(post, [rawEvent(`Raced The Chain ${suffix}`, '2026-09-26')]);

    const result = await applyPostReextraction(moderator.id, job.id);

    assert.ok('errorCode' in result && result.errorCode === 'CHAIN_IN_FLIGHT', JSON.stringify(result));
    assert.strictEqual((await linkRows(post.id)).length, 0, 'no event was created');
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.groupingReason, 'single-event');
  });

  await t.test('AD-50 Rule 5: a successful Apply clears the partial flag of the post', async () => {
    const post = await makePost();
    await db.update(posts).set({ extractionPartial: true }).where(eq(posts.id, post.id));
    const job = await makeJob(post, [rawEvent(`Fixed By Hand ${suffix}`, '2026-09-27')]);

    const result = await applyPostReextraction(moderator.id, job.id);

    assert.ok('summary' in result, JSON.stringify(result));
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.extractionPartial, false);
  });

  await t.test('refusals write nothing: foreign job, unfinished job, expired, no kept extraction, post not stored', async () => {
    const post = await makePost();
    const base = [rawEvent(`Never Applied ${suffix}`, '2026-09-25')];
    const foreign = await makeJob(post, base, { userId: otherUser.id });
    const failed = await makeJob(post, base, { status: 'FAILED' });
    const old = await makeJob(post, base, { completedAt: new Date(Date.now() - 31 * 60 * 1000) });
    const noExtraction = await makeJob(post, base, { withExtracted: false });
    const notStored = await makeJob(post, base, { postStored: false });

    const outcomes = await Promise.all([foreign, failed, old, noExtraction, notStored].map((job) => applyPostReextraction(moderator.id, job.id)));
    assert.deepStrictEqual(
      outcomes.map((o) => ('errorCode' in o ? o.errorCode : 'APPLIED')),
      ['NOT_FOUND', 'NOT_FOUND', 'EXPIRED', 'EXPIRED', 'NOT_STORED']
    );
    assert.strictEqual((await linkRows(post.id)).length, 0, 'no event was created');
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.groupingReason, 'single-event', 'the post is untouched');
    assert.strictEqual((await applyPostReextraction(moderator.id, '00000000-0000-4000-8000-0000000000cc')).hasOwnProperty('errorCode'), true, 'an unknown job id is NOT_FOUND too');
  });

  await t.test('a failure part-way rolls the whole apply back: grouping, ordinals, events and the job are as they were', async () => {
    const post = await makePost();
    const keep = `Rollback Keeper ${suffix}`;
    const existing = await makeEvent(post, 0, keep, '2026-09-30');
    // The second new item has a date Postgres rejects, so the failure comes after the post update,
    // the ordinal parking and the reuse of the existing event.
    const job = await makeJob(post, [rawEvent(`Rollback New ${suffix}`, '2026-10-01'), rawEvent(keep, '2026-09-30'), rawEvent(`Rollback Bad ${suffix}`, 'not-a-date')]);

    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('errorCode' in result && result.errorCode === 'APPLY_FAILED', JSON.stringify(result));

    const rows = await linkRows(post.id);
    assert.deepStrictEqual(rows.map((r) => ({ id: r.eventId, ordinal: r.ordinal, detail: r.detail })), [{ id: existing.id, ordinal: 0, detail: 'full' }]);
    assert.strictEqual((await db.select().from(events).where(inArray(events.eventName, [`Rollback New ${suffix}`, `Rollback Bad ${suffix}`]))).length, 0, 'no new event survived');
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.groupingReason, 'single-event');
    const [after] = await db.select().from(manualExtractionJobs).where(eq(manualExtractionJobs.id, job.id));
    const afterResult = after.resultData as ReextractionPreviewResult;
    assert.ok(afterResult.extracted && !afterResult.applied, 'the job can still be applied after fixing the cause');
  });

  await t.test('events really change ordinal, including a swap that needs parking, and keep their slugs', async () => {
    const post = await makePost();
    const first = `Swap First ${suffix}`;
    const second = `Swap Second ${suffix}`;
    // Stored as: First at ordinal 0 (slug X), Second at ordinal 1 (slug X~1). The new extraction sorts
    // Second (earlier date) before First, so the two must trade ordinals.
    const e1 = await makeEvent(post, 0, first, '2026-10-20');
    const e2 = await makeEvent(post, 1, second, '2026-10-10');
    const job = await makeJob(post, [rawEvent(first, '2026-10-20'), rawEvent(second, '2026-10-10')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    const rows = await linkRows(post.id);
    assert.strictEqual(rows.find((r) => r.eventId === e2.id)?.ordinal, 0, 'Second moved to ordinal 0');
    assert.strictEqual(rows.find((r) => r.eventId === e1.id)?.ordinal, 1, 'First moved to ordinal 1');
    assert.strictEqual(rows.find((r) => r.eventId === e1.id)?.slug, derivedSlug(post, 0), 'slugs stay with their events');
    assert.strictEqual(rows.find((r) => r.eventId === e2.id)?.slug, derivedSlug(post, 1));
    const primary = await db.select({ id: events.id, ordinal: events.extractionOrdinal }).from(events).where(inArray(events.id, [e1.id, e2.id]));
    assert.strictEqual(primary.find((r) => r.id === e2.id)?.ordinal, 0, 'events.extraction_ordinal moved with event_posts');
    assert.strictEqual(primary.find((r) => r.id === e1.id)?.ordinal, 1);
  });

  await t.test('a reused event whose fresh schedules are more complete keeps its slug (no re-slug), and drops a schedule the extraction no longer lists', async () => {
    const post = await makePost();
    const name = `Prune Fest ${suffix}`;
    // Stored at ordinal 3 (slug X~3); alone in the new extraction it becomes ordinal 0, whose derived
    // slug (X) differs, so a re-slug WOULD fire if the slug were not stripped.
    const existing = await makeEvent(post, 3, name, '2026-11-01', {
      schedules: [{ date: '2026-11-01', location: null }, { date: '2026-11-02', location: null }],
    });
    const job = await makeJob(post, [rawEvent(name, '2026-11-01')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    const [after] = await db.select().from(events).where(eq(events.id, existing.id));
    assert.strictEqual(after.slug, derivedSlug(post, 3), 'the event keeps the slug it had');
    assert.strictEqual((await linkRows(post.id)).find((r) => r.eventId === existing.id)?.ordinal, 0, 'while its ordinal moved, so a re-slug was possible');
    assert.strictEqual((await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, existing.id))).length, 0, 'and no alias was written');
    const remaining = await db.select().from(schedules).where(eq(schedules.eventId, existing.id));
    assert.deepStrictEqual(remaining.map((r) => r.eventStartDate), ['2026-11-01'], 'the schedule the new extraction omits is removed');
  });

  await t.test('an event whose primary post is another post keeps its data and schedules: only the link moves', async () => {
    const earlier = await makePost('2026-09-01T00:00:00Z');
    const post = await makePost('2026-10-01T00:00:00Z');
    const name = `Organizer Owned ${suffix}`;
    const owned = await makeEvent(earlier, 0, name, '2026-12-01', {
      schedules: [{ date: '2026-12-01', location: 'Organizer Hall' }, { date: '2026-12-02', location: 'Organizer Hall' }],
    });
    await db.update(events).set({ description: 'The organizer wrote this.', location: 'Organizer Hall' }).where(eq(events.id, owned.id));
    await db.insert(eventPosts).values({ eventId: owned.id, postId: post.id, extractionOrdinal: 0 });
    const thin = { ...rawEvent(name, '2026-12-01'), location: 'Roundup guess', description: 'A thin roundup blurb.' };
    const job = await makeJob(post, [thin]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    const [after] = await db.select().from(events).where(eq(events.id, owned.id));
    assert.strictEqual(after.description, 'The organizer wrote this.');
    assert.strictEqual(after.location, 'Organizer Hall');
    assert.strictEqual(after.postId, earlier.id);
    assert.strictEqual((await db.select().from(schedules).where(eq(schedules.eventId, owned.id))).length, 2, 'no schedule was pruned');
  });

  await t.test('a new item never takes an ordinal whose derived slug an orphan still holds', async () => {
    const post = await makePost();
    // An earlier Apply left this orphan at ordinal 1 while it kept the slug of ordinal 0.
    const orphan = await makeEvent(post, 1, `Orphan Elsewhere ${suffix}`, '2027-03-03', { slug: derivedSlug(post, 0) });
    const job = await makeJob(post, [rawEvent(`Needs A Slot ${suffix}`, '2026-09-21')]);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    const rows = await linkRows(post.id);
    assert.strictEqual(rows.find((r) => r.eventId === orphan.id)?.ordinal, 1);
    const created = rows.find((r) => r.name === `Needs A Slot ${suffix}`);
    assert.strictEqual(created?.ordinal, 2, 'ordinal 0 would have derived the orphan\'s slug');
    assert.notStrictEqual(created?.slug, orphan.slug);
  });

  await t.test('an extraction with no events is refused: nothing to apply, the post is untouched', async () => {
    const post = await makePost();
    const existing = await makeEvent(post, 0, `Stays Put ${suffix}`, '2026-09-28');
    const job = await makeJob(post, []);
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('errorCode' in result && result.errorCode === 'NOTHING_TO_APPLY', JSON.stringify(result));
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.groupingReason, 'single-event');
    assert.strictEqual(stored.title, null);
    assert.deepStrictEqual((await linkRows(post.id)).map((r) => r.eventId), [existing.id]);
  });

  await t.test('a malformed job id is NOT_FOUND, not a database error', async () => {
    const result = await applyPostReextraction(moderator.id, 'abc');
    assert.ok('errorCode' in result && result.errorCode === 'NOT_FOUND');
  });

  await t.test('two simultaneous applies of one job apply once and both get the same summary', async () => {
    const post = await makePost();
    const job = await makeJob(post, [rawEvent(`Race Alpha ${suffix}`, '2026-09-05'), rawEvent(`Race Beta ${suffix}`, '2026-09-06')]);
    const [a, b] = await Promise.all([applyPostReextraction(moderator.id, job.id), applyPostReextraction(moderator.id, job.id)]);
    assert.ok('summary' in a && 'summary' in b, JSON.stringify([a, b]));
    assert.deepStrictEqual(a.summary, b.summary);
    assert.strictEqual((await linkRows(post.id)).length, 2, 'two events, not four');
  });
  // Story 12.1 (AD-55, AC4/AC6) -- Apply writes exactly the options the preview computed from the caption, and none when the preview has none.
  await t.test('Story 12.1: Apply writes the stored options for new items, unions them for a reused event, and writes none for a preview without them', async () => {
    const draft = (url: string, over: Partial<LinkRegistrationOptionDraft> = {}): RegistrationOptionDraft => ({
      type: 'LINK',
      url,
      label: null,
      source: 'CAPTION',
      lowConfidence: false,
      ...over,
    });
    const optionsOfPost = async (postId: string) => {
      const rows = await db
        .select({ name: events.eventName, url: registrationOptions.url, source: registrationOptions.source, low: registrationOptions.lowConfidence, phone: registrationOptions.phoneE164 })
        .from(eventPosts)
        .innerJoin(events, eq(events.id, eventPosts.eventId))
        .innerJoin(registrationOptions, eq(registrationOptions.eventId, events.id))
        .where(eq(eventPosts.postId, postId));
      return rows.map((r) => `${r.name}|${r.url}|${r.source}|${r.low}|${r.phone}`).sort();
    };

    const post = await makePost();
    const reusedName = `Options Reused ${suffix}`;
    const existing = await makeEvent(post, 0, reusedName, '2026-09-01');
    await db.insert(registrationOptions).values({ eventId: existing.id, type: 'LINK', url: 'https://forms.gle/old', source: 'IMAGE', lowConfidence: true });
    const newName = `Options New ${suffix}`;
    const job = await makeJob(post, [rawEvent(reusedName, '2026-09-01'), rawEvent(newName, '2026-09-02')], {
      registrationOptions: [
        [draft('https://forms.gle/old'), draft('https://tally.so/added')],
        [draft('https://typeform.com/new', { source: 'IMAGE', lowConfidence: true })],
      ],
    });
    const result = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in result, JSON.stringify(result));
    assert.deepStrictEqual(await optionsOfPost(post.id), [
      `${newName}|https://typeform.com/new|IMAGE|true|null`,
      `${reusedName}|https://forms.gle/old|CAPTION|false|null`,
      `${reusedName}|https://tally.so/added|CAPTION|false|null`,
    ].sort());

    // A preview finished before this story has no `registrationOptions` in `extracted`: Apply writes none (never recomputed, never IMAGE).
    const olderPost = await makePost();
    const olderJob = await makeJob(olderPost, [rawEvent(`Options Older ${suffix}`, '2026-09-03')]);
    const olderResult = await applyPostReextraction(moderator.id, olderJob.id);
    assert.ok('summary' in olderResult, JSON.stringify(olderResult));
    assert.strictEqual((await linkRows(olderPost.id)).length, 1);
    assert.deepStrictEqual(await optionsOfPost(olderPost.id), []);
  });

  // Story 12.8 (AC 8) -- Apply re-detects phones only from a STORED caption of a one-event post; otherwise the event's phone options stay as
  // they are. Every number is fictional (+62 8xx).
  await t.test('Story 12.8: Apply replaces the CAPTION phones from a stored caption (one event), and leaves them alone without a caption or with several events', async () => {
    const OLD = '+6281200000031';
    const NEW = '+6281200000032';
    const caption = 'Pendaftaran: 0812-0000-0032';
    const phonesOf = async (eventId: string) =>
      (await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId))).map((r) => r.phoneE164).sort();
    const seed = async (name: string, content: string | null) => {
      const post = await makePost();
      await db.update(posts).set({ content }).where(eq(posts.id, post.id));
      const event = await makeEvent(post, 0, name, '2026-09-01');
      await db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', phoneE164: OLD, label: 'Register', source: 'CAPTION' });
      return { post, event };
    };

    // 1. Stored caption, one event: the old number is gone ("a re-extract no longer finds it"), the new one is stored.
    const withCaption = await seed(`Phone Replace ${suffix}`, caption);
    const first = await applyPostReextraction(moderator.id, (await makeJob(withCaption.post, [rawEvent(withCaption.event.eventName, '2026-09-01')])).id);
    assert.ok('summary' in first, JSON.stringify(first));
    assert.deepStrictEqual(await phonesOf(withCaption.event.id), [NEW]);

    // 2. No stored caption (a curator account or a pasted URL): the event's phone options are exactly as they were.
    const noCaption = await seed(`Phone Keep ${suffix}`, null);
    const second = await applyPostReextraction(moderator.id, (await makeJob(noCaption.post, [rawEvent(noCaption.event.eventName, '2026-09-01')])).id);
    assert.ok('summary' in second, JSON.stringify(second));
    assert.deepStrictEqual(await phonesOf(noCaption.event.id), [OLD]);

    // 3. A stored caption but two events: no phone can be told apart, so the options are left alone as well.
    const twoEvents = await seed(`Phone Multi ${suffix}`, caption);
    const third = await applyPostReextraction(
      moderator.id,
      (await makeJob(twoEvents.post, [rawEvent(twoEvents.event.eventName, '2026-09-01'), rawEvent(`Phone Multi Other ${suffix}`, '2026-09-02')])).id
    );
    assert.ok('summary' in third, JSON.stringify(third));
    assert.deepStrictEqual(await phonesOf(twoEvents.event.id), [OLD]);
    const [stored] = await db.select().from(posts).where(eq(posts.id, twoEvents.post.id));
    assert.strictEqual(stored.content, caption, 'Apply never writes posts.content');
  });

  // Story 12.8 review: a job result stored before this story still holds the number in `contactInfo`; Apply removes the numbers it finds in the
  // stored caption (also for a post of several events), and leaves another number (an office landline) alone.
  await t.test('Story 12.8: Apply removes the caption phones from contactInfo of a job result stored before the scrub', async () => {
    const caption = 'Pendaftaran: 0812-0000-0033';
    const post = await makePost();
    await db.update(posts).set({ content: caption }).where(eq(posts.id, post.id));
    const event = await makeEvent(post, 0, `Phone Contact ${suffix}`, '2026-09-01');
    const legacy = { ...rawEvent(event.eventName, '2026-09-01'), contactInfo: 'WA 0812-0000-0033 atau kantor (021) 555-0100' };
    const applied = await applyPostReextraction(moderator.id, (await makeJob(post, [legacy])).id);
    assert.ok('summary' in applied, JSON.stringify(applied));
    const [row] = await db.select({ contactInfo: events.contactInfo }).from(events).where(eq(events.id, event.id));
    assert.ok(row.contactInfo !== null && !row.contactInfo.includes('0033') && row.contactInfo.includes('555-0100'), String(row.contactInfo));
  });

  // Review round 2 (Story 12.8): Apply counts events like the preview (after the tier merge), so a post whose two events the preview counted as one
  // gets its phone on the first event instead of nowhere; a title or contactInfo number a result still holds is scrubbed.
  await t.test('Story 12.8: Apply uses the preview\'s event count, scrubs the post title, and removes a mobile number the detector did not find', async () => {
    const OLD = '+6281200000041';
    const NEW = '+6281200000042';
    const caption = 'Pendaftaran: 0812-0000-0042';
    const post = await makePost();
    await db.update(posts).set({ content: caption }).where(eq(posts.id, post.id));
    const first = await makeEvent(post, 0, `Merged First ${suffix}`, '2026-09-01');
    const second = await makeEvent(post, 1, `Merged Second ${suffix}`, '2026-09-02');
    await db.insert(registrationOptions).values({ eventId: first.id, type: 'PHONE', phoneE164: OLD, label: 'Register', source: 'CAPTION' });
    const withDropped = { ...rawEvent(first.eventName, '2026-09-01'), contactInfo: 'Dana 0813-1111-2222, kantor (021) 555-0100' };
    const job = await makeJob(post, [withDropped, rawEvent(second.eventName, '2026-09-02')], {
      postEventCount: 1,
      postTitle: 'Lomba, info 0812-0000-0099',
    });
    const applied = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in applied, JSON.stringify(applied));
    const phonesOf = async (eventId: string) =>
      (await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId))).map((r) => r.phoneE164).sort();
    assert.deepStrictEqual(await phonesOf(first.id), [NEW], 'the first event gets the phone and loses the one the caption no longer lists');
    assert.deepStrictEqual(await phonesOf(second.id), [], 'the second event gets none');
    const [stored] = await db.select({ title: posts.title }).from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(stored.title, 'Lomba, info [removed]');
    const [row] = await db.select({ contactInfo: events.contactInfo }).from(events).where(eq(events.id, first.id));
    assert.ok(row.contactInfo !== null && !row.contactInfo.includes('1111') && row.contactInfo.includes('555-0100'), String(row.contactInfo));
  });
  // Review round 3 (Story 12.8): the phones go to the first KEPT event, not to apply index 0 (which may be paired as `skip`).
  await t.test('Story 12.8: when the first previewed event is skipped (soft-deleted), the phones and the replace go to the first kept event', async () => {
    const OLD = '+6281200000051';
    const NEW = '+6281200000052';
    const post = await makePost();
    await db.update(posts).set({ content: 'Pendaftaran: 0812-0000-0052' }).where(eq(posts.id, post.id));
    const gone = await makeEvent(post, 0, `Skipped First ${suffix}`, '2026-09-01');
    const kept = await makeEvent(post, 1, `Kept Second ${suffix}`, '2026-09-02');
    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, gone.id));
    await db.insert(registrationOptions).values({ eventId: kept.id, type: 'PHONE', phoneE164: OLD, label: 'Register', source: 'CAPTION' });
    const job = await makeJob(post, [rawEvent(gone.eventName, '2026-09-01'), rawEvent(kept.eventName, '2026-09-02')], { postEventCount: 1 });
    const applied = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in applied, JSON.stringify(applied));
    const phonesOf = async (eventId: string) =>
      (await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId))).map((r) => r.phoneE164).sort();
    assert.deepStrictEqual(await phonesOf(kept.id), [NEW], 'the kept event gets the detected phone and loses the one no longer found');
    assert.deepStrictEqual(await phonesOf(gone.id), []);
  });

  // Review round 4 (Story 12.8): a reused event whose primary post is ANOTHER post is left as it is and takes no phone; the phones go to the
  // first kept message Apply really writes. Without the fix they went to the untouched event and were dropped.
  await t.test('Story 12.8: a reused event of another post takes no phone; the phones go to the next written item, or nowhere', async () => {
    const OTHER = '+6281200000061';
    const NEW = '+6281200000062';
    const phonesOf = async (eventId: string) =>
      (await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId))).map((r) => r.phoneE164).sort();

    const earlier = await makePost('2026-09-01T00:00:00Z');
    const post = await makePost('2026-10-01T00:00:00Z');
    await db.update(posts).set({ content: 'Pendaftaran: 0812-0000-0062' }).where(eq(posts.id, post.id));
    const sharedName = `Other Primary ${suffix}`;
    const shared = await makeEvent(earlier, 0, sharedName, '2026-09-15');
    await db.insert(eventPosts).values({ eventId: shared.id, postId: post.id, extractionOrdinal: 0 });
    await db.insert(registrationOptions).values({ eventId: shared.id, type: 'PHONE', phoneE164: OTHER, label: 'Register', source: 'CAPTION' });
    const newName = `Brand New Item ${suffix}`;
    const job = await makeJob(post, [rawEvent(sharedName, '2026-09-15'), rawEvent(newName, '2026-09-20')], { postEventCount: 1 });
    const applied = await applyPostReextraction(moderator.id, job.id);
    assert.ok('summary' in applied, JSON.stringify(applied));
    assert.deepStrictEqual(await phonesOf(shared.id), [OTHER], 'the event of another post keeps exactly its own options');
    const [created] = await db.select({ id: events.id }).from(events).where(eq(events.eventName, newName));
    assert.deepStrictEqual(await phonesOf(created.id), [NEW], 'the phone went to the item Apply wrote');

    // One event only, reused from another post: nothing is written, the event's options stay.
    const lonePost = await makePost('2026-10-02T00:00:00Z');
    await db.update(posts).set({ content: 'Pendaftaran: 0812-0000-0062' }).where(eq(posts.id, lonePost.id));
    const loneName = `Lone Other Primary ${suffix}`;
    const lone = await makeEvent(earlier, 1, loneName, '2026-09-16');
    await db.insert(eventPosts).values({ eventId: lone.id, postId: lonePost.id, extractionOrdinal: 0 });
    await db.insert(registrationOptions).values({ eventId: lone.id, type: 'PHONE', phoneE164: OTHER, label: 'Register', source: 'CAPTION' });
    const loneApplied = await applyPostReextraction(moderator.id, (await makeJob(lonePost, [rawEvent(loneName, '2026-09-16')])).id);
    assert.ok('summary' in loneApplied, JSON.stringify(loneApplied));
    assert.deepStrictEqual(await phonesOf(lone.id), [OTHER]);
  });
});
