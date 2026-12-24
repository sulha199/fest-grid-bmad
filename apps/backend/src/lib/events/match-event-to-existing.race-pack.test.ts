import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { eq, inArray, or, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { db } from '../../db/client.js';
import {
  socialMediaAccountProfiles,
  posts,
  events,
  eventPosts,
  eventMatchCandidates,
  eventSlugAliases,
  schedules,
  postAccountAssociations,
  registrationOptions,
} from '@festgrid/database';
import type { EventInsertValues, ExtractedEventMessage, ScheduleInsertValues } from '@festgrid/domain/events';
import { DATE_WINDOW_DAYS, RACE_PACK_DATE_WINDOW_DAYS } from '@festgrid/domain/events';
import { EventType, EventCategory } from '@festgrid/shared-types';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { findMatchingEvent } from './match-event-to-existing.js';
import { buildCoreNameCondition } from './core-name-condition.js';
import { evaluateIngestionMatch } from '../ingestor/evaluate-ingestion-match.js';
import { writeIngestionDecision } from '../ingestor/write-ingestion-decision.js';

// Story 11.10: the race-pack search. Fictional names, accounts and fixed dates only; every row a test creates is deleted in `t.after`.
const UNRELATED_POST_ID = randomUUID();
const PICKUP = 'RACE_PACK_COLLECTION';

test('findMatchingEvent: race-pack search (Story 11.10)', async (t) => {
  const suffix = Date.now() + '-rp';

  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'acc-rp-main-' + suffix,
      platform: 'instagram',
      displayName: 'RP Organizer',
      username: 'rp_organizer_' + suffix,
      accountType: 'ORGANIZER_VENUE_EVENT',
      accountTypeStatus: 'CONFIRMED',
    })
    .returning();
  const [otherAccount] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'acc-rp-other-' + suffix,
      platform: 'instagram',
      displayName: 'RP Other',
      username: 'rp_other_' + suffix,
      accountType: 'ORGANIZER_VENUE_EVENT',
      accountTypeStatus: 'CONFIRMED',
    })
    .returning();

  const postIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    // Events the writer inserted (the pickup's own events) are found by their post.
    const written = postIds.length > 0 ? await db.select({ id: events.id }).from(events).where(inArray(events.postId, postIds)) : [];
    const allEventIds = Array.from(new Set([...eventIds, ...written.map((e) => e.id)]));
    if (allEventIds.length > 0) {
      await db
        .delete(eventMatchCandidates)
        .where(or(inArray(eventMatchCandidates.eventId, allEventIds), inArray(eventMatchCandidates.candidateEventId, allEventIds)));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, allEventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, allEventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, allEventIds));
      await db.delete(events).where(inArray(events.id, allEventIds));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [account.id, otherAccount.id]));
  });

  async function makePost(accountId: string, tag: string) {
    const [post] = await db
      .insert(posts)
      .values({
        accountId,
        platform: 'instagram',
        postUrl: `https://instagram.example/p/rp-${tag}-${suffix}`,
        publishedAt: new Date('2031-01-01T00:00:00Z'),
      })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId, role: 'PUBLISHER' });
    return post;
  }

  async function makeStoredEvent(opts: {
    tag: string;
    eventName: string;
    startDate: string;
    coreEventName?: string | null;
    activityType?: string | null;
    accountId?: string;
    location?: string | null;
    links?: { url: string }[] | null;
    deletedAt?: Date | null;
    description?: string;
  }) {
    const post = await makePost(opts.accountId ?? account.id, opts.tag);
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: opts.eventName,
      location: 'Stored Location',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: opts.accountId ?? account.id,
      coreEventName: opts.coreEventName ?? null,
      activityType: opts.activityType ?? null,
      links: opts.links ?? null,
      description: opts.description ?? null,
    } as never);
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);
    if (opts.deletedAt) await db.update(events).set({ deletedAt: opts.deletedAt }).where(eq(events.id, inserted.id));
    await db.insert(schedules).values({
      eventId: inserted.id,
      eventStartDate: opts.startDate,
      isMainSchedule: true,
      location: opts.location ?? null,
    });
    return { event: inserted, post };
  }

  const pickupEvent = (overrides: Partial<EventInsertValues> = {}): EventInsertValues =>
    ({
      postId: 'unused',
      sourceSocialMediaAccountId: account.accountId,
      eventName: `Alpha Run Pickup ${suffix}`,
      coreEventName: `Alpha Run ${suffix}`,
      activityType: PICKUP,
      types: [],
      categories: [],
      location: 'Pickup Hall',
      hasPrivateContact: false,
      ...overrides,
    }) as EventInsertValues;
  const pickupSchedule = (date: string, overrides: Partial<ScheduleInsertValues> = {}): ScheduleInsertValues => ({
    isMainSchedule: true,
    eventStartDate: date,
    ...overrides,
  });
  const source = (overrides: { postId?: string; accountId?: string } = {}) => ({
    postId: overrides.postId ?? UNRELATED_POST_ID,
    accountId: overrides.accountId ?? account.id,
    groupingReason: null,
  });

  await t.test('(a) a pickup 5 days before the main event is admitted on the core name: mid, racePackLink, race window', async () => {
    await makeStoredEvent({ tag: 'a', eventName: `Alpha Run ${suffix}`, coreEventName: `Alpha Run ${suffix}`, startDate: '2031-03-10' });
    const result = await findMatchingEvent(db, pickupEvent(), [pickupSchedule('2031-03-05')], source(), undefined);
    assert.ok(result, 'a main event 5 days away is admitted by the race window');
    assert.strictEqual(result.tier, 'mid');
    assert.strictEqual(result.signals.racePackLink, true);
    assert.strictEqual(result.signals.windowDays, RACE_PACK_DATE_WINDOW_DAYS);
    assert.strictEqual(result.signals.organizerMatch, true);
  });

  await t.test('(b) a stored main event without a core name is matched on its raw name', async () => {
    const { event } = await makeStoredEvent({ tag: 'b', eventName: `Bravo Trail Run ${suffix}`, coreEventName: null, startDate: '2031-04-10' });
    const result = await findMatchingEvent(
      db,
      pickupEvent({ coreEventName: `Bravo Trail Run ${suffix}`, eventName: `Bravo Trail Run Bib Pickup ${suffix}` }),
      [pickupSchedule('2031-04-08')],
      source(),
      undefined
    );
    assert.strictEqual(result?.candidate.id, event.id);
    assert.strictEqual(result?.signals.racePackLink, true);
  });

  await t.test('(c) a set core name is compared, not the raw name: a similar raw name does not match a different core name', async () => {
    await makeStoredEvent({
      tag: 'c',
      eventName: `Charlie Night Run ${suffix}`,
      coreEventName: `Zulu Marathon ${suffix}`,
      startDate: '2031-05-10',
    });
    const result = await findMatchingEvent(
      db,
      pickupEvent({ coreEventName: `Charlie Night Run ${suffix}`, eventName: `Charlie Night Run Pickup ${suffix}` }),
      [pickupSchedule('2031-05-03')],
      source(),
      undefined
    );
    assert.strictEqual(result, null);
  });

  await t.test('(d) boundary: exactly the window is admitted, one more day is not; an ordinary event keeps the 2-day window', async () => {
    const name = `Delta Run ${suffix}`;
    await makeStoredEvent({ tag: 'd', eventName: name, coreEventName: name, startDate: '2031-06-20' });
    const at = (date: string) =>
      findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule(date)], source(), undefined);
    assert.ok(await at('2031-06-13'), '7 days before is admitted');
    assert.ok(await at('2031-06-27'), '7 days after is admitted');
    assert.strictEqual(await at('2031-06-12'), null, '8 days before is not');

    const ordinary = (date: string) =>
      findMatchingEvent(db, pickupEvent({ coreEventName: null, activityType: null, eventName: name }), [pickupSchedule(date)], source(), undefined);
    assert.strictEqual(await ordinary('2031-06-17'), null, 'a non-race-pack event 3 days apart is NOT admitted');
    const near = await ordinary('2031-06-18');
    assert.ok(near, 'a non-race-pack event 2 days apart still is');
    assert.strictEqual(near.signals.racePackLink, false);
    assert.strictEqual(near.signals.windowDays, DATE_WINDOW_DAYS);
  });

  await t.test('(e) another pickup or a side activity is not a candidate of the race-pack search', async () => {
    const name = `Echo Run ${suffix}`;
    await makeStoredEvent({ tag: 'e1', eventName: name, coreEventName: name, activityType: PICKUP, startDate: '2031-07-20' });
    await makeStoredEvent({ tag: 'e2', eventName: name, coreEventName: name, activityType: 'SIDE_ACTIVITY', startDate: '2031-07-20' });
    const none = await findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule('2031-07-15')], source(), undefined);
    assert.strictEqual(none, null);
    // A `NONE` main event is a candidate.
    const { event } = await makeStoredEvent({ tag: 'e3', eventName: name, coreEventName: name, activityType: 'NONE', startDate: '2031-07-20' });
    const found = await findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule('2031-07-15')], source(), undefined);
    assert.strictEqual(found?.candidate.id, event.id);
  });

  await t.test('(f) the sibling guard and the deleted exclusion hold for the race-pack search', async () => {
    const name = `Foxtrot Run ${suffix}`;
    const { post } = await makeStoredEvent({ tag: 'f1', eventName: name, coreEventName: name, startDate: '2031-08-20' });
    const sibling = await findMatchingEvent(
      db,
      pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }),
      [pickupSchedule('2031-08-18')],
      source({ postId: post.id }),
      undefined
    );
    assert.strictEqual(sibling, null, 'an event already linked to the new item\'s own post is never a candidate');

    await makeStoredEvent({ tag: 'f2', eventName: name + ' Gone', coreEventName: name, startDate: '2031-09-20', deletedAt: new Date('2031-01-02T00:00:00Z') });
    const deleted = await findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule('2031-09-18')], source(), undefined);
    assert.strictEqual(deleted, null, 'a deleted event is never a candidate');
  });

  await t.test('(g) no main event: a repeat pickup falls back to the ordinary search and matches the first pickup', async () => {
    const name = `Golf Run Pickup ${suffix}`;
    const { event } = await makeStoredEvent({ tag: 'g', eventName: name, coreEventName: `Golf Run ${suffix}`, activityType: PICKUP, startDate: '2031-10-05' });
    const repeat = await findMatchingEvent(
      db,
      pickupEvent({ eventName: name, coreEventName: `Golf Run ${suffix}` }),
      [pickupSchedule('2031-10-05')],
      source(),
      undefined
    );
    assert.strictEqual(repeat?.candidate.id, event.id);
    assert.strictEqual(repeat?.signals.racePackLink, false, 'the candidate is a pickup, not a main event');
    assert.strictEqual(repeat?.signals.windowDays, DATE_WINDOW_DAYS);

    const lone = await findMatchingEvent(db, pickupEvent({ eventName: `Hotel Run Pickup ${suffix}`, coreEventName: `Hotel Run ${suffix}` }), [pickupSchedule('2031-10-25')], source(), undefined);
    assert.strictEqual(lone, null, 'a lone pickup has no candidate and is inserted as before');
  });

  await t.test('(h) a shared-link candidate outside the race window is capped at mid', async () => {
    const name = `India Run ${suffix}`;
    const link = { url: `https://register.example/india-run-${suffix}` };
    await makeStoredEvent({ tag: 'h', eventName: name, coreEventName: name, startDate: '2031-12-20', links: [link], location: 'India Park' });
    const result = await findMatchingEvent(
      db,
      pickupEvent({ coreEventName: name, eventName: name + ' Pickup', links: [link] as never }),
      [pickupSchedule('2031-11-20', { location: 'India Park' })],
      source(),
      undefined
    );
    assert.ok(result);
    assert.strictEqual(result.signals.scoredTier, 'high');
    assert.strictEqual(result.tier, 'mid', 'a high outside the window is capped as before');
    assert.strictEqual(result.signals.sharedLink, true);
  });

  await t.test('index shape (AC 3): bare indexed columns on the % legs, both partial GIN trigram indexes exist', async () => {
    const { sql: text } = new PgDialect().sqlToQuery(buildCoreNameCondition('alpha'));
    assert.match(text, /"core_event_name" % \$1/);
    assert.match(text, /"events"\."event_name" % \$2/);
    assert.match(text, /"core_event_name" IS NULL/);
    assert.ok(!/coalesce\(|lower\(|unaccent\(/i.test(text), 'no function is wrapped around either column in the % legs');

    const rows = (await db.execute(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE indexname IN ('idx_events_core_event_name_trgm', 'idx_events_event_name_trgm')`
    )) as unknown as Array<{ indexname: string; indexdef: string }>;
    assert.strictEqual(rows.length, 2);
    for (const row of rows) {
      assert.match(row.indexdef, /gin_trgm_ops/);
      assert.match(row.indexdef, /WHERE \(?\(?deleted_at IS NULL\)?\)?/);
    }
  });

  // --- the shared path and the merge -----------------------------------------------------------------
  const sourcePostFor = (post: { id: string }) => ({
    accountId: account.id,
    platform: 'instagram',
    platformPostId: null,
    platformPostType: null,
    postUrl: `https://instagram.example/p/rp-${post.id}`,
    originalPostUrl: null,
    groupingReason: null,
  });
  const pickupMessage = (postId: string, overrides: Partial<ExtractedEventMessage> = {}): ExtractedEventMessage => ({
    postId,
    sourceSocialMediaAccountId: account.accountId,
    eventName: `Juliet Run Race Pack ${suffix}`,
    coreEventName: `Juliet Run ${suffix}`,
    activityType: PICKUP,
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    location: 'Juliet Hall',
    links: [{ url: `https://register.example/juliet-${suffix}` }] as never,
    schedules: [{ isMainSchedule: true, eventStartDate: '2032-02-08', location: 'Juliet Park' }],
    ...overrides,
  });

  await t.test('a high pair merges additively: race day, name, slug, primary post and facts are kept; the pickup date is added', async () => {
    const main = await makeStoredEvent({
      tag: 'j',
      eventName: `Juliet Run ${suffix}`,
      coreEventName: `Juliet Run ${suffix}`,
      startDate: '2032-02-10',
      location: 'Juliet Park',
      links: [{ url: `https://register.example/juliet-${suffix}` }],
    });
    const pickupPost = await makePost(account.id, 'j-pickup');
    const message = pickupMessage(pickupPost.id);

    const evaluation = await evaluateIngestionMatch(db, message, sourcePostFor(pickupPost));
    assert.strictEqual(evaluation.match?.tier, 'high', 'organizer + shared link + same venue, 2 days apart, inside the race window');
    assert.strictEqual(evaluation.match?.signals.racePackLink, true);

    const written = await writeIngestionDecision(db, message, 0, evaluation);
    assert.strictEqual(written.inserted, true);
    assert.strictEqual(written.shouldNotify, false);
    assert.strictEqual(written.event?.id, main.event.id, 'no new event row: the main event is enriched');
    assert.strictEqual(written.dedupDecisionLog?.racePack, true);
    assert.strictEqual(written.dedupDecisionLog?.windowDays, RACE_PACK_DATE_WINDOW_DAYS);
    assert.ok(!JSON.stringify(written.dedupDecisionLog).includes('Juliet'), 'no name in the log line');

    const [after] = await db.select().from(events).where(eq(events.id, main.event.id));
    assert.strictEqual(after.postId, main.post.id, 'primary post kept');
    assert.strictEqual(after.slug, main.event.slug);
    assert.strictEqual(after.eventName, main.event.eventName);
    assert.strictEqual(after.coreEventName, `Juliet Run ${suffix}`);
    assert.strictEqual(after.activityType, null, 'a pickup does not turn a main event into a pickup');
    assert.strictEqual(after.location, 'Stored Location');
    assert.strictEqual((await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, main.event.id))).length, 0);
    assert.ok((await db.select().from(eventPosts).where(eq(eventPosts.eventId, main.event.id))).some((l) => l.postId === pickupPost.id));
    assert.strictEqual((await db.select().from(events).where(eq(events.postId, pickupPost.id))).length, 0, 'no pickup event row');

    const rows = await db.select().from(schedules).where(eq(schedules.eventId, main.event.id));
    const raceDay = rows.find((r) => r.eventStartDate === '2032-02-10');
    const pickupDay = rows.find((r) => r.eventStartDate === '2032-02-08');
    assert.strictEqual(raceDay?.isMainSchedule, true, 'the race day stays the main schedule');
    assert.ok(pickupDay && pickupDay.isMainSchedule === false, 'the pickup date is a non-main schedule');
    assert.strictEqual(raceDay?.isDisplay, true, 'the race day is still the display schedule');
    assert.strictEqual(pickupDay?.isDisplay, false, 'the pickup date is not a display schedule: the event shows the race day');
    assert.strictEqual(pickupDay?.stage, 'preparation');
  });

  await t.test('a pickup dated on a day the main event already has keeps that row: no place, no stage change, no extra row', async () => {
    const main = await makeStoredEvent({
      tag: 'm',
      eventName: `Mike Run ${suffix}`,
      coreEventName: `Mike Run ${suffix}`,
      startDate: '2032-05-10',
      location: null,
      links: [{ url: `https://register.example/mike-${suffix}` }],
    });
    const pickupPost = await makePost(account.id, 'm-pickup');
    const message = pickupMessage(pickupPost.id, {
      eventName: `Mike Run Race Pack ${suffix}`,
      coreEventName: `Mike Run ${suffix}`,
      links: [{ url: `https://register.example/mike-${suffix}` }] as never,
      schedules: [{ isMainSchedule: true, eventStartDate: '2032-05-10', location: 'Mike Pickup Hall', stage: 'preparation' } as never],
    });
    const evaluation = await evaluateIngestionMatch(db, message, sourcePostFor(pickupPost));
    assert.strictEqual(evaluation.match?.signals.racePackLink, true);
    if (evaluation.match?.tier !== 'high') return assert.fail('expected high (organizer, shared link, same date)');
    await writeIngestionDecision(db, message, 0, evaluation);
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, main.event.id));
    assert.strictEqual(rows.length, 1, 'the same-date pickup row is matched to the race day, not added');
    assert.strictEqual(rows[0].location, null, 'the pickup venue is not written on the race day');
    assert.notStrictEqual(rows[0].stage, 'preparation', 'the race day keeps its stage');
    assert.strictEqual(rows[0].isMainSchedule, true);
  });

  await t.test('a race-pack link still unions the pickup\'s registration options onto the main event (owner answer 2026-12-16)', async () => {
    const main = await makeStoredEvent({
      tag: 'r',
      eventName: `Romeo Run ${suffix}`,
      coreEventName: `Romeo Run ${suffix}`,
      startDate: '2032-10-10',
      location: 'Romeo Park',
      links: [{ url: `https://register.example/romeo-${suffix}` }],
    });
    const pickupPost = await makePost(account.id, 'r-pickup');
    const optionUrl = `https://forms.example/romeo-pickup-${suffix}`;
    const message = pickupMessage(pickupPost.id, {
      eventName: `Romeo Run Race Pack ${suffix}`,
      coreEventName: `Romeo Run ${suffix}`,
      links: [{ url: `https://register.example/romeo-${suffix}` }] as never,
      schedules: [{ isMainSchedule: true, eventStartDate: '2032-10-08', location: 'Romeo Park' }],
      registrationOptions: [{ type: 'LINK', label: null, url: optionUrl, source: 'CAPTION', lowConfidence: false }] as never,
    });
    const evaluation = await evaluateIngestionMatch(db, message, sourcePostFor(pickupPost));
    assert.strictEqual(evaluation.match?.tier, 'high', 'organizer + shared link + same venue, 2 days apart');
    assert.strictEqual(evaluation.match?.signals.racePackLink, true);
    await writeIngestionDecision(db, message, 0, evaluation);
    const options = await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, main.event.id));
    assert.ok(options.some((o) => o.url === optionUrl), 'the pickup\'s option lands on the main event');
  });

  await t.test('a main event reached through the ordinary fallback (core names differ, raw names match) is a race-pack link with window 2', async () => {
    const name = `Sierra Run ${suffix}`;
    const link = { url: `https://register.example/sierra-${suffix}` };
    const { event } = await makeStoredEvent({
      tag: 's',
      eventName: name,
      coreEventName: 'Tango Marathon',
      startDate: '2032-11-10',
      location: 'Sierra Park',
      links: [link],
    });
    const result = await findMatchingEvent(
      db,
      pickupEvent({ eventName: name, coreEventName: 'Uniform Night Run', links: [link] as never }),
      [pickupSchedule('2032-11-08', { location: 'Sierra Park' })],
      source(),
      undefined
    );
    assert.strictEqual(result?.candidate.id, event.id, 'the race-pack search (core names) misses it, the fallback (raw names) finds it');
    assert.strictEqual(result?.tier, 'high');
    assert.strictEqual(result?.signals.racePackLink, true, 'the candidate is a main event');
    assert.strictEqual(result?.signals.windowDays, DATE_WINDOW_DAYS);
  });

  await t.test('a stored main event whose core name is an empty string is matched on its raw name', async () => {
    const { event } = await makeStoredEvent({ tag: 'n', eventName: `November Run ${suffix}`, coreEventName: '', startDate: '2032-06-10' });
    const result = await findMatchingEvent(
      db,
      pickupEvent({ coreEventName: `November Run ${suffix}`, eventName: `November Run Pickup ${suffix}` }),
      [pickupSchedule('2032-06-08')],
      source(),
      undefined
    );
    assert.strictEqual(result?.candidate.id, event.id);
  });

  await t.test('a main event merged into another is not a candidate of the race-pack search', async () => {
    const name = `Oscar Run ${suffix}`;
    const winner = await makeStoredEvent({ tag: 'o1', eventName: 'Unrelated Winner ' + suffix, coreEventName: 'Unrelated Winner ' + suffix, startDate: '2032-07-30' });
    const merged = await makeStoredEvent({ tag: 'o2', eventName: name, coreEventName: name, startDate: '2032-07-10' });
    await db.update(events).set({ mergedIntoEventId: winner.event.id }).where(eq(events.id, merged.event.id));
    const result = await findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule('2032-07-08')], source(), undefined);
    assert.strictEqual(result, null);
  });

  await t.test('the candidate limit holds for the race-pack search: more main events than the limit still resolve to one of them', async () => {
    const name = `Papa Run ${suffix}`;
    const ids = new Set<string>();
    for (let i = 0; i < 22; i += 1) {
      const { event } = await makeStoredEvent({ tag: `p${i}`, eventName: name, coreEventName: name, startDate: '2032-08-10' });
      ids.add(event.id);
    }
    const result = await findMatchingEvent(db, pickupEvent({ coreEventName: name, eventName: name + ' Pickup' }), [pickupSchedule('2032-08-08')], source(), undefined);
    assert.ok(result && ids.has(result.candidate.id));
  });

  await t.test('a pickup with no core name is compared by its raw name in the race-pack search (the ordinary fallback only ever sees other pickups)', async () => {
    const name = `Quebec Run ${suffix}`;
    const { event } = await makeStoredEvent({ tag: 'q', eventName: name, coreEventName: null, startDate: '2032-09-10' });
    const result = await findMatchingEvent(db, pickupEvent({ coreEventName: null, eventName: name }), [pickupSchedule('2032-09-10')], source(), undefined);
    assert.strictEqual(result?.candidate.id, event.id);
    assert.strictEqual(result?.signals.racePackLink, true);
    assert.strictEqual(result?.signals.windowDays, RACE_PACK_DATE_WINDOW_DAYS);
  });

  await t.test('a mid pair queues one suggestion and inserts the pickup as its own event', async () => {
    const main = await makeStoredEvent({
      tag: 'k',
      eventName: `Kilo Run ${suffix}`,
      coreEventName: `Kilo Run ${suffix}`,
      startDate: '2032-03-10',
    });
    const pickupPost = await makePost(account.id, 'k-pickup');
    const message = pickupMessage(pickupPost.id, {
      eventName: `Kilo Run Race Pack ${suffix}`,
      coreEventName: `Kilo Run ${suffix}`,
      links: undefined,
      schedules: [{ isMainSchedule: true, eventStartDate: '2032-03-07', location: 'Kilo Pickup Hall' }],
    });
    const evaluation = await evaluateIngestionMatch(db, message, sourcePostFor(pickupPost));
    assert.strictEqual(evaluation.match?.tier, 'mid', 'organizer only, 3 days apart');

    const written = await writeIngestionDecision(db, message, 0, evaluation);
    assert.notStrictEqual(written.event?.id, main.event.id, 'the pickup is its own event');
    assert.strictEqual(written.dedupDecisionLog?.outcome, 'queued');
    const queued = await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.eventId, written.event!.id));
    assert.strictEqual(queued.length, 1);
    assert.strictEqual(queued[0].candidateEventId, main.event.id);
    const [stored] = await db.select().from(events).where(eq(events.id, main.event.id));
    assert.strictEqual(stored.postId, main.post.id, 'the main event is untouched');
  });

  await t.test('shared path: the moderator preview gets the race-pack match without writing; a message with no activityType takes the ordinary search', async () => {
    const name = `Lima Run ${suffix}`;
    const main = await makeStoredEvent({ tag: 'l', eventName: name, coreEventName: name, startDate: '2032-04-10' });
    const message = pickupMessage(UNRELATED_POST_ID, {
      eventName: name + ' Race Pack',
      coreEventName: name,
      links: undefined,
      organizerHandle: account.username ?? undefined,
      schedules: [{ isMainSchedule: true, eventStartDate: '2032-04-06' }],
    });
    const before = await db.select({ id: events.id }).from(events).where(eq(events.id, main.event.id));
    const preview = await evaluateIngestionMatch(db, message, null, { matchWithoutSourcePost: true });
    assert.strictEqual(preview.match?.candidate.id, main.event.id);
    assert.strictEqual(preview.match?.signals.racePackLink, true);
    assert.strictEqual((await db.select({ id: events.id }).from(events).where(eq(events.id, main.event.id))).length, before.length);

    const old = await evaluateIngestionMatch(db, { ...message, activityType: undefined, coreEventName: undefined }, null, { matchWithoutSourcePost: true });
    assert.strictEqual(old.match, null, 'a message without activityType takes the 2-day search: 4 days apart is not admitted');
  });
});
