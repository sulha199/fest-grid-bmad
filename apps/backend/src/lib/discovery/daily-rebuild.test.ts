import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, like, sql } from 'drizzle-orm';
import { events, schedules, discoveryBuckets } from '@festgrid/database';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../../db/client.js';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { readAnonymousDailyRunAt, readAnonymousRow, writeAnonymousBucket } from './anonymous-bucket-store.js';
import {
  DAILY_RUN_DUE_MINUTE_UTC, DAILY_RUN_LAST_TICK_MINUTE_UTC, DAILY_RUN_MIN_REMAINING_MS, DAILY_RUN_WAIT_LIMIT_MINUTE_UTC,
  runDiscoveryRebuildTick,
} from './daily-rebuild.js';
import { readAnonymousBucket, setAnonymousCandidatesLoaderForTest } from './read-anonymous-bucket.js';
import { setDailyScrapeGateForTest } from './daily-rebuild-gate.js';
import { loadDiscoveryCandidatesByList } from './load-candidates.js';

// Story 15.11 AC 4 to 8, 12: the tick on the real test database. Every `now` is pinned (Jakarta is UTC+7: 06:00 UTC is 13:00 on the same day).
const PREFIX = 'daily-rebuild-15-11 ';
const T_0500 = new Date('2036-03-10T05:00:00Z');
const T_0530 = new Date('2036-03-10T05:30:00Z');
const T_0529 = new Date('2036-03-10T05:29:59Z');
const T_0555 = new Date('2036-03-10T05:55:00Z');
const T_0440 = new Date('2036-03-10T04:40:00Z');
const NEXT_DAY = new Date('2036-03-11T05:00:00Z');
const plenty = () => 300_000;
const SETTLED = async () => ({ waitingFor: [] });

test('runDiscoveryRebuildTick (Story 15.11)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const deleteRow = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  await deleteRow();
  const created: string[] = [];
  async function seed(name: string, start: string) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true });
    created.push(event.id);
    return event.id;
  }
  const lines: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  const logs = () => lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) as Array<Record<string, any>>;
  const runQuiet = async (now: Date, remaining: () => number = plenty) => {
    lines.length = 0;
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    const lambdaName = process.env.AWS_LAMBDA_FUNCTION_NAME;
    process.env.AWS_LAMBDA_FUNCTION_NAME = 'test-notifier';
    try { return await runDiscoveryRebuildTick({ now, getRemainingTimeInMillis: remaining, readClock: () => now }); } finally {
      console.log = realLog; console.error = realError;
      if (lambdaName === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME; else process.env.AWS_LAMBDA_FUNCTION_NAME = lambdaName;
    }
  };
  const switchBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  t.after(async () => {
    setDailyScrapeGateForTest(null);
    setAnonymousCandidatesLoaderForTest(null);
    enableQueryDebug(false);
    if (switchBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED; else process.env.DISCOVERY_PERSONALIZATION_ENABLED = switchBefore;
    await db.delete(events).where(inArray(events.id, created));
    await deleteRow();
  });
  setDailyScrapeGateForTest(SETTLED);
  const e1 = await seed('today', '2036-03-10');
  const e2 = await seed('soon', '2036-03-12');
  const ours = (ids: string[]) => ids.filter((id) => created.includes(id));

  await t.test('constants: 04:30 due, 05:30 wait limit, 05:55 last tick, 30 s guard (the stack test pins the same cron times)', () => {
    assert.deepStrictEqual([DAILY_RUN_DUE_MINUTE_UTC, DAILY_RUN_WAIT_LIMIT_MINUTE_UTC, DAILY_RUN_LAST_TICK_MINUTE_UTC, DAILY_RUN_MIN_REMAINING_MS], [270, 330, 355, 30_000]);
  });

  await t.test('no row, switch unset: the tick inserts it (DAILY, daily_run_at set), result has the contract shape', async () => {
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    assert.strictEqual(await readAnonymousDailyRunAt(), null);
    const result = await runQuiet(T_0500);
    assert.deepStrictEqual(result, { state: 'RAN', anonymousBuilt: true, usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    const [row] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(row.builtBy, 'DAILY');
    assert.strictEqual(row.forDay, '2036-03-10');
    assert.ok(row.dailyRunAt && row.dailyRunAt.getTime() > 0);
    assert.deepStrictEqual(new Set(ours((await readAnonymousRow('ANYTIME'))!.ids)), new Set([e1, e2]));
    assert.ok(await readAnonymousDailyRunAt() instanceof Date);
  });

  await t.test('logs: tick line with the listed fields, build line with builtBy DAILY and counts, no id or error text', () => {
    const tick = logs().find((l) => l.event === 'discovery_rebuild_tick')!;
    assert.deepStrictEqual(Object.keys(tick).sort(), ['anonymousBuilt', 'durationMs', 'event', 'lastTick', 'state', 'usersBuilt', 'usersFailed', 'usersLeft', 'waitingFor'].sort());
    assert.deepStrictEqual([tick.state, tick.waitingFor, tick.anonymousBuilt, tick.lastTick], ['RAN', [], true, false]);
    const build = logs().find((l) => l.event === 'discovery_anonymous_build')!;
    assert.strictEqual(build.builtBy, 'DAILY');
    assert.ok(build.candidates.anytime >= 2 && build.lists.anytime >= 2 && build.written === true && typeof build.durationMs === 'number');
    assert.ok(!lines.join('\n').includes(e1), 'no event id in a log line');
  });

  await t.test('a second tick the same day builds nothing: idempotent, one SELECT, no candidate load', async () => {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await runQuiet(T_0555);
    assert.strictEqual(getExecutedQueryCount(), 1);
    enableQueryDebug(false);
    assert.deepStrictEqual(result, { state: 'RAN', anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    assert.ok(!lines.some((l) => l.includes('DiscoveryDailyRunIncomplete')), 'a last tick with nothing left emits no metric');
  });

  await t.test('switch on gives the same anonymous result (AD-69 rule 1: the anonymous step does not read it)', async () => {
    const before = (await readAnonymousRow('ANYTIME'))!.ids;
    await deleteRow();
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    const result = await runQuiet(T_0500);
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    assert.strictEqual(result.anonymousBuilt, true);
    assert.deepStrictEqual(ours((await readAnonymousRow('ANYTIME'))!.ids).sort(), ours(before).sort());
  });

  await t.test('a row built by a read (daily_run_at null) is rebuilt once; yesterday\'s daily_run_at is due; one before 04:30 today is due', async () => {
    await deleteRow();
    await writeAnonymousBucket({ lists: { anytime: [], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T01:00:00Z'), builtBy: 'INLINE' });
    assert.strictEqual(await readAnonymousDailyRunAt(), null, 'a read-built row never satisfies the daily run');
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true);
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, false);
    await db.execute(sql`UPDATE discovery_buckets SET daily_run_at = '2036-03-09T05:00:00Z' WHERE user_id IS NULL`);
    assert.strictEqual((await runQuiet(new Date('2036-03-10T05:10:00Z'))).anonymousBuilt, true, 'yesterday');
    await db.execute(sql`UPDATE discovery_buckets SET daily_run_at = '2036-03-10T04:29:59Z' WHERE user_id IS NULL`);
    assert.strictEqual((await runQuiet(new Date('2036-03-10T05:11:00Z'))).anonymousBuilt, true, 'before 04:30 today');
    await db.execute(sql`UPDATE discovery_buckets SET daily_run_at = '2036-03-10T04:30:00Z' WHERE user_id IS NULL`);
    assert.strictEqual((await runQuiet(new Date('2036-03-10T05:12:00Z'))).anonymousBuilt, false, 'exactly 04:30 is not due');
  });

  await t.test('waiting before 05:30 UTC, not from 05:30 on, whatever the conditions say (boundary 05:29:59 / 05:30:00)', async () => {
    await deleteRow();
    setDailyScrapeGateForTest(async () => ({ waitingFor: ['batch', 'ingestionQueue'] }));
    const waiting = await runQuiet(T_0529);
    assert.deepStrictEqual(waiting, { state: 'WAITING', anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    assert.strictEqual(await readAnonymousRow('ANYTIME'), null, 'a waiting tick builds nothing');
    const tick = logs().find((l) => l.event === 'discovery_rebuild_tick')!;
    assert.deepStrictEqual([tick.state, tick.waitingFor], ['WAITING', ['batch', 'ingestionQueue']]);
    const atLimit = await runQuiet(T_0530);
    assert.strictEqual(atLimit.state, 'RAN');
    assert.strictEqual(atLimit.anonymousBuilt, true);
    setDailyScrapeGateForTest(SETTLED);
  });

  await t.test('less than 30 s left: nothing built; the last tick then raises the metric; an earlier tick does not', async () => {
    await deleteRow();
    const early = await runQuiet(T_0440, () => 29_999);
    assert.strictEqual(early.anonymousBuilt, false);
    assert.ok(!lines.some((l) => l.includes('DiscoveryDailyRunIncomplete')));
    assert.strictEqual(await readAnonymousRow('ANYTIME'), null);
    const last = await runQuiet(T_0555, () => 29_999);
    assert.strictEqual(last.anonymousBuilt, false);
    assert.strictEqual(logs().find((l) => l.event === 'discovery_rebuild_tick')!.lastTick, true);
    assert.ok(lines.some((l) => l.includes('DiscoveryDailyRunIncomplete')), 'the metric line is written');
    assert.strictEqual((await runQuiet(T_0440, () => 30_000)).anonymousBuilt, true, '30 s exactly is enough');
  });

  await t.test('a failing loader never throws out of the tick, logs the name only, leaves the row due; the next tick builds it', async () => {
    await deleteRow();
    setAnonymousCandidatesLoaderForTest(async () => { throw new RangeError('secret loader text'); });
    const failed = await runQuiet(T_0440);
    assert.strictEqual(failed.anonymousBuilt, false);
    assert.ok(lines.some((l) => l.includes('discovery_rebuild_tick_failed') && l.includes('RangeError')));
    assert.ok(!lines.join(' ').includes('secret loader text'));
    assert.strictEqual(await readAnonymousDailyRunAt(), null);
    const lastFailed = await runQuiet(T_0555);
    assert.ok(lastFailed.anonymousBuilt === false && lines.some((l) => l.includes('DiscoveryDailyRunIncomplete')), 'a failed last tick raises the alarm metric');
    setAnonymousCandidatesLoaderForTest(null);
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true);
  });

  await t.test('a failing gate does not throw either', async () => {
    await deleteRow();
    setDailyScrapeGateForTest(async () => { throw new Error('gate down'); });
    assert.strictEqual((await runQuiet(T_0440)).anonymousBuilt, false);
    setDailyScrapeGateForTest(SETTLED);
  });

  await t.test('a newer row wins the write: not counted as built, daily_run_at unset, the next tick builds again', async () => {
    await deleteRow();
    setAnonymousCandidatesLoaderForTest(async (args) => {
      // A read builds a newer row while the tick is loading.
      await writeAnonymousBucket({ lists: { anytime: [], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T09:00:00Z'), builtBy: 'INLINE' });
      return loadDiscoveryCandidatesByList(args);
    });
    const result = await runQuiet(T_0555);
    assert.strictEqual(result.anonymousBuilt, false);
    assert.strictEqual(await readAnonymousDailyRunAt(), null);
    assert.ok(lines.some((l) => l.includes('DiscoveryDailyRunIncomplete')), 'superseded on the last tick: still due');
    setAnonymousCandidatesLoaderForTest(null);
    await db.execute(sql`UPDATE discovery_buckets SET generated_at = '2036-03-10T00:00:00Z' WHERE user_id IS NULL`);
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true);
  });

  await t.test('two days: the earlier list accumulates, it is not replaced', async () => {
    await deleteRow();
    await runQuiet(T_0500);
    const yesterdayList = (await readAnonymousRow('TODAY'))!.ids;
    assert.ok(ours(yesterdayList).includes(e1));
    await runQuiet(NEXT_DAY);
    assert.strictEqual((await readAnonymousRow('TODAY'))!.forDay, '2036-03-11');
    assert.ok(ours((await readAnonymousRow('ANYTIME'))!.ids).includes(e2));
  });

  const BUILD_LINE_KEYS = ['builtBy', 'candidates', 'durationMs', 'event', 'lists', 'written'];

  await t.test('cross-story (a): a row written by the tick is served by the real read with no claim and no build; both build lines carry the same keys', async () => {
    await deleteRow();
    await runQuiet(T_0500);
    const dailyLine = logs().find((l) => l.event === 'discovery_anonymous_build')!;
    enableQueryDebug(true);
    resetExecutedQueryCount();
    lines.length = 0;
    const served = await readAnonymousBucket('ANYTIME', { now: T_0555 });
    assert.strictEqual(getExecutedQueryCount(), 1, 'one SELECT: no claim, no build');
    enableQueryDebug(false);
    assert.strictEqual(served?.source, 'ANONYMOUS');
    assert.ok(ours(served!.ids).includes(e1));
    assert.ok(!lines.some((l) => l.includes('discovery_anonymous_build')));
    // The read build's line, from a stale row on the next Jakarta day.
    await db.execute(sql`UPDATE discovery_buckets SET updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    const origLog = console.log;
    const captured: string[] = [];
    console.log = (...a: unknown[]) => { captured.push(a.map(String).join(' ')); };
    try { await readAnonymousBucket('ANYTIME', { now: new Date('2036-03-10T18:00:00Z') }); } finally { console.log = origLog; }
    const readLine = JSON.parse(captured.find((l) => l.includes('discovery_anonymous_build'))!);
    assert.strictEqual(readLine.builtBy, 'INLINE');
    assert.deepStrictEqual(Object.keys(readLine).sort(), BUILD_LINE_KEYS);
    assert.deepStrictEqual(Object.keys(dailyLine).sort(), BUILD_LINE_KEYS);
  });

  await t.test('cross-story (b): a read build after the Jakarta day change, then a tick: the row is due again and the tick rebuilds it and sets daily_run_at', async () => {
    await deleteRow();
    await runQuiet(T_0500);
    await db.execute(sql`UPDATE discovery_buckets SET updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    const origLog = console.log;
    console.log = () => {};
    try { await readAnonymousBucket('ANYTIME', { now: new Date('2036-03-10T18:00:00Z') }); } finally { console.log = origLog; }
    const [afterRead] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(afterRead.builtBy, 'INLINE');
    assert.strictEqual(afterRead.forDay, '2036-03-11');
    assert.strictEqual(afterRead.dailyRunAt?.toISOString(), T_0500.toISOString(), 'the read leaves daily_run_at as it was');
    const nextMorning = new Date('2036-03-11T05:00:00Z');
    assert.strictEqual((await runQuiet(nextMorning)).anonymousBuilt, true, 'daily_run_at is before 04:30 of the new day: due');
    const [afterTick] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(afterTick.builtBy, 'DAILY');
    assert.strictEqual(afterTick.dailyRunAt?.toISOString(), nextMorning.toISOString());
    assert.strictEqual((await runQuiet(new Date('2036-03-11T05:55:00Z'))).anonymousBuilt, false, 'then it is not due');
  });

  await t.test('the daily write carries the soon ids and the day count of its build', async () => {
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await writeAnonymousBucket({ lists: { anytime: [], today: [], next7: [] }, dayAdded: [5, 0, 0], forDay: '2036-03-10', generatedAt: new Date('2036-03-10T01:00:00Z'), builtBy: 'INLINE' });
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true);
    const [row] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(row.builtBy, 'DAILY');
    assert.ok([e1, e2].every((id) => row.soonIds.includes(id)), 'the events starting on the 10th and the 12th');
    assert.deepStrictEqual(row.dayAdded, [5, 0, 0]);
  });

  await t.test('AC 6c: the write guard also lets the tick win over a newer generated_at of an earlier for_day, or of another algo_version', async () => {
    await deleteRow();
    await writeAnonymousBucket({ lists: { anytime: [], today: [], next7: [] }, forDay: '2036-03-09', generatedAt: new Date('2036-03-10T09:00:00Z'), builtBy: 'INLINE' });
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true, 'earlier for_day, newer generated_at');
    assert.strictEqual((await readAnonymousRow('ANYTIME'))!.forDay, '2036-03-10');
    await deleteRow();
    await writeAnonymousBucket({ lists: { anytime: [], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T09:00:00Z'), builtBy: 'INLINE' });
    await db.execute(sql`UPDATE discovery_buckets SET algo_version = ${DISCOVERY_ALGO_VERSION + 1} WHERE user_id IS NULL`);
    assert.strictEqual((await runQuiet(T_0500)).anonymousBuilt, true, 'other algo_version, newer generated_at');
    assert.strictEqual((await readAnonymousRow('ANYTIME'))!.algoVersion, DISCOVERY_ALGO_VERSION);
    assert.ok(await readAnonymousDailyRunAt() instanceof Date);
  });
});
