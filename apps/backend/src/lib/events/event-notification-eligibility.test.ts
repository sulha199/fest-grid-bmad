import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, events, eventPosts, schedules, postAccountAssociations } from '@festgrid/database';
import type { EventInsertValues, ExtractedEventMessage, ScheduleInsertValues } from '@festgrid/domain/events';
import { writeIngestionDecision } from '../ingestor/write-ingestion-decision.js';
import type { IngestionMatchEvaluation } from '../ingestor/evaluate-ingestion-match.js';
import { hasDisplayedDayRowIn, gainedFirstDayRowFromMonth } from './event-notification-eligibility.js';

// Story 11.33 (AC 7): who is notified once month-only dates exist. Real Postgres; fictional names; fixed May 2093 dates; every row is deleted.
test('hasDisplayedDayRowIn: only a displayed day row counts (absent precision means day)', () => {
  assert.strictEqual(hasDisplayedDayRowIn([]), false);
  assert.strictEqual(hasDisplayedDayRowIn([{ isDisplay: true, datePrecision: 'month' }]), false);
  assert.strictEqual(hasDisplayedDayRowIn([{ isDisplay: false, datePrecision: 'day' }]), false);
  assert.strictEqual(hasDisplayedDayRowIn([{ isDisplay: true }]), true);
  assert.strictEqual(hasDisplayedDayRowIn([{ isDisplay: true, datePrecision: 'month' }, { isDisplay: true, datePrecision: 'day' }]), true);
});

test('gainedFirstDayRowFromMonth: the event must have held a month row and no displayed day row, and have a displayed day row after', () => {
  assert.strictEqual(gainedFirstDayRowFromMonth([{ isDisplay: true, datePrecision: 'month' }], true), true);
  assert.strictEqual(gainedFirstDayRowFromMonth([{ isDisplay: true, datePrecision: 'month' }], false), false, 'no day row after');
  assert.strictEqual(gainedFirstDayRowFromMonth([], true), false, 'an event with no rows is not a month teaser');
  assert.strictEqual(gainedFirstDayRowFromMonth([{ isDisplay: false, datePrecision: 'day' }], true), false, 'an old event with only an undisplayed day row is not a month teaser');
  assert.strictEqual(gainedFirstDayRowFromMonth([{ isDisplay: true, datePrecision: 'month' }, { isDisplay: true, datePrecision: 'day' }], true), false, 'it already had a displayed day row');
});

test('notifications owed after an ingestion write (Story 11.33)', async (t) => {
  const suffix = Date.now() + '-nel';
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-nel-' + suffix, platform: 'instagram', displayName: 'NEL Organizer', username: 'nel_organizer_' + suffix })
    .returning();
  const [curator] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-nel-cur-' + suffix, platform: 'instagram', displayName: 'NEL Curator', username: 'nel_curator_' + suffix, accountType: 'CURATOR_GUIDE', accountTypeStatus: 'CONFIRMED' })
    .returning();
  const postIds: string[] = [];
  const eventIds: string[] = [];
  t.after(async () => {
    const written = postIds.length > 0 ? await db.select({ id: events.id }).from(events).where(inArray(events.postId, postIds)) : [];
    const all = Array.from(new Set([...eventIds, ...written.map((e) => e.id)]));
    if (all.length > 0) {
      await db.delete(schedules).where(inArray(schedules.eventId, all));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, all));
      await db.delete(events).where(inArray(events.id, all));
    }
    await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
    await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [account.id, curator.id]));
  });

  type Account = typeof account;
  async function makePost(tag: string, owner: Account = account) {
    const [post] = await db
      .insert(posts)
      .values({ accountId: owner.id, platform: 'instagram', postUrl: `https://instagram.example/p/nel-${tag}-${suffix}`, publishedAt: new Date('2093-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: owner.id, role: 'PUBLISHER' });
    return post;
  }
  const message = (postId: string): ExtractedEventMessage =>
    ({ postId, sourceSocialMediaAccountId: account.accountId, eventName: 'x', types: [], categories: [], schedules: [], confidenceScore: 0.9 }) as unknown as ExtractedEventMessage;
  const month = (): ScheduleInsertValues => ({ isMainSchedule: true, eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', datePrecision: 'month' });
  const day = (date = '2093-05-20'): ScheduleInsertValues => ({ isMainSchedule: false, eventStartDate: date });

  async function insertNew(tag: string, name: string, scheduleValues: ScheduleInsertValues[], isStub = false, owner: Account = account) {
    const post = await makePost(tag, owner);
    const event = { eventName: name, location: 'Test City', hasPrivateContact: false, postId: post.id, sourceSocialMediaAccountId: owner.id, types: [], categories: [] } as unknown as EventInsertValues;
    const evaluation: IngestionMatchEvaluation = { event, scheduleValues, isStub, match: null };
    const written = await db.transaction((tx) => writeIngestionDecision(tx, message(post.id), 0, evaluation));
    assert.ok(written.event);
    eventIds.push(written.event.id);
    return { written, post };
  }
  async function enrich(tag: string, candidateId: string, scheduleValues: ScheduleInsertValues[]) {
    const post = await makePost(tag);
    const [candidate] = await db.select().from(events).where(eq(events.id, candidateId));
    const event = { eventName: candidate.eventName, location: 'Test City', hasPrivateContact: false, postId: post.id, sourceSocialMediaAccountId: account.id, types: [], categories: [] } as unknown as EventInsertValues;
    const evaluation = {
      event,
      scheduleValues,
      isStub: false,
      match: { candidate, score: 1, tier: 'high', signals: { stubRepeat: false, racePackLink: false } },
    } as unknown as IngestionMatchEvaluation;
    return db.transaction((tx) => writeIngestionDecision(tx, message(post.id), 0, evaluation));
  }

  await t.test('an organizer month teaser sends no notification; its later dated post enriching it sends one', async () => {
    const { written } = await insertNew('a', `Nel Teaser ${suffix}`, [month()]);
    assert.strictEqual(written.shouldNotify, false, 'a month-only event has no day to announce');
    const enriched = await enrich('a2', written.event!.id, [day()]);
    assert.strictEqual(enriched.shouldNotify, true, 'the dated post gave the event its first displayed day row');
  });

  await t.test('an event that already has a day row is notified on insert, and a second dated post does not notify again', async () => {
    const { written } = await insertNew('b', `Nel Dated ${suffix}`, [day('2093-06-10')]);
    assert.strictEqual(written.shouldNotify, true);
    const again = await enrich('b2', written.event!.id, [day('2093-06-11')]);
    assert.strictEqual(again.shouldNotify, false, 'not a first day row, not a new organizer: no second notification');
  });

  await t.test('a roundup placeholder merged into an already notified dated event sends no second notification (notified_at is kept)', async () => {
    const { written } = await insertNew('c', `Nel Notified ${suffix}`, [month()]);
    await db.update(events).set({ notifiedAt: new Date('2093-05-02T00:00:00Z') }).where(eq(events.id, written.event!.id));
    const enriched = await enrich('c2', written.event!.id, [day()]);
    assert.strictEqual(enriched.shouldNotify, false);
  });

  await t.test('a stub never notifies, even when it gets a day row', async () => {
    const { written } = await insertNew('d', `Nel Stub ${suffix}`, [month()], true);
    assert.strictEqual(written.shouldNotify, false);
    await db.update(events).set({ detailLevel: 'stub' }).where(eq(events.id, written.event!.id));
    const enriched = await enrich('d2', written.event!.id, [day()]);
    assert.strictEqual(enriched.shouldNotify, false);
    const stubInsert = await insertNew('d3', `Nel Stub Dated ${suffix}`, [day('2093-06-12')], true);
    assert.strictEqual(stubInsert.written.shouldNotify, false);
  });

  await t.test('an old organizer event with notified_at null that already has a day row is not notified by a later post (no transition)', async () => {
    const { written } = await insertNew('e', `Nel Old ${suffix}`, [day('2093-07-10')]);
    const later = await enrich('e2', written.event!.id, [day('2093-07-10')]);
    assert.strictEqual(later.shouldNotify, false);
  });

  await t.test('an old organizer event with no schedule row at all is not a month teaser: its first dated post does not notify (no prior month row)', async () => {
    const { written } = await insertNew('f', `Nel Empty ${suffix}`, []);
    const later = await enrich('f2', written.event!.id, [day('2093-08-10')]);
    assert.strictEqual(later.shouldNotify, false, 'it gained a displayed day row, but it never held a month row');
  });

  await t.test('the organizer-authored trigger decides alone, as before Story 11.33: a curator event, a roundup stub or an event with notified_at set that an organizer post takes over is passed on', async () => {
    const fromCurator = async (tag: string) => insertNew(tag, `Nel Curated ${tag} ${suffix}`, [day('2093-09-10')], false, curator);
    const control = await fromCurator('g');
    const promoted = await enrich('g2', control.written.event!.id, [day('2093-09-10')]);
    assert.strictEqual(promoted.shouldNotify, true, 'positive control: the primary flipped to an organizer-authored post');

    const stub = await fromCurator('i');
    await db.update(events).set({ detailLevel: 'stub' }).where(eq(events.id, stub.written.event!.id));
    assert.strictEqual((await enrich('i2', stub.written.event!.id, [day('2093-09-10')])).shouldNotify, true, 'a roundup stub taken over by an organizer post notifies, as before the story');

    // notified_at is not checked by this trigger: notifyNewEvent claims it atomically, so the send is a no-op for a notified event.
    const notified = await fromCurator('h');
    await db.update(events).set({ notifiedAt: new Date('2093-05-02T00:00:00Z') }).where(eq(events.id, notified.written.event!.id));
    assert.strictEqual((await enrich('h2', notified.written.event!.id, [day('2093-09-10')])).shouldNotify, true, 'decides alone, as before the story');
  });

  await t.test('the organizer-authored trigger is still refused for a month-only event', async () => {
    const monthCurated = await insertNew('j', `Nel Curated Month ${suffix}`, [month()], false, curator);
    const enriched = await enrich('j2', monthCurated.written.event!.id, [month()]);
    assert.strictEqual(enriched.shouldNotify, false, 'an organizer post took over, but the event has no day to announce');
  });
});
