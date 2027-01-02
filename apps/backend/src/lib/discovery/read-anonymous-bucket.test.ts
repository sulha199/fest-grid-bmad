import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, like, sql } from 'drizzle-orm';
import { events, schedules, discoveryBuckets } from '@festgrid/database';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../../db/client.js';
import { readAnonymousBucket, setAnonymousCandidatesLoaderForTest } from './read-anonymous-bucket.js';
import { readAnonymousRow, writeAnonymousBucket } from './anonymous-bucket-store.js';

// Story 15.6 AC 1, 4, 5, 6, 8: the reader, its claim and its build on the real test database. `now` is pinned (12:00 on 2036-03-10 in Jakarta).
const PREFIX = 'anonymous-read-15-6 ';
const NOW = new Date('2036-03-10T05:00:00Z');
const NEXT_DAY = new Date('2036-03-11T05:00:00Z');
const DAY_AFTER = new Date('2036-03-12T05:00:00Z');

test('readAnonymousBucket (Story 15.6)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  const created: string[] = [];
  async function seed(name: string, start: string) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true });
    created.push(event.id);
    return event.id;
  }
  const deleteRow = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  const ageLease = () => db.execute(sql`UPDATE discovery_buckets SET updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
  const ours = (ids: string[]) => ids.filter((id) => created.includes(id));
  const logs: string[] = [];
  async function quiet<T>(fn: () => Promise<T>): Promise<T> {
    const log = console.log;
    const err = console.error;
    console.log = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
    console.error = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
    try { return await fn(); } finally { console.log = log; console.error = err; }
  }
  t.after(async () => {
    setAnonymousCandidatesLoaderForTest(null);
    enableQueryDebug(false);
    await db.delete(events).where(inArray(events.id, created));
    await deleteRow();
  });

  const e1 = await seed('today', '2036-03-10');
  const e2 = await seed('in two days', '2036-03-12');
  const e3 = await seed('far', '2036-03-30');

  await t.test('no row: the read that claims builds it, serves ANONYMOUS from the build and stores it (built_by INLINE, no daily_run_at)', async () => {
    const bucket = await quiet(() => readAnonymousBucket('ANYTIME', { now: NOW }));
    assert.strictEqual(bucket?.source, 'ANONYMOUS');
    assert.strictEqual(bucket?.generatedAt.toISOString(), NOW.toISOString());
    assert.deepStrictEqual(new Set(ours(bucket!.ids)), new Set([e1, e2, e3]));
    const today = await quiet(() => readAnonymousBucket('TODAY', { now: NOW }));
    assert.deepStrictEqual(ours(today!.ids), [e1], 'a fresh row is served as stored');
    const [row] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(row.builtBy, 'INLINE');
    assert.strictEqual(row.dailyRunAt, null);
    assert.strictEqual(row.forDay, '2036-03-10');
    assert.strictEqual(row.algoVersion, DISCOVERY_ALGO_VERSION);
    const line = logs.map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((l) => l?.event === 'discovery_anonymous_build');
    assert.ok(line && typeof line.durationMs === 'number' && line.lists.anytime >= 3);
  });

  await t.test('a row for today with the current version is one SELECT: no claim, no build', async () => {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await readAnonymousBucket('ANYTIME', { now: NOW });
    assert.strictEqual(getExecutedQueryCount(), 1);
    enableQueryDebug(false);
  });

  await t.test('a row for an earlier day is rebuilt by the one read that claims it; a second reader serves the old row', async () => {
    const generatedBefore = (await readAnonymousRow('ANYTIME'))!.generatedAt;
    await ageLease();
    const first = await quiet(() => readAnonymousBucket('ANYTIME', { now: NEXT_DAY }));
    assert.strictEqual(first?.generatedAt.toISOString(), NEXT_DAY.toISOString());
    assert.strictEqual((await readAnonymousRow('ANYTIME'))!.forDay, '2036-03-11');
    assert.ok((await readAnonymousRow('ANYTIME'))!.generatedAt > generatedBefore);
    // Now make it stale again with a FRESH lease: the reader does not claim and serves the old row.
    await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now()`);
    const lost = await quiet(() => readAnonymousBucket('ANYTIME', { now: NEXT_DAY }));
    assert.strictEqual(lost?.source, 'ANONYMOUS');
    assert.strictEqual((await readAnonymousRow('ANYTIME'))!.forDay, '2036-03-01', 'a lost claim writes nothing');
  });

  await t.test('another algo_version is rebuilt; daily_run_at of the row is left as it was', async () => {
    const dailyRunAt = new Date('2036-03-10T03:15:00Z');
    await db.update(discoveryBuckets).set({ algoVersion: DISCOVERY_ALGO_VERSION + 1, dailyRunAt }).where(sql`user_id IS NULL`);
    await ageLease();
    // A later `now` than the row's `generated_at`: a write wins only over an older one.
    await quiet(() => readAnonymousBucket('ANYTIME', { now: DAY_AFTER }));
    const [row] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(row.algoVersion, DISCOVERY_ALGO_VERSION);
    assert.strictEqual(row.dailyRunAt?.toISOString(), dailyRunAt.toISOString());
    assert.strictEqual(row.builtBy, 'INLINE');
  });

  await t.test('a failed build serves the old row, else null (date order); the error name only is logged; the lease expiry retries', async () => {
    setAnonymousCandidatesLoaderForTest(async () => { throw new Error('secret detail 00000000-0000-4000-8000-000000000001'); });
    // With an old row: served as it was.
    await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now() - interval '1 hour'`);
    logs.length = 0;
    const old = await quiet(() => readAnonymousBucket('ANYTIME', { now: NEXT_DAY }));
    assert.strictEqual(old?.source, 'ANONYMOUS');
    assert.strictEqual((await readAnonymousRow('ANYTIME'))!.forDay, '2036-03-01');
    assert.ok(logs.some((l) => l.includes('discovery_anonymous_build_failed')));
    assert.ok(!logs.join('\n').includes('secret detail'), 'the error name only');
    // With no row: a placeholder is left behind by the claim; the next readers get an empty list (the pipeline serves DATE) until the lease runs out.
    await deleteRow();
    assert.strictEqual(await quiet(() => readAnonymousBucket('ANYTIME', { now: NOW })), null);
    assert.deepStrictEqual((await quiet(() => readAnonymousBucket('ANYTIME', { now: NOW })))?.ids, []);
    // After the lease a read claims again and, with the loader working, builds.
    setAnonymousCandidatesLoaderForTest(null);
    await ageLease();
    const built = await quiet(() => readAnonymousBucket('ANYTIME', { now: NOW }));
    assert.deepStrictEqual(new Set(ours(built!.ids)), new Set([e1, e2, e3]));
  });

  await t.test('a stale-day row whose generated_at is newer than the request now (clock skew) is still healed by the build (review of 15.6)', async () => {
    await writeAnonymousBucket({ lists: { anytime: [e3], today: [], next7: [] }, forDay: '2036-03-01', generatedAt: new Date('2036-03-12T00:00:00Z'), builtBy: 'DAILY' });
    await ageLease();
    const served = await quiet(() => readAnonymousBucket('ANYTIME', { now: NOW }));
    assert.deepStrictEqual(new Set(ours(served!.ids)), new Set([e1, e2, e3]));
    const row = (await readAnonymousRow('ANYTIME'))!;
    assert.strictEqual(row.forDay, '2036-03-10', 'the row moved to the day of the build');
    assert.deepStrictEqual(new Set(ours(row.ids)), new Set([e1, e2, e3]));
  });

  await t.test('a row for today with the current version and a newer generated_at is not overwritten by an older write', async () => {
    const newer = (await readAnonymousRow('ANYTIME'))!;
    const written = await writeAnonymousBucket({ lists: { anytime: [e3], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date(newer.generatedAt.getTime() - 1000), builtBy: 'INLINE' });
    assert.strictEqual(written, false);
    assert.deepStrictEqual((await readAnonymousRow('ANYTIME'))!.ids, newer.ids);
  });

  await t.test('two first reads started together: one builds (one log line), the other gets the date order or the placeholder, one row, no error (AC 5)', async () => {
    await deleteRow();
    logs.length = 0;
    const [first, second] = await quiet(() => Promise.all([readAnonymousBucket('ANYTIME', { now: NOW }), readAnonymousBucket('ANYTIME', { now: NOW })]));
    const builds = logs.filter((l) => l.includes('"discovery_anonymous_build"'));
    assert.strictEqual(builds.length, 1, 'exactly one build');
    assert.ok(!logs.some((l) => l.includes('discovery_anonymous_build_failed')), 'no unique violation, no failure');
    const results = [first, second];
    assert.strictEqual(results.filter((b) => b && b.ids.length > 0).length, 1, 'one served the list');
    assert.strictEqual(results.filter((b) => b === null || b.ids.length === 0).length, 1, 'the other got the date order');
    assert.strictEqual(Number((await db.execute(sql`SELECT count(*)::int AS n FROM discovery_buckets WHERE user_id IS NULL`))[0].n), 1);
  });
});
