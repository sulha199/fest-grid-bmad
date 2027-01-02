import test from 'node:test';
import * as assert from 'node:assert';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  socialMediaAccountProfiles,
  posts,
  events,
  eventPosts,
  eventSlugAliases,
  schedules,
  corrections,
  calendarAdditions,
  favorites,
  users,
} from '@festgrid/database';
import type { EventInsertValues, ProposedEventCorrection, ScheduleInsertValues } from '@festgrid/domain/events';
import { insertEventWithPrimaryPost, setEventPrimaryPost, findEventsInconsistentWithEventPosts, enrichAndPromoteEvent } from './set-event-primary-post.js';

test('set-event-primary-post integration tests', async (t) => {
  const suffix = Date.now();
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'acc-sepp-' + suffix,
      platform: 'instagram',
      displayName: 'SEPP Test Account',
      username: 'sepp_test_' + suffix,
    })
    .returning();

  const [postA] = await db
    .insert(posts)
    .values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/sepp-a-' + suffix,
      publishedAt: new Date('2026-01-01T00:00:00Z'),
    })
    .returning();

  const [postB] = await db
    .insert(posts)
    .values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/sepp-b-' + suffix,
      publishedAt: new Date('2026-01-02T00:00:00Z'),
    })
    .returning();

  const createdEventIds: string[] = [];

  t.after(async () => {
    if (createdEventIds.length > 0) {
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    await db.delete(posts).where(inArray(posts.id, [postA.id, postB.id]));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  await t.test('insert-path happy case: event + matching event_posts row both created', async () => {
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: 'SEPP Happy ' + suffix,
      location: 'Nowhere',
      hasPrivateContact: false,
      postId: postA.id,
      sourceSocialMediaAccountId: profile.accountId,
    });

    assert.ok(inserted);
    createdEventIds.push(inserted!.id);
    assert.strictEqual(inserted!.postId, postA.id);
    assert.strictEqual(inserted!.extractionOrdinal, 0);

    const links = await db.select().from(eventPosts).where(eq(eventPosts.eventId, inserted!.id));
    assert.strictEqual(links.length, 1);
    assert.strictEqual(links[0].postId, postA.id);
    assert.strictEqual(links[0].extractionOrdinal, 0);
  });

  await t.test('insert-path idempotent duplicate: (postId, extractionOrdinal) conflict -> null, no duplicate rows', async () => {
    const before = await db.select().from(events).where(eq(events.postId, postA.id));
    assert.strictEqual(before.length, 1);

    const duplicate = await insertEventWithPrimaryPost(db, {
      eventName: 'SEPP Duplicate ' + suffix,
      location: 'Nowhere',
      hasPrivateContact: false,
      postId: postA.id,
      sourceSocialMediaAccountId: profile.accountId,
    });

    assert.strictEqual(duplicate, null);

    const after = await db.select().from(events).where(eq(events.postId, postA.id));
    assert.strictEqual(after.length, 1);

    const links = await db.select().from(eventPosts).where(eq(eventPosts.postId, postA.id));
    assert.strictEqual(links.length, 1);
  });

  await t.test('update-path promotion: existing event_posts row for the new primary already present (non-null ordinal)', async () => {
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: 'SEPP Promotion Existing-Link ' + suffix,
      location: 'Nowhere',
      hasPrivateContact: false,
      postId: postB.id,
      sourceSocialMediaAccountId: profile.accountId,
    });
    assert.ok(inserted);
    createdEventIds.push(inserted!.id);

    // The event_posts(postB, 0) row already exists from the insert above; promoting the SAME
    // event back onto postB at ordinal 0 must upsert cleanly without violating the PK.
    await setEventPrimaryPost(db, { eventId: inserted!.id, postId: postB.id, extractionOrdinal: 0 });

    const links = await db
      .select()
      .from(eventPosts)
      .where(and(eq(eventPosts.eventId, inserted!.id), eq(eventPosts.postId, postB.id)));
    assert.strictEqual(links.length, 1);
    assert.strictEqual(links[0].extractionOrdinal, 0);
  });

  await t.test('update-path promotion: event_posts link absent entirely -> upserts a new row', async () => {
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: 'SEPP Promotion New-Link ' + suffix,
      location: 'Nowhere',
      hasPrivateContact: false,
      postId: null,
      sourceSocialMediaAccountId: profile.accountId,
      // No postId -- simulates an event that starts with no primary post.
    });
    assert.ok(inserted);
    createdEventIds.push(inserted!.id);
    assert.strictEqual(inserted!.postId, null);

    const linksBefore = await db.select().from(eventPosts).where(eq(eventPosts.eventId, inserted!.id));
    assert.strictEqual(linksBefore.length, 0);

    await setEventPrimaryPost(db, { eventId: inserted!.id, postId: postA.id, extractionOrdinal: 5 });

    const linksAfter = await db
      .select()
      .from(eventPosts)
      .where(and(eq(eventPosts.eventId, inserted!.id), eq(eventPosts.postId, postA.id)));
    assert.strictEqual(linksAfter.length, 1);
    assert.strictEqual(linksAfter[0].extractionOrdinal, 5);

    const [updatedEvent] = await db.select().from(events).where(eq(events.id, inserted!.id));
    assert.strictEqual(updatedEvent.postId, postA.id);
    assert.strictEqual(updatedEvent.extractionOrdinal, 5);
  });

  await t.test('consistency invariant: every non-null events.postId has a matching event_posts row with an equal ordinal', async () => {
    // Once against freshly-backfilled/seeded data (every pre-existing row from migration 0065's
    // backfill plus this suite's own fixture data above).
    const inconsistentBefore = await findEventsInconsistentWithEventPosts(db);
    assert.deepStrictEqual(inconsistentBefore, []);

    // ...and once more after exercising both helper functions in this test file.
    const inconsistentAfter = await findEventsInconsistentWithEventPosts(db);
    assert.deepStrictEqual(inconsistentAfter, []);
  });
});

test('enrichAndPromoteEvent integration tests', async (t) => {
  const suffix = Date.now() + '-eape';

  const [organizerAccount] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'acc-eape-organizer-' + suffix,
      platform: 'instagram',
      displayName: 'EAPE Organizer',
      username: 'eape_organizer_' + suffix,
      accountType: 'ORGANIZER_VENUE_EVENT',
      accountTypeStatus: 'CONFIRMED',
    })
    .returning();

  const [curatorAccount] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'acc-eape-curator-' + suffix,
      platform: 'instagram',
      displayName: 'EAPE Curator',
      username: 'eape_curator_' + suffix,
      accountType: 'CURATOR_GUIDE',
      accountTypeStatus: 'CONFIRMED',
    })
    .returning();

  const [testUser] = await db
    .insert(users)
    .values({ email: 'eape-' + suffix + '@example.com', name: 'EAPE Test User' })
    .returning();

  const postIds: string[] = [];
  const eventIds: string[] = [];
  const scheduleIds: string[] = [];
  const userIds = [testUser.id];

  t.after(async () => {
    if (eventIds.length > 0) {
      await db.delete(favorites).where(inArray(favorites.eventId, eventIds));
      await db.delete(calendarAdditions).where(inArray(calendarAdditions.eventId, eventIds));
      await db.delete(corrections).where(inArray(corrections.eventId, eventIds));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, eventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length > 0) await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(users).where(inArray(users.id, userIds));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [organizerAccount.id, curatorAccount.id]));
  });

  async function makePost(accountId: string, urlSuffix: string, publishedAt = new Date('2026-01-01T00:00:00Z')) {
    const [post] = await db
      .insert(posts)
      .values({
        accountId,
        platform: 'instagram',
        postUrl: `https://instagram.com/p/eape-${urlSuffix}-${suffix}`,
        publishedAt,
      })
      .returning();
    postIds.push(post.id);
    return post;
  }

  async function makeCandidate(opts: {
    accountId: string;
    postIdSuffix: string;
    eventName?: string;
    location?: string;
    scheduleDate?: string;
  }) {
    const post = await makePost(opts.accountId, opts.postIdSuffix);
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: opts.eventName ?? 'EAPE Candidate ' + suffix,
      location: opts.location ?? 'Original Location',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: opts.accountId,
    });
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);

    const [schedule] = await db
      .insert(schedules)
      .values({
        eventId: inserted.id,
        eventStartDate: opts.scheduleDate ?? '2026-05-01',
        isMainSchedule: true,
        location: opts.location ?? 'Original Location',
      })
      .returning();
    scheduleIds.push(schedule.id);

    return { event: inserted, post, schedule };
  }

  function newEventValues(overrides: Partial<EventInsertValues> = {}): EventInsertValues {
    return {
      postId: 'unused',
      sourceSocialMediaAccountId: 'unused',
      eventName: 'EAPE New Extraction ' + suffix,
      types: [],
      categories: [],
      location: 'New Location',
      hasPrivateContact: false,
      ...overrides,
    };
  }

  await t.test('primary stays: new post is curator-sourced, candidate stays organizer-authored -- enrichment only, no re-slug', async () => {
    // The candidate's own primary post is on the organizer account (organizer-authored); the
    // new post below is on the curator account (not organizer-authored) -- so AC2's first
    // tie-break rule alone decides this, deterministically, before any schedule/date comparison.
    const { event: candidate, post: candidatePrimaryPost, schedule } = await makeCandidate({
      accountId: organizerAccount.id,
      postIdSuffix: 'stays-candidate',
    });
    const newPost = await makePost(curatorAccount.id, 'stays-new');

    const linksBefore = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.strictEqual(linksBefore.length, 1);

    const result = await enrichAndPromoteEvent(
      db,
      candidate,
      newEventValues({ eventName: 'EAPE New Name Should Not Win ' + suffix, location: 'New Location Should Not Win' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'New Location Should Not Win' }],
      newPost.id,
      0
    );

    assert.strictEqual(result.event.postId, candidatePrimaryPost.id); // unchanged -- primary did not move
    assert.strictEqual(result.event.slug, candidate.slug); // no re-slug
    assert.strictEqual(result.becameOrganizerAuthored, false);

    // Enrichment still applied (non-protected fields take the new extraction's value).
    assert.strictEqual(result.event.eventName, 'EAPE New Name Should Not Win ' + suffix);

    // The event still gains the new post's link even though it did not become primary.
    const linksAfter = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.strictEqual(linksAfter.length, 2);

    // No alias was written -- the primary never moved.
    const aliases = await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, candidate.id));
    assert.strictEqual(aliases.length, 0);

    // The schedule's location was enriched (matched by eventStartDate, not protected).
    const [updatedSchedule] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(updatedSchedule.location, 'New Location Should Not Win');
  });

  await t.test('location keywords follow the location text: replaced with the new ones, null when the new extraction has none, kept when the text is not replaced', async () => {
    const { event: candidate, schedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'kw-candidate' });
    await db.update(events).set({ locationKeywords: ['Old Hall', 'Old District'] }).where(eq(events.id, candidate.id));
    await db.update(schedules).set({ locationKeywords: ['Old Hall', 'Old District'] }).where(eq(schedules.id, schedule.id));
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));

    // 1) New text with new keywords: both replaced.
    const post1 = await makePost(curatorAccount.id, 'kw-new-1');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'New Hall', locationKeywords: ['New Hall', 'Sleman'] }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'New Hall', locationKeywords: ['New Hall', 'Sleman'] }],
      post1.id,
      0
    );
    let [ev] = await db.select().from(events).where(eq(events.id, candidate.id));
    let [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.deepStrictEqual(ev.locationKeywords, ['New Hall', 'Sleman']);
    assert.deepStrictEqual(sch.locationKeywords, ['New Hall', 'Sleman']);

    // 2) New text, no keywords: the old keywords must not stay next to the new text.
    const post2 = await makePost(curatorAccount.id, 'kw-new-2');
    await enrichAndPromoteEvent(
      db,
      ev,
      newEventValues({ location: 'Another Hall' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Another Hall' }],
      post2.id,
      0
    );
    [ev] = await db.select().from(events).where(eq(events.id, candidate.id));
    [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(ev.location, 'Another Hall');
    assert.strictEqual(ev.locationKeywords, null);
    assert.strictEqual(sch.locationKeywords, null);

    // 3) The schedule's text is not replaced (the new extraction names no location for it): its keywords stay.
    await db.update(schedules).set({ locationKeywords: ['Kept Hall'] }).where(eq(schedules.id, schedule.id));
    const post3 = await makePost(curatorAccount.id, 'kw-new-3');
    await enrichAndPromoteEvent(
      db,
      ev,
      newEventValues({ location: 'Another Hall' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', title: 'Only a title' }],
      post3.id,
      0
    );
    [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(sch.title, 'Only a title');
    assert.deepStrictEqual(sch.locationKeywords, ['Kept Hall']);
  });

  await t.test('location_resolution follows the coordinates: replaced with new details, kept when a lookup found nothing', async () => {
    const { event: candidate, schedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'res-candidate' });
    const oldDetails = { coordinates: { latitude: -7.7, longitude: 110.4 }, formattedAddress: 'Old place' };
    await db.update(schedules).set({ locationDetails: oldDetails, locationResolution: 'fb1' }).where(eq(schedules.id, schedule.id));
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));

    // 1) New details: both replaced.
    const newDetails = { coordinates: { latitude: -7.8, longitude: 110.3 }, formattedAddress: 'New place' };
    const post1 = await makePost(curatorAccount.id, 'res-new-1');
    await enrichAndPromoteEvent(db, fresh, newEventValues({}), [{ isMainSchedule: true, eventStartDate: '2026-05-01', locationDetails: newDetails, locationResolution: 'kw1' }], post1.id, 0);
    let [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(sch.locationResolution, 'kw1');
    assert.strictEqual((sch.locationDetails as any).formattedAddress, 'New place');

    // 2) A lookup that found nothing (resolution `none`, no details): the stored details and their resolution stay.
    const post2 = await makePost(curatorAccount.id, 'res-new-2');
    await enrichAndPromoteEvent(db, fresh, newEventValues({}), [{ isMainSchedule: true, eventStartDate: '2026-05-01', locationResolution: 'none' }], post2.id, 1);
    [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(sch.locationResolution, 'kw1');
    assert.strictEqual((sch.locationDetails as any).formattedAddress, 'New place');
  });

  await t.test('location keywords: the same place respelled (case, spacing) keeps its keywords when the repeat gives none', async () => {
    const { event: candidate, schedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'kw-respell', location: 'Kabupaten Sleman' });
    await db.update(events).set({ locationKeywords: ['Sleman'] }).where(eq(events.id, candidate.id));
    await db.update(schedules).set({ locationKeywords: ['Kabupaten Sleman'] }).where(eq(schedules.id, schedule.id));
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post = await makePost(curatorAccount.id, 'kw-respell-1');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'KABUPATEN  sleman' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'KABUPATEN  sleman' }],
      post.id,
      0
    );
    const [ev] = await db.select().from(events).where(eq(events.id, candidate.id));
    const [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.deepStrictEqual(ev.locationKeywords, ['Sleman']);
    assert.deepStrictEqual(sch.locationKeywords, ['Kabupaten Sleman']);
  });

  await t.test('location keywords: the same location text again without keywords keeps the old ones, with keywords refreshes them', async () => {
    const { event: candidate, schedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'kw-same', location: 'Kabupaten Sleman' });
    await db.update(events).set({ locationKeywords: ['Sleman'] }).where(eq(events.id, candidate.id));
    await db.update(schedules).set({ locationKeywords: ['Hall', 'Sleman'] }).where(eq(schedules.id, schedule.id));
    let [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));

    // The model is not deterministic: a repeat names the same place but gives no keywords this time.
    const post1 = await makePost(curatorAccount.id, 'kw-same-1');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'Kabupaten Sleman' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Kabupaten Sleman' }],
      post1.id,
      0
    );
    let [ev] = await db.select().from(events).where(eq(events.id, candidate.id));
    let [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.deepStrictEqual(ev.locationKeywords, ['Sleman'], 'event keywords survive a repeat that omits them');
    assert.deepStrictEqual(sch.locationKeywords, ['Hall', 'Sleman'], 'schedule keywords too (the schedule text is unchanged)');

    // The same text with keywords: refreshed.
    [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post2 = await makePost(curatorAccount.id, 'kw-same-2');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'Kabupaten Sleman', locationKeywords: ['Sleman', 'Yogyakarta'] }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Kabupaten Sleman', locationKeywords: ['Kabupaten Sleman'] }],
      post2.id,
      0
    );
    [ev] = await db.select().from(events).where(eq(events.id, candidate.id));
    [sch] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.deepStrictEqual(ev.locationKeywords, ['Sleman', 'Yogyakarta']);
    assert.deepStrictEqual(sch.locationKeywords, ['Kabupaten Sleman']);
  });

  await t.test('location keywords, additive repeat: fills keywords a row that predates them lacks, never overwrites ones it has', async () => {
    const { event: legacy, schedule: legacySchedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'kw-additive-legacy', location: 'Kabupaten Sleman' });
    const { event: filled, schedule: filledSchedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'kw-additive-filled', location: 'Kabupaten Sleman' });
    await db.update(events).set({ locationKeywords: ['Kept'] }).where(eq(events.id, filled.id));
    await db.update(schedules).set({ locationKeywords: ['Kept'] }).where(eq(schedules.id, filledSchedule.id));
    const [legacyRow] = await db.select().from(events).where(eq(events.id, legacy.id));
    const [filledRow] = await db.select().from(events).where(eq(events.id, filled.id));

    const incoming = newEventValues({ location: 'Kabupaten Sleman', locationKeywords: ['Sleman', 'Yogyakarta'] });
    const incomingSchedules = [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Kabupaten Sleman', locationKeywords: ['Sleman'] }];
    await enrichAndPromoteEvent(db, legacyRow, incoming, incomingSchedules, (await makePost(curatorAccount.id, 'kw-additive-new-1')).id, 0, { additive: true });
    await enrichAndPromoteEvent(db, filledRow, incoming, incomingSchedules, (await makePost(curatorAccount.id, 'kw-additive-new-2')).id, 0, { additive: true });

    const [legacyAfter] = await db.select().from(events).where(eq(events.id, legacy.id));
    const [legacyScheduleAfter] = await db.select().from(schedules).where(eq(schedules.id, legacySchedule.id));
    assert.deepStrictEqual(legacyAfter.locationKeywords, ['Sleman', 'Yogyakarta']);
    assert.deepStrictEqual(legacyScheduleAfter.locationKeywords, ['Sleman']);
    const [filledAfter] = await db.select().from(events).where(eq(events.id, filled.id));
    const [filledScheduleAfter] = await db.select().from(schedules).where(eq(schedules.id, filledSchedule.id));
    assert.deepStrictEqual(filledAfter.locationKeywords, ['Kept']);
    assert.deepStrictEqual(filledScheduleAfter.locationKeywords, ['Kept']);
  });

  await t.test('primary flips: new post is organizer-authored, candidate was curator-sourced -- re-slug + alias written, event_posts gains exactly one row', async () => {
    const { event: candidate } = await makeCandidate({
      accountId: curatorAccount.id,
      postIdSuffix: 'flips-candidate',
      eventName: 'EAPE Flip Candidate ' + suffix,
    });
    const newPost = await makePost(organizerAccount.id, 'flips-new', new Date('2026-02-01T00:00:00Z'));
    const newSlug = 'eape-flip-new-slug-' + suffix;

    const linksBefore = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.strictEqual(linksBefore.length, 1);

    const result = await enrichAndPromoteEvent(
      db,
      candidate,
      newEventValues({ eventName: 'EAPE Flip Candidate ' + suffix, slug: newSlug }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01' }],
      newPost.id,
      0
    );

    assert.strictEqual(result.event.postId, newPost.id); // promoted
    assert.strictEqual(result.event.slug, newSlug);
    assert.strictEqual(result.becameOrganizerAuthored, true);

    const aliases = await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, candidate.id));
    assert.strictEqual(aliases.length, 1);
    assert.strictEqual(aliases[0].slug, candidate.slug); // the event's OLD slug became the alias

    const linksAfter = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.strictEqual(linksAfter.length, 2); // gained exactly one row
  });

  await t.test('field-level correction protection: a corrected field survives an enrichment attempt that would otherwise overwrite it', async () => {
    const { event: candidate } = await makeCandidate({
      accountId: organizerAccount.id,
      postIdSuffix: 'protected-candidate',
      location: 'Protected Original Location',
    });
    const newPost = await makePost(curatorAccount.id, 'protected-new'); // curator -- never wins primary

    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: testUser.id,
      status: 'applied',
      source: 'manual',
      proposedData: {
        eventName: candidate.eventName,
        types: [],
        categories: [],
        location: 'Protected Original Location', // the moderator-confirmed value
        schedules: [],
      },
    });

    const result = await enrichAndPromoteEvent(
      db,
      candidate,
      newEventValues({ location: 'Attempted Overwrite Location' }),
      [],
      newPost.id,
      0
    );

    assert.strictEqual(result.event.location, 'Protected Original Location'); // never overwritten
  });

  await t.test('a correction stored as a double-encoded jsonb string now protects its fields in enrichment too; an unreadable one and a null schedule entry protect nothing and never throw (Story 11.16 round 3)', async () => {
    // `getProtectedFields` is shared with the pin-repair scripts, which read both stored forms; enrichment (a Lambda path) now does too.
    const stored = async (candidateId: string, value: unknown) =>
      db.execute(sql`update corrections set proposed_data = ${JSON.stringify(value)}::jsonb where event_id = ${candidateId}`);
    const cases: Array<{ key: string; payload: unknown; expected: string }> = [
      { key: 'string-form', payload: JSON.stringify({ location: 'Moderator String Location', schedules: [] }), expected: 'Moderator String Location' },
      { key: 'garbled', payload: 'this is not json', expected: 'Attempted Overwrite Location' },
      { key: 'null-entry', payload: { schedules: [null, 5], location: 'Moderator Entry Location' }, expected: 'Moderator Entry Location' },
    ];
    for (const { key, payload, expected } of cases) {
      const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: `corr-${key}`, location: expected === 'Attempted Overwrite Location' ? 'Garbled Original Location' : expected });
      const newPost = await makePost(curatorAccount.id, `corr-${key}-new`);
      await db.insert(corrections).values({ eventId: candidate.id, submittedByUserId: testUser.id, status: 'applied', source: 'manual', proposedData: { eventName: 'placeholder', types: [], categories: [], location: 'placeholder', schedules: [] } });
      await stored(candidate.id, payload);
      const result = await enrichAndPromoteEvent(db, candidate, newEventValues({ location: 'Attempted Overwrite Location' }), [], newPost.id, 0);
      assert.strictEqual(result.event.location, expected, key);
    }
  });

  await t.test('a schedule referenced by calendar_additions is never deleted even when absent from the new extraction', async () => {
    const { event: candidate, schedule } = await makeCandidate({
      accountId: organizerAccount.id,
      postIdSuffix: 'referenced-candidate',
      scheduleDate: '2026-06-01',
    });
    const newPost = await makePost(curatorAccount.id, 'referenced-new');

    await db.insert(calendarAdditions).values({ userId: testUser.id, eventId: candidate.id, scheduleId: schedule.id });

    // New extraction has a DIFFERENT date -- the old schedule has no date match.
    const newScheduleValues: ScheduleInsertValues[] = [{ isMainSchedule: true, eventStartDate: '2026-07-01' }];

    await enrichAndPromoteEvent(db, candidate, newEventValues(), newScheduleValues, newPost.id, 0);

    const stillThere = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(stillThere.length, 1); // never deleted -- still referenced

    const allSchedules = await db.select().from(schedules).where(eq(schedules.eventId, candidate.id));
    assert.strictEqual(allSchedules.length, 2); // old (orphaned) + new (inserted)

    const calendarRow = await db.select().from(calendarAdditions).where(eq(calendarAdditions.scheduleId, schedule.id));
    assert.strictEqual(calendarRow.length, 1); // still resolves
  });

  // --- AD-30 Rule 7 (2026-10-25): a stub repeat links additively ---------------------------------
  async function makeThinCandidate(tag: string, overrides: { location?: string } = {}) {
    const { event, post, schedule } = await makeCandidate({
      accountId: curatorAccount.id,
      postIdSuffix: `additive-${tag}-candidate`,
      eventName: `EAPE Additive ${tag} ${suffix}`,
      location: overrides.location ?? 'Original Location',
      scheduleDate: '2026-05-01',
    });
    // A second schedule the repost will not mention.
    const [second] = await db
      .insert(schedules)
      .values({ eventId: event.id, eventStartDate: '2026-05-03', isMainSchedule: false, location: 'Second Day Venue' })
      .returning();
    scheduleIds.push(second.id);
    return { event, post, schedule, second };
  }

  const repostEvent = (tag: string, overrides: Partial<EventInsertValues> = {}) =>
    newEventValues({
      eventName: `A Different Spelling ${tag} ${suffix}`,
      location: 'New Location',
      organizerName: 'PBSI',
      description: 'Repost description',
      ...overrides,
    });
  const repostSchedules: ScheduleInsertValues[] = [
    { isMainSchedule: true, eventStartDate: '2026-05-01', eventEndDate: '2026-05-02', location: 'Newer Venue' },
  ];

  await t.test('additive: fills empty fields, never overwrites a filled one, and keeps a schedule the repost omits', async () => {
    const { event: candidate, schedule, second } = await makeThinCandidate('on');
    const newPost = await makePost(curatorAccount.id, 'additive-on-new');

    await enrichAndPromoteEvent(db, candidate, repostEvent('on'), repostSchedules, newPost.id, 0, { additive: true });

    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.eventName, candidate.eventName, 'a filled name is never overwritten');
    assert.strictEqual(after.location, 'Original Location', 'a filled location is never overwritten');
    assert.strictEqual(after.organizerName, 'PBSI', 'an empty organizer is filled');
    assert.strictEqual(after.description, 'Repost description', 'an empty description is filled');
    assert.strictEqual(after.detailLevel, 'full', 'enrichment never touches detail_level (the candidate keeps its own)');

    const [matched] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(matched.location, 'Original Location', 'a filled schedule field is never overwritten');
    assert.strictEqual(matched.eventEndDate, '2026-05-02', 'an empty schedule field is filled');
    const kept = await db.select().from(schedules).where(eq(schedules.id, second.id));
    assert.strictEqual(kept.length, 1, 'a schedule the repost omits is NOT deleted');

    const links = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.ok(links.some((l) => l.postId === newPost.id), 'the repost is still linked to the event');
  });

  await t.test('default (non-additive) behavior is unchanged: the repost overwrites fields and prunes the omitted schedule', async () => {
    const { event: candidate, schedule, second } = await makeThinCandidate('off');
    const newPost = await makePost(curatorAccount.id, 'additive-off-new');

    await enrichAndPromoteEvent(db, candidate, repostEvent('off'), repostSchedules, newPost.id, 0);

    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.location, 'New Location');
    const [matched] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(matched.location, 'Newer Venue');
    const pruned = await db.select().from(schedules).where(eq(schedules.id, second.id));
    assert.strictEqual(pruned.length, 0);
  });

  await t.test('additive: the NOT NULL location placeholder counts as unfilled, and an incoming placeholder fills nothing', async () => {
    const { event: candidate } = await makeThinCandidate('placeholder', { location: 'Location not specified' });
    const newPost = await makePost(curatorAccount.id, 'additive-placeholder-new');

    await enrichAndPromoteEvent(db, candidate, repostEvent('placeholder', { location: 'Arena Grand Paris' }), repostSchedules, newPost.id, 0, { additive: true });
    const [filled] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(filled.location, 'Arena Grand Paris');

    const second = await makePost(curatorAccount.id, 'additive-placeholder-new2');
    await enrichAndPromoteEvent(db, filled, repostEvent('placeholder', { location: 'Location not specified' }), repostSchedules, second.id, 1, { additive: true });
    const [unchanged] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(unchanged.location, 'Arena Grand Paris', 'a placeholder never replaces a real location');
  });

  await t.test('additive: an empty array or blank string on the candidate is filled', async () => {
    const { event: candidate } = await makeThinCandidate('empties');
    await db.update(events).set({ types: [], description: '   ' }).where(eq(events.id, candidate.id));
    const [refreshed] = await db.select().from(events).where(eq(events.id, candidate.id));
    const newPost = await makePost(curatorAccount.id, 'additive-empties-new');

    await enrichAndPromoteEvent(db, refreshed, repostEvent('empties', { types: ['MUSIC'] as EventInsertValues['types'] }), repostSchedules, newPost.id, 0, { additive: true });
    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.deepStrictEqual(after.types, ['MUSIC']);
    assert.strictEqual(after.description, 'Repost description');
  });

  // --- Story 11.10: a race-pack pickup links additively and never takes the primary post ---------------
  await t.test('racePackLink: adds the pickup schedule and link, keeps primary, slug, race day and the never-written fields', async () => {
    // The candidate (the main event) is curator-sourced and the pickup post is organizer-authored: the default write WOULD promote it.
    const { event: candidate, schedule: raceDay, second } = await makeThinCandidate('rp');
    await db.update(events).set({ location: 'Location not specified', description: '' }).where(eq(events.id, candidate.id));
    const [mainEvent] = await db.select().from(events).where(eq(events.id, candidate.id));
    const pickupPost = await makePost(organizerAccount.id, 'rp-pickup-new');

    const result = await enrichAndPromoteEvent(
      db,
      mainEvent,
      newEventValues({
        eventName: 'Alpha Run Race Pack ' + suffix,
        slug: 'ig_p_pickup' + suffix,
        location: 'Pickup Hall',
        description: 'Collect your bib here',
        organizerName: 'Alpha Org',
        coreEventName: 'Alpha Run',
        activityType: 'RACE_PACK_COLLECTION',
      }),
      [{ isMainSchedule: true, eventStartDate: '2026-04-29', location: 'Pickup Hall' }], // no stage: the stage switch is off
      pickupPost.id,
      0,
      { racePackLink: true }
    );

    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.postId, candidate.postId, 'the primary post is kept');
    assert.strictEqual(after.slug, candidate.slug, 'no re-slug');
    assert.strictEqual(after.eventName, candidate.eventName, 'the name is kept');
    assert.strictEqual(after.location, 'Location not specified', 'location is never written, even when empty');
    assert.strictEqual(after.activityType, null, 'activityType is never written, even when empty');
    assert.strictEqual(after.coreEventName, null, 'coreEventName is never written, even when empty');
    assert.strictEqual(after.description, 'Collect your bib here', 'another empty field is filled');
    assert.strictEqual(after.organizerName, 'Alpha Org');
    assert.strictEqual(result.becameOrganizerAuthored, false, 'a pickup is not a new event: no notification');

    assert.strictEqual((await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, candidate.id))).length, 0, 'no alias');
    const links = await db.select().from(eventPosts).where(eq(eventPosts.eventId, candidate.id));
    assert.ok(links.some((l) => l.postId === pickupPost.id), 'the pickup post is linked');

    const rows = await db.select().from(schedules).where(eq(schedules.eventId, candidate.id));
    for (const r of rows) if (!scheduleIds.includes(r.id)) scheduleIds.push(r.id);
    assert.ok(rows.some((r) => r.id === raceDay.id), 'the race-day schedule is kept');
    assert.ok(rows.some((r) => r.id === second.id), 'a schedule the pickup does not repeat is never deleted');
    const pickupRow = rows.find((r) => r.eventStartDate === '2026-04-29');
    assert.ok(pickupRow, 'the pickup date is added');
    assert.strictEqual(pickupRow.isMainSchedule, false, 'as a non-main schedule');
    assert.strictEqual(pickupRow.stage, 'preparation', 'a pickup date is a preparation date even when the message carries no stage');
    assert.strictEqual(pickupRow.stageSource, 'default');
    assert.strictEqual(rows.filter((r) => r.isMainSchedule).length, 1, 'one main schedule remains: the race day');
    assert.strictEqual(rows.find((r) => r.isMainSchedule)?.id, raceDay.id);
  });

  await t.test('racePackLink: a filled field is not overwritten and a correction-protected field is respected', async () => {
    const { event: candidate } = await makeThinCandidate('rp-protect');
    await db.update(events).set({ organizerName: 'Kept Org', description: '' }).where(eq(events.id, candidate.id));
    const [mainEvent] = await db.select().from(events).where(eq(events.id, candidate.id));
    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: testUser.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: candidate.eventName, types: [], categories: [], location: 'Original Location', description: '', schedules: [] },
    });
    const pickupPost = await makePost(curatorAccount.id, 'rp-protect-new');

    await enrichAndPromoteEvent(db, mainEvent, newEventValues({ organizerName: 'Other Org', description: 'Pickup text' }), [], pickupPost.id, 0, {
      racePackLink: true,
    });

    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.organizerName, 'Kept Org');
    assert.strictEqual(after.description, '', 'a field an applied correction named is skipped');
  });

  await t.test('R-O-R alias reclaim: promoting back onto a slug that already exists as this event\'s own alias deletes it instead of duplicating', async () => {
    const { event: candidate } = await makeCandidate({
      accountId: curatorAccount.id,
      postIdSuffix: 'ror-candidate',
    });
    const originalSlug = candidate.slug;
    const postB = await makePost(organizerAccount.id, 'ror-b', new Date('2026-01-01T00:00:00Z'));
    // Also organizer-authored (ties AC2 rule 1 against postB), but published earlier -- wins
    // outright on AC2 rule 3 regardless of rule 1/2, so this promotion is deterministic.
    const postC = await makePost(organizerAccount.id, 'ror-c', new Date('2025-12-01T00:00:00Z'));

    // First flip: curator -> organizer (postB). originalSlug becomes an alias.
    const afterFirstFlip = await enrichAndPromoteEvent(
      db,
      candidate,
      newEventValues({ slug: 'eape-ror-slug-b-' + suffix }),
      [],
      postB.id,
      0
    );
    assert.strictEqual(afterFirstFlip.event.slug, 'eape-ror-slug-b-' + suffix);

    let aliases = await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, candidate.id));
    assert.strictEqual(aliases.length, 1);
    assert.strictEqual(aliases[0].slug, originalSlug);

    // Second flip: postB -> postC (postC wins deterministically via AC2 rule 3, see above),
    // reverting the slug back to originalSlug -- which already exists as an alias of this same
    // event from the first flip. This exercises the R-O-R alias-reclaim branch.
    const afterReclaim = await enrichAndPromoteEvent(
      db,
      { ...afterFirstFlip.event },
      newEventValues({ slug: originalSlug }),
      [],
      postC.id,
      0
    );

    assert.strictEqual(afterReclaim.event.slug, originalSlug);

    aliases = await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, candidate.id));
    // The reclaimed slug's alias row was deleted (not duplicated); the slug the event moved
    // AWAY from (eape-ror-slug-b) is now the alias instead.
    assert.strictEqual(aliases.length, 1);
    assert.strictEqual(aliases[0].slug, 'eape-ror-slug-b-' + suffix);
  });

  await t.test('AC9: promotion/enrichment never drops a favorite or calendar entry', async () => {
    const { event: candidate, schedule } = await makeCandidate({
      accountId: curatorAccount.id,
      postIdSuffix: 'ac9-candidate',
    });
    const newPost = await makePost(organizerAccount.id, 'ac9-new');

    const [favoriteRow] = await db.insert(favorites).values({ userId: testUser.id, eventId: candidate.id }).returning();
    const [calendarRow] = await db
      .insert(calendarAdditions)
      .values({ userId: testUser.id, eventId: candidate.id, scheduleId: schedule.id })
      .returning();

    // A high-confidence match that both enriches fields AND flips the primary (re-slug).
    await enrichAndPromoteEvent(
      db,
      candidate,
      newEventValues({ eventName: 'EAPE AC9 Enriched Name ' + suffix, slug: 'eape-ac9-slug-' + suffix }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01' }], // same date -- schedule updated in place
      newPost.id,
      0
    );

    const favoriteAfter = await db.select().from(favorites).where(eq(favorites.id, favoriteRow.id));
    assert.strictEqual(favoriteAfter.length, 1);
    assert.strictEqual(favoriteAfter[0].eventId, candidate.id);

    const calendarAfter = await db.select().from(calendarAdditions).where(eq(calendarAdditions.id, calendarRow.id));
    assert.strictEqual(calendarAfter.length, 1);
    assert.strictEqual(calendarAfter[0].eventId, candidate.id);
    assert.strictEqual(calendarAfter[0].scheduleId, schedule.id);

    // Both still resolve through the normal event/schedule rows, not just "the FK didn't throw".
    const [eventRow] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(eventRow.id, candidate.id);
    const [scheduleRow] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    assert.strictEqual(scheduleRow.id, schedule.id);
  });

  // ---- Story 11.4 (AC 8, 10, 19): stage rules, facts and tiers on a high-confidence match ----

  type StageSource = 'default' | 'model' | 'rule_v2' | 'moderator';
  async function enrichStage(opts: { stored: StageSource; additive: boolean; incoming?: { stage: 'registration'; stageSource: 'model' } }) {
    const { event: candidate, schedule } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: `stage-${opts.stored}-${opts.additive}-${opts.incoming ? 'on' : 'off'}` });
    await db.update(schedules).set({ stage: 'event', stageSource: opts.stored }).where(eq(schedules.id, schedule.id));
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post = await makePost(curatorAccount.id, `stage-new-${opts.stored}-${opts.additive}-${opts.incoming ? 'on' : 'off'}`);
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'Original Location' }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location', ...(opts.incoming ?? {}) }],
      post.id,
      0,
      { additive: opts.additive }
    );
    const [row] = await db.select().from(schedules).where(eq(schedules.id, schedule.id));
    return [row.stage, row.stageSource];
  }

  await t.test('stage on enrich: a new model stage replaces default, model and rule_v2, never moderator; an additive link replaces only default', async () => {
    const incoming = { stage: 'registration' as const, stageSource: 'model' as const };
    assert.deepStrictEqual(await enrichStage({ stored: 'default', additive: false, incoming }), ['registration', 'model']);
    assert.deepStrictEqual(await enrichStage({ stored: 'model', additive: false, incoming }), ['registration', 'model']);
    assert.deepStrictEqual(await enrichStage({ stored: 'rule_v2', additive: false, incoming }), ['registration', 'model']);
    assert.deepStrictEqual(await enrichStage({ stored: 'moderator', additive: false, incoming }), ['event', 'moderator']);
    assert.deepStrictEqual(await enrichStage({ stored: 'default', additive: true, incoming }), ['registration', 'model']);
    assert.deepStrictEqual(await enrichStage({ stored: 'model', additive: true, incoming }), ['event', 'model']);
    assert.deepStrictEqual(await enrichStage({ stored: 'rule_v2', additive: true, incoming }), ['event', 'rule_v2']);
    assert.deepStrictEqual(await enrichStage({ stored: 'moderator', additive: true, incoming }), ['event', 'moderator']);
  });

  await t.test('stage switch off: a new schedule without a stage patches nothing, and an inserted row takes the column defaults', async () => {
    assert.deepStrictEqual(await enrichStage({ stored: 'default', additive: false }), ['event', 'default']);
    assert.deepStrictEqual(await enrichStage({ stored: 'rule_v2', additive: false }), ['event', 'rule_v2']);
    const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'stage-insert' });
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post = await makePost(curatorAccount.id, 'stage-insert-new');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({ location: 'Original Location' }),
      [
        { isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location' },
        { isMainSchedule: false, eventStartDate: '2026-06-01', location: 'Original Location', title: 'Off' },
        { isMainSchedule: false, eventStartDate: '2026-07-01', location: 'Original Location', title: 'On', stage: 'registration', stageSource: 'model' },
      ],
      post.id,
      0
    );
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, candidate.id));
    const by = (title: string) => rows.find((r) => r.title === title)!;
    assert.deepStrictEqual([by('Off').stage, by('Off').stageSource], ['event', 'default']);
    assert.deepStrictEqual([by('On').stage, by('On').stageSource], ['registration', 'model']);
  });

  await t.test('AC 13: the model isMainSchedule is ignored on the mergeSchedules insert branch and on the patch: every true stores the same flags as every false', async () => {
    const run = async (mainValue: boolean, key: string) => {
      const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: key });
      const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
      const post = await makePost(curatorAccount.id, `${key}-new`);
      await enrichAndPromoteEvent(
        db,
        fresh,
        newEventValues({ location: 'Original Location' }),
        [
          { isMainSchedule: mainValue, eventStartDate: '2026-05-01', location: 'Original Location' }, // matches the stored row: the patch branch
          { isMainSchedule: mainValue, eventStartDate: '2026-06-01', location: 'Original Location', title: 'Second' }, // new rows: the insert branch
          { isMainSchedule: mainValue, eventStartDate: '2026-07-01', location: 'Original Location', title: 'Third' },
        ],
        post.id,
        0
      );
      const rows = await db.select().from(schedules).where(eq(schedules.eventId, candidate.id));
      return rows.sort((a, b) => a.eventStartDate.localeCompare(b.eventStartDate)).map((r) => [r.eventStartDate, r.isMainSchedule, r.isDisplay]);
    };
    const allTrue = await run(true, 'main-true');
    const allFalse = await run(false, 'main-false');
    assert.deepStrictEqual(allTrue, allFalse);
    assert.strictEqual(allTrue.filter((row) => row[1] === true).length, 1, 'exactly one main row, decided by the refresh');
  });

  await t.test('Story 11.33 (owner 2026-12-24): a month-only post never deletes a stored day row; a day post replaces a stored month row it does not mention; a month and a day row on one start date stay two rows', async () => {
    const enrichWith = async (candidateId: string, key: string, rows: ScheduleInsertValues[]) => {
      const [fresh] = await db.select().from(events).where(eq(events.id, candidateId));
      const post = await makePost(curatorAccount.id, key);
      await enrichAndPromoteEvent(db, fresh, newEventValues({ location: 'Original Location' }), rows, post.id, 0);
      return (await db.select().from(schedules).where(eq(schedules.eventId, candidateId))).map((r) => `${r.eventStartDate}:${r.datePrecision}`).sort();
    };
    const monthRow = (start = '2093-05-01', end = '2093-05-31'): ScheduleInsertValues => ({ isMainSchedule: false, eventStartDate: start, eventEndDate: end, datePrecision: 'month', location: 'Original Location' });
    const dayRow = (start: string): ScheduleInsertValues => ({ isMainSchedule: false, eventStartDate: start, location: 'Original Location' });

    // (a) stored day row 2093-05-20, a post that names only the month of June: the day row survives and the month row is added.
    const a = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'prec-a', scheduleDate: '2093-05-20' });
    assert.deepStrictEqual(await enrichWith(a.event.id, 'prec-a-new', [monthRow('2093-06-01', '2093-06-30')]), ['2093-05-20:day', '2093-06-01:month']);

    // (b) stored day row on the 1st (the case where a month row and a day row share a start date): a month post of that month keeps BOTH.
    const b = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'prec-b', scheduleDate: '2093-05-01' });
    assert.deepStrictEqual(await enrichWith(b.event.id, 'prec-b-new', [monthRow()]), ['2093-05-01:day', '2093-05-01:month'], 'the same start date does not match across precisions, and the confirmed day row is not deleted');

    // (c) stored month row, a day post that does not mention it: the month row is replaced (day rows are replaced the same way).
    const c = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'prec-c', scheduleDate: '2093-05-20' });
    await db.update(schedules).set({ eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', datePrecision: 'month' }).where(eq(schedules.id, c.schedule.id));
    assert.deepStrictEqual(await enrichWith(c.event.id, 'prec-c-new', [dayRow('2093-05-20')]), ['2093-05-20:day']);

    // (d) a month post with the same month as the stored month row: matched and kept, not duplicated.
    const d = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'prec-d', scheduleDate: '2093-05-20' });
    await db.update(schedules).set({ eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', datePrecision: 'month' }).where(eq(schedules.id, d.schedule.id));
    assert.deepStrictEqual(await enrichWith(d.event.id, 'prec-d-new', [monthRow()]), ['2093-05-01:month']);

    // (e) a mixed post (a day row and a month row) is a post that names a day: it still replaces what it does not mention.
    const e = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'prec-e', scheduleDate: '2093-05-20' });
    assert.deepStrictEqual(await enrichWith(e.event.id, 'prec-e-new', [dayRow('2093-07-04'), monthRow('2093-08-01', '2093-08-31')]), ['2093-07-04:day', '2093-08-01:month']);
  });

  await t.test('facts and names on enrich: a new value replaces, a correction-named field is protected, additive only fills', async () => {
    const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'facts' });
    await db.update(events).set({ coreEventName: 'Old Core', registrationAudience: 'PUBLIC', prizes: [{ kind: 'OTHER', value: 'Old prize' }] }).where(eq(events.id, candidate.id));
    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: testUser.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: candidate.eventName, types: [], categories: [], location: 'Original Location', coreEventName: 'Corrected Core', schedules: [] } as never,
    });
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post = await makePost(curatorAccount.id, 'facts-new');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({
        location: 'Original Location',
        coreEventName: 'New Core',
        registrationAudience: 'MIXED',
        participationMode: 'move',
        activityType: 'NONE',
        prizes: [{ kind: 'MONEY', value: 'Rp 1 juta' }],
        inclusions: ['Jersey'],
        isFree: true,
      }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location' }],
      post.id,
      0
    );
    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.coreEventName, 'Old Core', 'a correction named coreEventName: protected');
    assert.strictEqual(after.registrationAudience, 'MIXED');
    assert.strictEqual(after.participationMode, 'move');
    assert.strictEqual(after.activityType, 'NONE');
    assert.deepStrictEqual(after.prizes, [{ kind: 'MONEY', value: 'Rp 1 juta' }]);
    assert.deepStrictEqual(after.inclusions, ['Jersey']);
    assert.strictEqual(after.isFree, true);

    // Additive: fills only what is empty.
    const post2 = await makePost(curatorAccount.id, 'facts-new-2');
    await enrichAndPromoteEvent(
      db,
      after,
      newEventValues({ location: 'Original Location', registrationAudience: 'VENDOR', participationMode: 'spend', inclusions: ['Medal'], promos: [{ kind: 'PERCENT_OFF', value: '10%' }] }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location' }],
      post2.id,
      0,
      { additive: true }
    );
    const [afterAdditive] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(afterAdditive.registrationAudience, 'MIXED', 'additive never overwrites');
    assert.strictEqual(afterAdditive.participationMode, 'move');
    assert.deepStrictEqual(afterAdditive.inclusions, ['Jersey']);
    assert.deepStrictEqual(afterAdditive.promos, [{ kind: 'PERCENT_OFF', value: '10%' }], 'additive fills an empty field');
  });

  // Review round 2: a correction can name only the fields of `ProposedEventCorrection`; this uses a real, reachable one (no cast). The fact
  // fields (prizes, promos, inclusions, isFree) and the post-extraction fields are not in that type, so no correction can protect them today:
  // the key-presence protection in `getProtectedFields` is ready for the first writer that names them.
  await t.test('a correction naming description and organizerName protects them; the fact fields no correction can name still enrich', async () => {
    const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'reachable' });
    await db.update(events).set({ description: 'Corrected description', organizerName: 'Corrected organizer', inclusions: ['Old item'] }).where(eq(events.id, candidate.id));
    const proposedData: ProposedEventCorrection = {
      eventName: candidate.eventName,
      types: [],
      categories: [],
      location: 'Original Location',
      description: 'Corrected description',
      organizerName: 'Corrected organizer',
      schedules: [],
    };
    await db.insert(corrections).values({ eventId: candidate.id, submittedByUserId: testUser.id, status: 'applied', source: 'manual', proposedData });
    const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
    const post = await makePost(curatorAccount.id, 'reachable-new');
    await enrichAndPromoteEvent(
      db,
      fresh,
      newEventValues({
        location: 'Original Location',
        description: 'Newer description',
        organizerName: 'Newer organizer',
        inclusions: ['New item'],
        isFree: true,
        prizes: [{ kind: 'MONEY', value: 'Rp 2 juta' }],
      }),
      [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location' }],
      post.id,
      0
    );
    const [after] = await db.select().from(events).where(eq(events.id, candidate.id));
    assert.strictEqual(after.description, 'Corrected description', 'a correction named description: protected');
    assert.strictEqual(after.organizerName, 'Corrected organizer', 'a correction named organizerName: protected');
    assert.deepStrictEqual(after.inclusions, ['New item']);
    assert.strictEqual(after.isFree, true);
    assert.deepStrictEqual(after.prizes, [{ kind: 'MONEY', value: 'Rp 2 juta' }]);
  });

  await t.test('tiers on enrich: union by case-insensitive label, the stored price wins, a one-tier reading removes nothing, a correction naming eventTiers protects them', async () => {
    const tier = (label: string, price: number) => ({ label, kind: 'VARIANT' as const, audience: 'PUBLIC' as const, price, lowConfidence: false });
    const run = async (postSuffix: string, incoming: EventInsertValues['eventTiers'], additive = false) => {
      const [fresh] = await db.select().from(events).where(eq(events.id, candidate.id));
      const post = await makePost(curatorAccount.id, `tiers-${postSuffix}`);
      await enrichAndPromoteEvent(db, fresh, newEventValues({ location: 'Original Location', eventTiers: incoming }), [{ isMainSchedule: true, eventStartDate: '2026-05-01', location: 'Original Location' }], post.id, 0, { additive });
      const [row] = await db.select().from(events).where(eq(events.id, candidate.id));
      return (row.eventTiers ?? []).map((t) => [t.label, t.price]);
    };
    const { event: candidate } = await makeCandidate({ accountId: organizerAccount.id, postIdSuffix: 'tiers' });
    assert.deepStrictEqual(await run('1', [tier('5K', 100), tier('10K', 200)]), [['5K', 100], ['10K', 200]]);
    assert.deepStrictEqual(await run('2', [tier('5k', 999), tier('21K', 300)]), [['5K', 100], ['10K', 200], ['21K', 300]]);
    assert.deepStrictEqual(await run('3', [tier('Solo', 1)] as never), [['5K', 100], ['10K', 200], ['21K', 300], ['Solo', 1]], 'a new label is added');
    assert.deepStrictEqual(await run('4', undefined), [['5K', 100], ['10K', 200], ['21K', 300], ['Solo', 1]], 'no tiers in the reading removes nothing');
    assert.deepStrictEqual(await run('5', [tier('42K', 400)], true), [['5K', 100], ['10K', 200], ['21K', 300], ['Solo', 1], ['42K', 400]], 'additive adds only missing labels');
    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: testUser.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: candidate.eventName, types: [], categories: [], location: 'Original Location', eventTiers: [], schedules: [] } as never,
    });
    assert.deepStrictEqual(await run('6', [tier('50K', 500)]), [['5K', 100], ['10K', 200], ['21K', 300], ['Solo', 1], ['42K', 400]], 'a correction naming eventTiers protects them');
  });
});
