import test from 'node:test';
import * as assert from 'node:assert';
import { eq, sql } from 'drizzle-orm';
import { calendarAdditions, events, eventNotInterested, eventViews, favorites, schedules, userDiscoveryState } from '@festgrid/database';
import { db, enableQueryDebug, getExecutedQueryCount, resetExecutedQueryCount } from '../../db/client.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../test-support/discovery-fixtures.js';
import { writeAnonymousBucket } from './anonymous-bucket-store.js';
import { mergeOwnWithAnonymous } from './merge-own-with-anonymous.js';
import { isRowStale, readOwnBucket } from './read-own-bucket.js';
import { refreshDiscoveryBucket } from './refresh-discovery-bucket.js';
import { readUserBucketRow, writeUserBucket } from './user-bucket-store.js';

// Story 15.12 AC 7 to 9: the merged read on the real test database. `now` is pinned (2036-03-10 05:00Z, Asia/Jakarta 12:00).
const NOW = FIXTURE_NOW;
const ZONE = 'Asia/Jakarta';
const OWN_AT = new Date('2036-03-10T03:00:00Z');
const RUN_AT = new Date('2036-03-10T04:50:00Z');
const NO_LISTS = { anytime: [], today: [], next7: [] };

test('mergeOwnWithAnonymous (Story 15.12)', async (t) => {
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  const dropAnonymous = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  await dropAnonymous();
  t.after(async () => {
    enableQueryDebug(false);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED; else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await dropAnonymous();
    await fixtures.cleanup();
  });

  // Ten events of the user's own list and ten of the anonymous list, none discovered; one id sits on both sides.
  const own: string[] = [];
  const anon: string[] = [];
  for (let i = 0; i < 10; i += 1) own.push(await fixtures.event(`own-${i}`, `2036-03-${String(15 + i).padStart(2, '0')}`));
  for (let i = 0; i < 10; i += 1) anon.push(await fixtures.event(`anon-${i}`, `2036-04-${String(1 + i).padStart(2, '0')}`));
  const shared = await fixtures.event('both', '2036-03-14');
  const mine = new Set([...own, ...anon, shared]);

  async function userRow(label: string, ids: string[], generatedAt = OWN_AT) {
    const userId = await fixtures.user(label);
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: ids, today: [], next7: [] }, forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND' }), 'WRITTEN');
    const row = await readUserBucketRow(userId, 'ANYTIME');
    return { userId, row: row! };
  }
  const seedAnonymous = async (ids: string[], dailyRunAt: Date | null = RUN_AT) => {
    await dropAnonymous();
    await writeAnonymousBucket({ lists: { anytime: ids, today: [], next7: [] }, forDay: '2036-03-10', generatedAt: dailyRunAt ?? new Date('2036-03-10T04:00:00Z'), builtBy: dailyRunAt ? 'DAILY' : 'INLINE', ...(dailyRunAt ? { dailyRunAt } : {}) });
  };
  const merge = (userId: string, row: NonNullable<Awaited<ReturnType<typeof readUserBucketRow>>>) => mergeOwnWithAnonymous({ userId, list: 'ANYTIME', row, now: NOW, timezone: ZONE });
  const side = (id: string) => (own.includes(id) ? 'O' : anon.includes(id) ? 'N' : 'X');

  await t.test('null: no anonymous row; a row never built by the daily run; a user row not older than the run (equal included)', async () => {
    const { userId, row } = await userRow('null-cases', own);
    await dropAnonymous();
    assert.strictEqual(await merge(userId, row), null, 'no anonymous row');
    await seedAnonymous(anon, null);
    assert.strictEqual(await merge(userId, row), null, 'the anonymous row was built by a read: daily_run_at is null');
    await seedAnonymous(anon, OWN_AT);
    assert.strictEqual(await merge(userId, row), null, 'equal is not older');
    await seedAnonymous(anon, new Date(OWN_AT.getTime() - 1000));
    assert.strictEqual(await merge(userId, row), null, 'the user row is newer');
    await seedAnonymous(anon, new Date(OWN_AT.getTime() + 1));
    assert.ok(await merge(userId, row), 'one millisecond older is merged');
  });

  await t.test('null: a row whose generatedAt does not parse is not merged (no Invalid Date is served)', async () => {
    const { userId, row } = await userRow('corrupt-time', own);
    await seedAnonymous(anon);
    const corrupt = { ...row, meta: { ...row.meta, generatedAt: 'not-a-date' } };
    assert.strictEqual(await merge(userId, corrupt), null);
  });

  await t.test('AC 7: an older row is served merged: 4 old and 6 anonymous in every 10, MERGED, stale, the user row\'s time, nothing written', async () => {
    const { userId, row } = await userRow('merge-order', [...own, shared]);
    await seedAnonymous([...anon, shared]);
    const stateBefore = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId));
    const served = await merge(userId, row);
    assert.ok(served);
    assert.strictEqual(served.source, 'MERGED');
    assert.strictEqual(served.stale, true);
    assert.strictEqual(served.generatedAt.toISOString(), OWN_AT.toISOString());
    const ours = served.ids.filter((id) => mine.has(id));
    assert.strictEqual(new Set(ours).size, ours.length, 'a repeat appears once');
    assert.strictEqual(ours.length, 21, 'every event of both sides once');
    // The shared id sits in the user's list at position 11, so it is placed from the old side; the first ten follow the pattern.
    assert.strictEqual(ours.slice(0, 10).map(side).join(''), 'ONONNONONN');
    assert.deepStrictEqual(await readUserBucketRow(userId, 'ANYTIME'), row, 'the user row is not written');
    assert.deepStrictEqual(await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)), stateBefore, 'no state write');
  });

  await t.test('AC 7: at most 600 ids; an empty side is filled by the other', async () => {
    const { userId, row } = await userRow('merge-empty', []);
    await seedAnonymous(anon);
    const served = await merge(userId, row);
    assert.deepStrictEqual(served?.ids.filter((id) => mine.has(id)), anon, 'an empty own list gives the anonymous order');
    assert.ok((served?.ids.length ?? 0) <= 600);
  });

  await t.test('AC 7: ended, hidden, merged-away and Not interested events leave both sides at once', async () => {
    const ended = await fixtures.event('ended', '2036-02-01', { end: '2036-02-02' });
    const hidden = await fixtures.event('hidden', '2036-03-20');
    await db.update(events).set({ deletedAt: new Date('2036-03-01T00:00:00Z') }).where(eq(events.id, hidden));
    const loser = await fixtures.event('loser', '2036-03-21');
    const winner = await fixtures.event('winner', '2036-03-22');
    await db.update(events).set({ mergedIntoEventId: winner }).where(eq(events.id, loser));
    const refused = await fixtures.event('refused', '2036-03-23');
    const { userId, row } = await userRow('merge-filter', [ended, hidden, loser, refused, own[0]]);
    await db.insert(eventNotInterested).values({ userId, eventId: refused });
    await seedAnonymous([anon[0], ended, hidden, refused, loser]);
    const served = await merge(userId, row);
    const ids = served!.ids;
    for (const gone of [ended, hidden, loser, refused]) assert.ok(!ids.includes(gone), 'out');
    assert.ok(ids.includes(winner), 'the merged-away event is replaced by its winner');
    assert.ok(ids.includes(own[0]) && ids.includes(anon[0]));
    assert.strictEqual(ids.filter((id) => id === winner).length, 1, 'once, though both sides held the loser');
  });

  await t.test('AC 8: discovered events go below the rest on both sides, except one that starts within 3 days, one favorited, one in the calendar, one opened', async () => {
    const plain = await fixtures.event('disc-plain', '2036-03-25');
    const plainAnon = await fixtures.event('disc-plain-anon', '2036-03-26');
    const soon = await fixtures.event('disc-soon', '2036-03-12');
    const fav = await fixtures.event('disc-fav', '2036-03-27');
    const cal = await fixtures.event('disc-cal', '2036-03-28');
    const opened = await fixtures.event('disc-open', '2036-03-29');
    const fresh = await fixtures.event('fresh', '2036-03-30');
    const { userId, row } = await userRow('merge-discovered', [plain, soon, fav, cal, opened, fresh]);
    await db.update(userDiscoveryState).set({ discoveredIds: [plain, plainAnon, soon, fav, cal, opened] }).where(eq(userDiscoveryState.userId, userId));
    await db.insert(favorites).values({ userId, eventId: fav });
    const [calSchedule] = await db.select().from(schedules).where(eq(schedules.eventId, cal));
    await db.insert(calendarAdditions).values({ userId, eventId: cal, scheduleId: calSchedule.id });
    await db.insert(eventViews).values({ userId, eventId: opened, readLevel: 0, lastViewedAt: new Date('2036-03-09T00:00:00Z') });
    await seedAnonymous([plainAnon, anon[0], anon[1]]);
    const ids = (await merge(userId, row))!.ids;
    const at = (id: string) => ids.indexOf(id);
    for (const [label, exempt] of [['soon', soon], ['fav', fav], ['cal', cal], ['opened', opened]] as const) assert.ok(at(exempt) >= 0 && at(exempt) < at(plain) && at(exempt) < at(plainAnon), `${label} keeps its place above the demoted ones (${at(exempt)} vs ${at(plain)}, ${at(plainAnon)})`);
    assert.ok(at(fresh) < at(plain) && at(anon[0]) < at(plainAnon), 'undiscovered events rank above discovered ones, on both sides');
    assert.ok(at(plain) >= 0 && at(plainAnon) >= 0, 'demoted, not removed');
  });

  await t.test('AC 8: with no discovered ids nothing is demoted and no candidate is loaded; the statements of a merged read are pinned and in series', async () => {
    const { userId, row } = await userRow('merge-count', own);
    await seedAnonymous(anon);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const served = await merge(userId, row);
    const statements = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.ok(served);
    // run-at (1), anonymous row (1), two survivingIds (2), the inputs (favorites, calendar, views, marks, state, locations: 6; no winners statement
    // without any event id). No candidate load.
    assert.strictEqual(statements, 10);
    // Control: one discovered id adds the winners statement and one candidate load.
    await db.update(userDiscoveryState).set({ discoveredIds: [own[0]] }).where(eq(userDiscoveryState.userId, userId));
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await merge(userId, row);
    assert.strictEqual(getExecutedQueryCount(), 12);
    enableQueryDebug(false);
  });

  await t.test('AC 9: readOwnBucket serves the merged answer (allowBuild false too) and builds nothing', async () => {
    const { userId } = await userRow('read-merged', own);
    await seedAnonymous(anon);
    const served = await readOwnBucket(userId, 'ANYTIME', { now: NOW, timezone: ZONE, location: null, allowBuild: false });
    assert.strictEqual(served?.source, 'MERGED');
    assert.strictEqual(served?.stale, true);
    const state = (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
    assert.strictEqual(state?.onDemandCount ?? 0, 0, 'no build, no claim');
    assert.strictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.meta.builtBy, 'ON_DEMAND');
  });

  await t.test('review 1 of C18: after a day change the anonymous row of the day before is not merged for Today and Next 7 days: the day-change build runs', async () => {
    const { userId, row } = await userRow('day-change', own);
    await seedAnonymous(anon); // forDay 2036-03-10, built by the daily run after the user row
    const dayAfter = new Date('2036-03-11T05:00:00Z');
    for (const list of ['TODAY', 'NEXT_7_DAYS'] as const) {
      assert.strictEqual(await mergeOwnWithAnonymous({ userId, list, row, now: dayAfter, timezone: ZONE }), null, `${list}: yesterday's anonymous row is not merged`);
    }
    assert.ok(await mergeOwnWithAnonymous({ userId, list: 'ANYTIME', row, now: dayAfter, timezone: ZONE }), 'Anytime is not bound to the day: still merged');
    const today = await readOwnBucket(userId, 'TODAY', { now: dayAfter, timezone: ZONE, location: null, allowBuild: true });
    assert.strictEqual(today?.source, 'OWN', 'the day-change build served the read, not a merge');
    assert.strictEqual(today?.stale, false);
    assert.strictEqual((await readUserBucketRow(userId, 'TODAY'))?.meta.forDay, '2036-03-11');
  });

  await t.test('review 1 of C18: nothing surviving on either side is not a merged result (null: the own row or a build serves the user)', async () => {
    const ended = await fixtures.event('ended-both', '2036-02-01', { end: '2036-02-02' });
    const { userId, row } = await userRow('merge-all-gone', [ended]);
    await seedAnonymous([ended]);
    assert.strictEqual(await merge(userId, row), null);
    const served = await readOwnBucket(userId, 'ANYTIME', { now: NOW, timezone: ZONE, location: null, allowBuild: false });
    assert.strictEqual(served?.source, 'OWN');
  });

  await t.test('AC 9: a failing merge serves the user\'s own row (stale from isStale), never an error, and logs the error name only', async () => {
    const { userId } = await userRow('read-merge-fails', own);
    await seedAnonymous(anon);
    const original = db.execute.bind(db);
    const patched = db as unknown as { execute: typeof db.execute };
    patched.execute = ((query: Parameters<typeof db.execute>[0]) => {
      let text = '';
      try { text = JSON.stringify(query); } catch { text = ''; }
      if (text.includes('for_day::text AS for_day') && text.includes('user_id IS NULL')) throw new RangeError(`secret ${userId}`);
      return original(query);
    }) as typeof db.execute;
    const lines: string[] = [];
    const realError = console.error;
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try {
      const served = await readOwnBucket(userId, 'ANYTIME', { now: NOW, timezone: ZONE, location: null, allowBuild: true });
      assert.strictEqual(served?.source, 'OWN');
      assert.deepStrictEqual(served?.ids, own);
      assert.strictEqual(served?.stale, false, 'stale comes from isStale: this row is fresh by its own rules');
    } finally {
      console.error = realError;
      patched.execute = original as typeof db.execute;
    }
    const line = lines.find((l) => l.includes('discovery_merge_failed'));
    assert.ok(line && JSON.parse(line).message === 'RangeError');
    assert.ok(!lines.join(' ').includes('secret') && !lines.join(' ').includes(userId));
  });

  await t.test('the refresh gap (owner answer 2026-12-26, documented, not fixed): merged and stale, yet isRowStale says fresh and the refresh builds nothing', async () => {
    const { userId, row } = await userRow('refresh-gap', own);
    await seedAnonymous(anon);
    const now = new Date('2036-03-10T05:30:00Z');
    const served = await mergeOwnWithAnonymous({ userId, list: 'ANYTIME', row, now, timezone: ZONE });
    assert.strictEqual(served?.stale, true, 'the merged read tells the client to ask for a rebuild');
    assert.strictEqual(await isRowStale(row, { now, timezone: ZONE }), false, 'but the row is under 6 hours old, of today, with no newer event');
    const handle = await refreshDiscoveryBucket({ userId, now, timezone: ZONE, location: null });
    assert.strictEqual(handle.available, true);
    const after = await readUserBucketRow(userId, 'ANYTIME');
    assert.deepStrictEqual(after, row, 'the refresh did not build: the merged list stays until the 6-hour rule or a new event');
    const state = (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
    assert.strictEqual(state?.onDemandCount ?? 0, 0);
  });
});
