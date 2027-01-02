import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, events, eventPosts, eventMatchCandidates, schedules, postAccountAssociations } from '@festgrid/database';
import { normalizeMonthSchedule, type EventInsertValues, type ScheduleInsertValues } from '@festgrid/domain/events';
import type { DatePrecision } from '@festgrid/shared-types';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { findMatchingEvent, buildDateAndLinkAdmission, buildCoreNameRowsQuery } from './match-event-to-existing.js';

// Story 11.33 (AC 8): the +/-2-day admission pairs a new row only with candidate rows of the same precision, for the ordinary window and
// the race-pack window. Fictional names and fixed May 2093 dates; every row a test creates is deleted in `t.after`.
const UNRELATED_POST_ID = randomUUID();

test('findMatchingEvent: date precision (Story 11.33)', async (t) => {
  const suffix = Date.now() + '-dp';
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-dp-' + suffix, platform: 'instagram', displayName: 'DP Organizer', username: 'dp_organizer_' + suffix })
    .returning();
  const postIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (eventIds.length > 0) {
      await db.delete(eventMatchCandidates).where(or(inArray(eventMatchCandidates.eventId, eventIds), inArray(eventMatchCandidates.candidateEventId, eventIds)));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  });

  async function makeStored(tag: string, eventName: string, start: string, precision: DatePrecision, over: Partial<EventInsertValues> = {}) {
    const [post] = await db
      .insert(posts)
      .values({ accountId: account.id, platform: 'instagram', postUrl: `https://instagram.example/p/dp-${tag}-${suffix}`, publishedAt: new Date('2093-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName,
      location: 'Stored Location',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: account.id,
      ...over,
    } as EventInsertValues);
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);
    const end = precision === 'month' ? normalizeMonthSchedule(start).endDate : null;
    await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: start, eventEndDate: end, isMainSchedule: true, datePrecision: precision });
    return inserted;
  }

  const newEvent = (name: string, over: Partial<EventInsertValues> = {}): EventInsertValues =>
    ({ postId: 'unused', sourceSocialMediaAccountId: account.accountId, eventName: name, types: [], categories: [], location: 'Jakarta', hasPrivateContact: false, ...over }) as EventInsertValues;
  const row = (start: string, precision?: DatePrecision): ScheduleInsertValues => ({ isMainSchedule: true, eventStartDate: start, ...(precision ? { datePrecision: precision } : {}) });
  const source = { postId: UNRELATED_POST_ID, accountId: account.id, groupingReason: null };

  await t.test('a new day row on the 1st never finds a month candidate of that month; a month row finds it', async () => {
    const name = 'Dp Spring Bazaar Alpha ' + suffix;
    const candidate = await makeStored('a', name, '2093-05-01', 'month');
    assert.strictEqual(await findMatchingEvent(db, newEvent(name), [row('2093-05-01')], source, undefined), null, 'day against month: not admitted');
    assert.strictEqual(await findMatchingEvent(db, newEvent(name), [row('2093-05-02', 'day')], source, undefined), null);
    const sameMonth = await findMatchingEvent(db, newEvent(name), [row('2093-05-01', 'month')], source, undefined);
    assert.ok(sameMonth);
    assert.strictEqual(sameMonth!.candidate.id, candidate.id);
    assert.strictEqual(sameMonth!.signals.minDayDiff, 0);
  });

  await t.test('a new month row never finds a day candidate on the 1st; day against day is unchanged', async () => {
    const name = 'Dp Autumn Bazaar Beta ' + suffix;
    const candidate = await makeStored('b', name, '2093-09-01', 'day');
    assert.strictEqual(await findMatchingEvent(db, newEvent(name), [row('2093-09-01', 'month')], source, undefined), null, 'month against day: not admitted');
    const dayDay = await findMatchingEvent(db, newEvent(name), [row('2093-09-02')], source, undefined);
    assert.ok(dayDay);
    assert.strictEqual(dayDay!.candidate.id, candidate.id);
    assert.strictEqual(dayDay!.signals.minDayDiff, 1);
  });

  await t.test('the race-pack window pairs by precision too (a pickup is searched against main events first)', async () => {
    const core = `Dp Gamma Run ${suffix}`;
    await makeStored('c-month', core, '2093-11-01', 'month', { coreEventName: core });
    const pickup = newEvent(`${core} Pickup`, { coreEventName: core, activityType: 'RACE_PACK_COLLECTION' as never });
    const none = await findMatchingEvent(db, pickup, [row('2093-11-03')], source, undefined);
    assert.ok(!none || none.signals.racePackLink !== true, 'a day pickup is never linked to a month main event');
    const dayMain = await makeStored('c-day', `${core} Day`, '2093-11-01', 'day', { coreEventName: core });
    const linked = await findMatchingEvent(db, pickup, [row('2093-11-03')], source, undefined);
    assert.ok(linked);
    assert.strictEqual(linked!.candidate.id, dayMain.id);
  });

  await t.test('the admission SQL itself (buildDateAndLinkAdmission): month and day candidates on one date are admitted only by a row of their own precision', async () => {
    const monthCand = await makeStored('s-month', `Dp Admission Month ${suffix}`, '2093-12-01', 'month');
    const dayCand = await makeStored('s-day', `Dp Admission Day ${suffix}`, '2093-12-01', 'day');
    const admitted = async (rows: ScheduleInsertValues[], windowDays = 2) => {
      const found = await db
        .select({ id: events.id })
        .from(events)
        .innerJoin(schedules, eq(schedules.eventId, events.id))
        .where(and(inArray(events.id, [monthCand.id, dayCand.id]), buildDateAndLinkAdmission(newEvent('x'), rows, windowDays)));
      return found.map((f) => f.id).sort();
    };
    assert.deepStrictEqual(await admitted([row('2093-12-01', 'month')]), [monthCand.id], 'a month row admits only the month candidate');
    assert.deepStrictEqual(await admitted([row('2093-12-02')]), [dayCand.id], 'a day row (precision absent) admits only the day candidate, inside +/-2 days');
    assert.deepStrictEqual(await admitted([row('2093-12-01', 'day')]), [dayCand.id]);
    assert.deepStrictEqual(await admitted([row('2093-12-01', 'month'), row('2093-12-01', 'day')]), [monthCand.id, dayCand.id].sort(), 'one leg per new row');
    assert.deepStrictEqual(await admitted([row('2093-12-10', 'day')]), [], 'outside the window nothing is admitted');
    assert.deepStrictEqual(await admitted([row('2093-12-04')], 14), [dayCand.id], 'the race-pack window keeps the precision leg');
  });

  await t.test('the core-name query (Story 11.30) pairs by precision too', async () => {
    const core = `Dp Delta Lantern Parade ${suffix}`;
    const monthCand = await makeStored('k-month', `${core} Month`, '2093-03-01', 'month', { coreEventName: core });
    const incoming = newEvent(core, { coreEventName: core });
    const admitted = async (rows: ScheduleInsertValues[]) => {
      const found = await buildCoreNameRowsQuery(db, incoming, rows, source as never, false)!;
      return found.some((f) => f.eventId === monthCand.id);
    };
    assert.strictEqual(await admitted([row('2093-03-01', 'month')]), true, 'month against month');
    assert.strictEqual(await admitted([row('2093-03-01')]), false, 'day against month: not admitted by the core leg');
  });
});
