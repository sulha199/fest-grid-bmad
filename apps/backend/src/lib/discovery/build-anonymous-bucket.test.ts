import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, like, sql } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DEFAULT_DISCOVERY_CONFIG, buildBucket, type DiscoveryCandidate } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { writeAnonymousBucket } from './anonymous-bucket-store.js';
import { buildAnonymousLists } from './build-anonymous-bucket.js';

// Story 15.6 AC 2 and 3 (AD-64 rule 2, ranking example 11): two builds accumulate; an ended, a soft-deleted and a merged-away event drop out
// of the earlier list. Far-future dates, a pinned `now` (12:00 on 2036-03-10 in Jakarta).
const PREFIX = 'anonymous-build-15-6 ';
const NOW = new Date('2036-03-10T05:00:00Z');

test('buildAnonymousLists (Story 15.6)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  const created: string[] = [];
  async function seed(name: string, start: string) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true });
    created.push(event.id);
    return event.id;
  }
  const cand = (id: string, startDate: string): DiscoveryCandidate => ({ id, categories: [], types: [], accountId: null, postedAt: null, startDate, datePrecision: 'day', venues: [] });
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, created));
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  });

  const a = await seed('A ends', '2036-03-20');
  const b = await seed('B', '2036-03-22');
  const c = await seed('C', '2036-03-24');
  const d = await seed('D', '2036-03-26');
  const e = await seed('E new', '2036-03-21');
  const f = await seed('F new', '2036-03-23');
  const gone = await seed('soft deleted', '2036-03-25');
  const loser = await seed('merged loser', '2036-03-27');
  const winner = await seed('merged winner', '2036-03-27');

  // Build 1 (yesterday): A B C D, plus an event that will be soft-deleted and a loser.
  const day1 = { anytime: [a, b, c, d, gone, loser], today: [], next7: [] };
  await writeAnonymousBucket({ lists: day1, forDay: '2036-03-09', generatedAt: new Date('2036-03-09T05:00:00Z'), builtBy: 'INLINE' });
  // The world changes: A has ended, one is soft-deleted, one merged into another.
  await db.update(schedules).set({ eventStartDate: '2036-03-01' }).where(sql`event_id = ${a}`);
  await db.update(events).set({ deletedAt: new Date() }).where(sql`id = ${gone}`);
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winner }).where(sql`id = ${loser}`);

  const candidates = {
    anytime: [cand(e, '2036-03-21'), cand(c, '2036-03-24'), cand(f, '2036-03-23'), cand(b, '2036-03-22')],
    today: [],
    next7: [],
  };
  const lists = await buildAnonymousLists({ now: NOW, candidates });

  await t.test('new ids on top in the order of buildBucket, then the earlier list in its order; ended, deleted and merged-away gone (example 11)', () => {
    const todayOrder = buildBucket({ mode: 'ANONYMOUS', candidates, signals: [], notInterested: [], discoveredIds: [], areas: [], browserLocation: null, userSeed: 'anonymous', now: NOW, timeZone: 'Asia/Jakarta' }).anytime;
    const newOnes = todayOrder.filter((id) => ![b, c, d, winner].includes(id));
    assert.deepStrictEqual(new Set(newOnes), new Set([e, f]));
    // Earlier list survivors in stored order: B, C, D, then the loser's place is its winner.
    assert.deepStrictEqual(lists.anytime, [...newOnes, b, c, d, winner]);
    assert.ok(!lists.anytime.includes(a) && !lists.anytime.includes(gone) && !lists.anytime.includes(loser));
    assert.strictEqual(new Set(lists.anytime).size, lists.anytime.length, 'no repeat');
    assert.ok(lists.anytime.length <= DEFAULT_DISCOVERY_CONFIG.maxListSize);
  });

  await t.test('the previous list is cut to its window per list: a stored TODAY list drops an event that is no longer today', async () => {
    await writeAnonymousBucket({ lists: { anytime: [], today: [b], next7: [b] }, forDay: '2036-03-09', generatedAt: new Date('2036-03-09T06:00:00Z'), builtBy: 'INLINE' });
    const result = await buildAnonymousLists({ now: NOW, candidates: { anytime: [], today: [], next7: [] } });
    assert.deepStrictEqual(result, { anytime: [], today: [], next7: [] }, 'B starts on 2036-03-22: outside TODAY and outside NEXT_7_DAYS (to 2036-03-16)');
  });

  await t.test('with no previous row and no candidate the lists are empty', async () => {
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    assert.deepStrictEqual(await buildAnonymousLists({ now: NOW, candidates: { anytime: [], today: [], next7: [] } }), { anytime: [], today: [], next7: [] });
  });

  await t.test('the list is cut at the stored maximum (600): new ids on top, the earlier list after, the tail cut', async () => {
    assert.strictEqual(DEFAULT_DISCOVERY_CONFIG.maxListSize, 600);
    const earlier = await db.insert(events).values(Array.from({ length: 450 }, (_, i) => ({ eventName: `${PREFIX}bulk ${i}`, location: 'Test City' }))).returning({ id: events.id });
    const earlierIds = earlier.map((row) => row.id);
    created.push(...earlierIds);
    await db.insert(schedules).values(earlierIds.map((eventId) => ({ eventId, eventStartDate: '2036-03-25', isMainSchedule: true })));
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await writeAnonymousBucket({ lists: { anytime: earlierIds, today: [], next7: [] }, forDay: '2036-03-09', generatedAt: new Date('2036-03-09T05:00:00Z'), builtBy: 'INLINE' });
    const fresh = Array.from({ length: 300 }, () => randomUUID());
    const result = await buildAnonymousLists({ now: NOW, candidates: { anytime: fresh.map((id) => cand(id, '2036-03-21')), today: [], next7: [] } });
    assert.strictEqual(result.anytime.length, 600, 'cut at 600');
    const firstEarlier = result.anytime.indexOf(earlierIds[0]);
    assert.ok(firstEarlier > 0, 'new ids sit on top of the earlier list');
    assert.deepStrictEqual(result.anytime.slice(firstEarlier), earlierIds.slice(0, 600 - firstEarlier), 'the earlier list keeps its order and loses its tail');
  });

  await t.test('the build passes no personal signal to buildBucket (AC 2): the call carries the fixed anonymous arguments', () => {
    const source = readFileSync(path.resolve(process.cwd(), 'src/lib/discovery/build-anonymous-bucket.ts'), 'utf8');
    const call = source.slice(source.indexOf('buildBucket({'), source.indexOf('});', source.indexOf('buildBucket({')));
    for (const part of ["mode: 'ANONYMOUS'", 'signals: []', 'notInterested: []', 'discoveredIds: []', 'areas: []', 'browserLocation: null', "userSeed: 'anonymous'", 'timeZone: DEFAULT_VIEWER_TIMEZONE']) {
      assert.ok(call.includes(part), `buildBucket call carries ${part}`);
    }
  });
});
