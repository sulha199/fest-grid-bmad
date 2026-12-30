import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { discoveryBuckets, userDiscoveryState, userSettings, users } from '@festgrid/database';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { DiscoveryFixtures } from '../test-support/discovery-fixtures.js';
import { setDailyScrapeGateForTest } from './daily-rebuild-gate.js';
import { runDiscoveryRebuildTick } from './daily-rebuild.js';
import {
  computeGbSeconds, DAILY_USER_REBUILD_CAP, recordDailyRunFailure, runUserRebuildStep, selectDueFrequentUsers, setDailyUserCandidatesLoaderForTest,
  type LoadedCandidates,
} from './daily-user-rebuild.js';
import { loadDiscoveryCandidatesByList } from './load-candidates.js';
import { setAnonymousCandidatesLoaderForTest } from './read-anonymous-bucket.js';
import { readUserBucketRow, writeUserBucket } from './user-bucket-store.js';

// Story 15.12 AC 1 to 6, 10 and 11: the selection and the user step on the real test database. `now` is pinned (2036-03-10 05:00Z, which is
// 12:00 on the 10th in Asia/Jakarta and 18:00 on the 9th in Pacific/Pago_Pago); the clock read is injected and later than `now`.
const NOW = new Date('2036-03-10T05:00:00Z');
const CLOCK = new Date('2036-03-10T05:00:02Z');
const DUE_BEFORE = new Date('2036-03-10T04:30:00Z');
const PAGO = 'Pacific/Pago_Pago';
const plenty = () => 300_000;
const JAKARTA_DAYS = ['2036-03-08', '2036-03-09', '2036-03-10'];

/** The table of AC 10 (b): true once the section "Recorded Lambda GB-seconds" has a data row with a number in it. */
export function gbSecondsTableHasDataRow(markdown: string): boolean {
  const lines = markdown.split('\n');
  const heading = lines.findIndex((line) => /Recorded Lambda GB-seconds/i.test(line));
  if (heading < 0) return false;
  const rows: string[] = [];
  for (const line of lines.slice(heading + 1)) {
    if (/^#{1,6}\s/.test(line)) break;
    if (/^\s*\|/.test(line)) rows.push(line);
  }
  // The first row is the header and the second the separator; a data row has a digit in some cell.
  return rows.slice(2).some((row) => /\d/.test(row.replace(/[|\-:\s]/g, '')));
}

const BACKEND_DOC = resolve(process.cwd(), '../../docs/infrastructure/2-backend.md');

test('the daily user rebuild (Story 15.12)', async (t) => {
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  const memoryBefore = process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  delete process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE;
  const shared = new DiscoveryFixtures();
  const e1 = await shared.event('u-today', '2036-03-10');
  const e2 = await shared.event('u-soon', '2036-03-12');
  const mine = [e1, e2];
  const lines: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  const logs = () => lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) as Array<Record<string, any>>;
  const quiet = () => {
    lines.length = 0;
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
  };
  const loud = () => { console.log = realLog; console.error = realError; };
  const run = async (extra: Partial<Parameters<typeof runUserRebuildStep>[0]> = {}) => {
    quiet();
    try {
      return await runUserRebuildStep({ now: NOW, getRemainingTimeInMillis: plenty, readClock: () => CLOCK, anonymousStillDue: false, anonymous: null, ...extra });
    } finally { loud(); }
  };
  let scope = new DiscoveryFixtures();
  // Story 17.1: personalization is off by default (also with no settings row), so a frequent user who must be selected gets a row with it on.
  // `settings: 'none'` leaves the user with no row (the default, off); the test writes any other row itself.
  async function frequent(label: string, extra: { timezone?: string | null; openDays?: string[]; lastOpenedAt?: string; settings?: 'on' | 'none' } = {}) {
    const userId = await scope.user(label, { settings: extra.settings });
    if (extra.timezone !== undefined) await db.update(users).set({ timezone: extra.timezone }).where(eq(users.id, userId));
    await db.insert(userDiscoveryState).values({
      userId,
      openDays: extra.openDays ?? JAKARTA_DAYS,
      lastOpenedAt: new Date(extra.lastOpenedAt ?? '2036-03-10T03:00:00Z'),
    });
    return userId;
  }
  const bucket = async (userId: string) => (await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, userId)))[0];
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const selectedAmong = async (ids: string[], cap = DAILY_USER_REBUILD_CAP) => (await selectDueFrequentUsers({ now: NOW, cap })).map((u) => u.userId).filter((id) => ids.includes(id));
  const loaderCalls: string[] = [];
  const spyLoader: typeof loadDiscoveryCandidatesByList = async (args) => { loaderCalls.push(args.timezone); return loadDiscoveryCandidatesByList(args); };
  t.beforeEach(async () => {
    await scope.cleanup();
    scope = new DiscoveryFixtures();
    loaderCalls.length = 0;
    setDailyUserCandidatesLoaderForTest(spyLoader);
  });
  t.after(async () => {
    loud();
    setDailyUserCandidatesLoaderForTest(null);
    setAnonymousCandidatesLoaderForTest(null);
    setDailyScrapeGateForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED; else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (memoryBefore === undefined) delete process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE; else process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE = memoryBefore;
    await scope.cleanup();
    await shared.cleanup();
  });

  await t.test('AC 10 (c): the cap is 500; above 500 it needs a recorded GB-seconds figure in the docs table (negative controls on copies)', () => {
    assert.strictEqual(DAILY_USER_REBUILD_CAP, 500);
    const doc = readFileSync(BACKEND_DOC, 'utf8');
    assert.ok(/Daily user rebuild \(Story 15\.12\)/.test(doc), 'the section exists');
    assert.ok(/Recorded Lambda GB-seconds/.test(doc), 'the table exists');
    assert.ok(DAILY_USER_REBUILD_CAP <= 500 || gbSecondsTableHasDataRow(doc), 'a cap above 500 needs a recorded figure');
    const empty = '### Recorded Lambda GB-seconds\n\n| Month | GB-seconds | Share | Cap | By |\n| --- | --- | --- | --- | --- |\n\nNext.';
    const filled = `${empty.replace('\n\nNext.', '')}\n| 2027-01 | 4210 | 1% | 500 | owner, 2027-02-01 |\n`;
    assert.strictEqual(gbSecondsTableHasDataRow(empty), false);
    assert.strictEqual(gbSecondsTableHasDataRow(filled), true);
    assert.strictEqual(gbSecondsTableHasDataRow('no table here'), false);
    const guard = (cap: number, md: string) => cap <= 500 || gbSecondsTableHasDataRow(md);
    assert.strictEqual(guard(501, empty), false, 'cap 501 with no data row fails');
    assert.strictEqual(guard(501, filled), true, 'cap 501 with a filled row passes');
    assert.strictEqual(guard(500, empty), true);
  });

  await t.test('computeGbSeconds: duration x memory, three decimals, null without a memory value', () => {
    assert.strictEqual(computeGbSeconds(2000, 1024), 2);
    assert.strictEqual(computeGbSeconds(1500, 512), 0.75);
    assert.strictEqual(computeGbSeconds(1234, 1024), 1.234);
    assert.strictEqual(computeGbSeconds(1000, null), null);
  });

  await t.test('AC 1: who is selected (open days in the viewer zone, deleted, setting, unknown zone, due, failures, order)', async () => {
    const three = await frequent('sel-three', { lastOpenedAt: '2036-03-10T03:00:00Z' });
    const two = await frequent('sel-two', { openDays: ['2036-03-09', '2036-03-10'] });
    const old = await frequent('sel-old-day', { openDays: ['2036-03-02', '2036-03-09', '2036-03-10'] });
    const edge = await frequent('sel-edge', { openDays: ['2036-03-04', '2036-03-05', '2036-03-10'], lastOpenedAt: '2036-03-10T02:00:00Z' });
    // Pago Pago is on the 9th now: the open day of the 10th is in its future and does not count, so two days remain; Jakarta would count three.
    const pagoFuture = await frequent('sel-pago-future', { timezone: PAGO, openDays: ['2036-03-08', '2036-03-09', '2036-03-10'] });
    const pagoThree = await frequent('sel-pago-three', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T01:00:00Z' });
    const badZone = await frequent('sel-bad-zone', { timezone: 'Not/AZone', lastOpenedAt: '2036-03-10T00:30:00Z' });
    const deleted = await frequent('sel-deleted');
    await db.update(users).set({ deletedAt: new Date('2036-03-09T00:00:00Z') }).where(eq(users.id, deleted));
    const off = await frequent('sel-off', { settings: 'none' });
    await db.insert(userSettings).values({ userId: off, personalizationEnabled: false });
    // Story 17.1: no settings row at all reads off, so it is not selected either.
    const noRow = await frequent('sel-no-row', { settings: 'none' });
    const on = await frequent('sel-on-row', { lastOpenedAt: '2036-03-09T23:00:00Z' });
    const neverOpened = await frequent('sel-never-opened');
    await db.execute(sql`UPDATE user_discovery_state SET last_opened_at = NULL WHERE user_id = ${neverOpened}::uuid`);
    const all = [three, two, old, edge, pagoFuture, pagoThree, badZone, deleted, off, noRow, on, neverOpened];
    assert.deepStrictEqual(await selectedAmong(all), [three, edge, pagoThree, badZone, on, neverOpened], 'newest last_opened_at first, a null one last (NULLS LAST, no filter on it)');
  });

  await t.test('AC 1: due by no bucket, daily_run_at null, yesterday; not due at 04:30 or later today (a read never satisfies the run)', async () => {
    const noBucket = await frequent('due-none', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    const nullRun = await frequent('due-null', { lastOpenedAt: '2036-03-10T03:59:00Z' });
    const yesterday = await frequent('due-yesterday', { lastOpenedAt: '2036-03-10T03:58:00Z' });
    const beforeCut = await frequent('due-0429', { lastOpenedAt: '2036-03-10T03:57:00Z' });
    const exactly = await frequent('due-0430', { lastOpenedAt: '2036-03-10T03:56:00Z' });
    const later = await frequent('due-0500', { lastOpenedAt: '2036-03-10T03:55:00Z' });
    const seed = (userId: string, dailyRunAt: string | null) => db.execute(sql`
      INSERT INTO discovery_buckets (user_id, for_day, generated_at, built_by, algo_version, daily_run_at)
      VALUES (${userId}::uuid, '2036-03-10', '2036-03-09T00:00:00Z', 'INLINE', 1, ${dailyRunAt}::timestamptz)`);
    await seed(nullRun, null);
    await seed(yesterday, '2036-03-09T05:00:00Z');
    await seed(beforeCut, '2036-03-10T04:29:59Z');
    await seed(exactly, DUE_BEFORE.toISOString());
    await seed(later, '2036-03-10T05:00:00Z');
    assert.deepStrictEqual(await selectedAmong([noBucket, nullRun, yesterday, beforeCut, exactly, later]), [noBucket, nullRun, yesterday, beforeCut]);
  });

  await t.test('AC 1 and 3: failed twice today is not selected; twice yesterday is; once today is', async () => {
    const twiceToday = await frequent('fail-2-today', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    const twiceYesterday = await frequent('fail-2-yesterday', { lastOpenedAt: '2036-03-10T03:59:00Z' });
    const onceToday = await frequent('fail-1-today', { lastOpenedAt: '2036-03-10T03:58:00Z' });
    const set = (userId: string, day: string, count: number) => db.update(userDiscoveryState).set({ dailyRunFailureDay: day, dailyRunFailureCount: count }).where(eq(userDiscoveryState.userId, userId));
    await set(twiceToday, '2036-03-10', 2);
    await set(twiceYesterday, '2036-03-09', 2);
    await set(onceToday, '2036-03-10', 1);
    assert.deepStrictEqual(await selectedAmong([twiceToday, twiceYesterday, onceToday]), [twiceYesterday, onceToday]);
    // The failure counter: restarts at 1 on a new day, adds 1 on the same day.
    assert.strictEqual(await recordDailyRunFailure({ userId: twiceYesterday, now: NOW }), 1);
    assert.strictEqual(await recordDailyRunFailure({ userId: twiceYesterday, now: NOW }), 2);
    assert.strictEqual((await state(twiceYesterday)).dailyRunFailureDay, '2036-03-10');
    const missing = await scope.user('fail-no-state-row');
    assert.strictEqual(await recordDailyRunFailure({ userId: missing, now: NOW }), 1, 'the state row may be missing');
  });

  await t.test('AC 2: the cap is per day: the rows written today count against it', async () => {
    const ids = [await frequent('cap-a', { lastOpenedAt: '2036-03-10T04:00:00Z' }), await frequent('cap-b', { lastOpenedAt: '2036-03-10T03:59:00Z' }), await frequent('cap-c', { lastOpenedAt: '2036-03-10T03:58:00Z' })];
    const [{ built }] = (await db.execute(sql`SELECT count(*)::int AS built FROM discovery_buckets WHERE user_id IS NOT NULL AND daily_run_at >= ${DUE_BEFORE.toISOString()}::timestamptz`)) as unknown as Array<{ built: number }>;
    assert.strictEqual(built, 0, 'no user row of today before this test');
    assert.deepStrictEqual(await selectedAmong(ids, 2), ids.slice(0, 2), 'a cap of 2 takes the two most recently seen');
    assert.deepStrictEqual(await selectedAmong(ids, 0), []);
    await db.execute(sql`INSERT INTO discovery_buckets (user_id, for_day, generated_at, built_by, algo_version, daily_run_at) VALUES (${ids[0]}::uuid, '2036-03-10', '2036-03-10T04:40:00Z', 'DAILY', 1, '2036-03-10T04:40:00Z')`);
    // The cap is now 1 built today: a cap of 2 leaves one place, a cap of 1 none.
    assert.deepStrictEqual(await selectedAmong(ids, 2), [ids[1]]);
    assert.deepStrictEqual(await selectedAmong(ids, 1), []);
  });

  await t.test('AC 3 and 5: a missing bucket is built (DAILY, stamps = the clock read, for_day = the viewer day, no on-demand claim); a second run builds nobody', async () => {
    const jakarta = await frequent('build-jakarta', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    const pago = await frequent('build-pago', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T03:00:00Z' });
    const result = await run();
    assert.deepStrictEqual(result, { usersBuilt: 2, usersFailed: 0, usersLeft: 0 });
    const a = await bucket(jakarta);
    assert.strictEqual(a.builtBy, 'DAILY');
    assert.strictEqual(a.forDay, '2036-03-10');
    assert.strictEqual(a.generatedAt.toISOString(), CLOCK.toISOString());
    assert.strictEqual(a.dailyRunAt?.toISOString(), CLOCK.toISOString());
    assert.ok(a.anytimeIds.some((id) => mine.includes(id)), 'the list holds the candidates');
    const b = await bucket(pago);
    assert.strictEqual(b.forDay, '2036-03-09', 'the viewer day of the zone');
    assert.strictEqual((await state(jakarta)).onDemandCount, 0, 'the daily run claims no on-demand budget');
    const again = await run();
    assert.deepStrictEqual(again, { usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    assert.strictEqual((await bucket(jakarta)).generatedAt.toISOString(), CLOCK.toISOString(), 'idempotent: not rewritten');
  });

  await t.test('AC 3: a bucket a read built this morning is rebuilt once (a read never satisfies the run)', async () => {
    const userId = await frequent('read-built');
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: [e2], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T03:00:00Z'), builtBy: 'INLINE' }), 'WRITTEN');
    assert.strictEqual((await bucket(userId)).dailyRunAt, null);
    assert.strictEqual((await run()).usersBuilt, 1);
    const row = await readUserBucketRow(userId, 'ANYTIME');
    assert.strictEqual(row?.meta.builtBy, 'DAILY');
    assert.strictEqual((await run()).usersBuilt, 0);
  });

  await t.test('AC 3 and 6: one failing user does not stop the next; the failure is counted, retried once, then given up; usersLeft follows', async () => {
    const failing = await frequent('fail-first', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T04:30:00Z' });
    const fine = await frequent('fail-second', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    setDailyUserCandidatesLoaderForTest(async (args) => {
      if (args.timezone === PAGO) throw new RangeError('secret loader text');
      return loadDiscoveryCandidatesByList(args);
    });
    const first = await run();
    assert.deepStrictEqual(first, { usersBuilt: 1, usersFailed: 1, usersLeft: 1 }, 'failed with a count below 2: retried, so left');
    assert.ok(await bucket(fine));
    assert.strictEqual(await bucket(failing), undefined);
    assert.deepStrictEqual([(await state(failing)).dailyRunFailureDay, (await state(failing)).dailyRunFailureCount], ['2036-03-10', 1]);
    const failedLine = logs().find((l) => l.event === 'discovery_user_build' && l.outcome === 'FAILED')!;
    assert.deepStrictEqual([failedLine.builtBy, failedLine.message], ['DAILY', 'RangeError']);
    assert.ok(!lines.join(' ').includes('secret loader text'), 'error text never logged');
    const second = await run();
    assert.deepStrictEqual(second, { usersBuilt: 0, usersFailed: 1, usersLeft: 0 }, 'a second failure gives the user up');
    assert.strictEqual((await state(failing)).dailyRunFailureCount, 2);
    const third = await run();
    assert.deepStrictEqual(third, { usersBuilt: 0, usersFailed: 0, usersLeft: 0 }, 'not selected a third time that day');
    const run3 = logs().find((l) => l.event === 'discovery_user_rebuild_run')!;
    assert.strictEqual(run3.selected, 0);
  });

  await t.test('AC 4: a failed candidate load is remembered for the tick: the next user of that zone and day fails fast, the load is not repeated, the attempt is counted', async () => {
    const own = await frequent('lf-pago-1', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T04:30:00Z' });
    const fastFail = await frequent('lf-pago-2', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T04:20:00Z' });
    const fine = await frequent('lf-fine', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    setDailyUserCandidatesLoaderForTest(async (args) => {
      loaderCalls.push(args.timezone);
      if (args.timezone === PAGO) throw new RangeError('slow failing load');
      return loadDiscoveryCandidatesByList(args);
    });
    const result = await run();
    assert.deepStrictEqual(result, { usersBuilt: 1, usersFailed: 2, usersLeft: 2 });
    assert.deepStrictEqual(loaderCalls, [PAGO, 'Asia/Jakarta'], 'the failing load ran once');
    assert.strictEqual(logs().find((l) => l.event === 'discovery_user_rebuild_run')!.candidateLoads, 2, 'the failed attempt counts');
    assert.ok(await bucket(fine));
    // Count once per key (owner, 2026-12-26): only the user whose own attempt hit the load error is charged; the fast failure writes nothing.
    assert.strictEqual((await state(own)).dailyRunFailureCount, 1);
    assert.strictEqual((await state(fastFail)).dailyRunFailureCount, 0, 'no failure written to the fast-failing user');
    assert.strictEqual((await state(fastFail)).dailyRunFailureDay, null);
    assert.ok((await selectedAmong([fastFail])).includes(fastFail), 'it stays due for the next tick');
    // A second tick with the load still failing: the first user is given up (2 failures), the other is still not charged and not given up.
    assert.deepStrictEqual(await run(), { usersBuilt: 0, usersFailed: 2, usersLeft: 1 });
    assert.strictEqual((await state(own)).dailyRunFailureCount, 2);
    assert.strictEqual((await state(fastFail)).dailyRunFailureCount, 0);
    assert.ok((await selectedAmong([fastFail])).includes(fastFail));
  });

  await t.test('AC 3: a failing failure-write is logged by name and never stops the tick', async () => {
    const victim = await frequent('fw-victim', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T04:30:00Z' });
    const fine = await frequent('fw-fine', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    setDailyUserCandidatesLoaderForTest(async (args) => {
      if (args.timezone === PAGO) {
        // The user disappears under the run: the build fails and so does the write of the failure (the state row cannot be created).
        await db.delete(users).where(eq(users.id, victim));
        throw new TypeError('gone');
      }
      return loadDiscoveryCandidatesByList(args);
    });
    const result = await run();
    assert.strictEqual(result.usersFailed, 1);
    assert.strictEqual(result.usersBuilt, 1);
    assert.ok(await bucket(fine));
    assert.ok(logs().some((l) => l.event === 'discovery_user_failure_write_failed' && typeof l.message === 'string'));
  });

  await t.test('AC 3: SUPERSEDED (a newer build won) is neither built nor failed and stays due; REVOKED (a reset later than the clock) is skipped', async () => {
    const superseded = await frequent('sup', { lastOpenedAt: '2036-03-10T04:30:00Z' });
    await db.execute(sql`INSERT INTO discovery_buckets (user_id, for_day, generated_at, built_by, algo_version, daily_run_at)
      VALUES (${superseded}::uuid, '2036-03-10', '2036-03-10T09:00:00Z', 'INLINE', 1, '2036-03-09T05:00:00Z')`);
    const revoked = await frequent('rev', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    await db.update(userDiscoveryState).set({ resetAt: new Date('2036-03-10T06:00:00Z') }).where(eq(userDiscoveryState.userId, revoked));
    const result = await run();
    assert.deepStrictEqual(result, { usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    const line = logs().find((l) => l.event === 'discovery_user_rebuild_run')!;
    assert.deepStrictEqual([line.selected, line.built, line.failed, line.superseded, line.revoked, line.left], [2, 0, 0, 1, 1, 0]);
    assert.ok((await selectedAmong([superseded])).includes(superseded), 'a superseded user stays due');
    assert.strictEqual(await bucket(revoked), undefined);
  });

  await t.test('AC 6: less than 30 s left stops before the first user (usersLeft = selected); 30 s is enough; running out mid-run leaves the rest', async () => {
    const ids = [await frequent('time-a', { lastOpenedAt: '2036-03-10T04:00:00Z' }), await frequent('time-b', { lastOpenedAt: '2036-03-10T03:59:00Z' }), await frequent('time-c', { lastOpenedAt: '2036-03-10T03:58:00Z' })];
    assert.deepStrictEqual(await run({ getRemainingTimeInMillis: () => 29_999 }), { usersBuilt: 0, usersFailed: 0, usersLeft: 3 });
    assert.strictEqual(await bucket(ids[0]), undefined);
    let calls = 0;
    assert.deepStrictEqual(await run({ getRemainingTimeInMillis: () => (calls++ < 1 ? 300_000 : 1000) }), { usersBuilt: 1, usersFailed: 0, usersLeft: 2 });
    assert.ok(await bucket(ids[0]));
    assert.deepStrictEqual(await run({ getRemainingTimeInMillis: () => 30_000 }), { usersBuilt: 2, usersFailed: 0, usersLeft: 0 });
  });

  await t.test('AC 4: the switch off, or the anonymous row still due: nobody is selected or built', async () => {
    const userId = await frequent('gate');
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    assert.deepStrictEqual(await run(), { usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.deepStrictEqual(await run({ anonymousStillDue: true }), { usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    assert.strictEqual(await bucket(userId), undefined);
    assert.ok(!logs().some((l) => l.event === 'discovery_user_rebuild_run'), 'no run line when the step did not run');
  });

  await t.test('AC 4: candidate sets: the anonymous Jakarta set is reused, one load per other zone and date, none with nobody selected', async () => {
    assert.deepStrictEqual(await run(), { usersBuilt: 0, usersFailed: 0, usersLeft: 0 });
    assert.deepStrictEqual(loaderCalls, [], 'nobody selected: nothing loads');
    await frequent('sets-jakarta', { lastOpenedAt: '2036-03-10T04:00:00Z' });
    await frequent('sets-makassar', { timezone: 'Asia/Makassar', lastOpenedAt: '2036-03-10T03:59:00Z' });
    await frequent('sets-pago-1', { timezone: PAGO, openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T03:58:00Z' });
    await frequent('sets-pago-2', { timezone: 'Pacific/Midway', openDays: ['2036-03-03', '2036-03-04', '2036-03-09'], lastOpenedAt: '2036-03-10T03:57:00Z' });
    const empty = { anytime: [], today: [], next7: [] };
    const anonymous: LoadedCandidates = { candidates: empty, at: new Date('2036-03-10T04:59:00Z'), forDay: '2036-03-10' };
    assert.strictEqual((await run({ anonymous })).usersBuilt, 4);
    assert.deepStrictEqual(loaderCalls, ['Asia/Makassar', PAGO, 'Pacific/Midway'], 'only Asia/Jakarta reuses the anonymous set; the load depends on the zone, so Makassar on the same date, Pago and Midway each load once');
    assert.strictEqual(logs().find((l) => l.event === 'discovery_user_rebuild_run')!.candidateLoads, 3);
    const jakarta = await db.execute(sql`SELECT generated_at, daily_run_at FROM discovery_buckets b JOIN users u ON u.id = b.user_id WHERE u.name = 'sets-jakarta'`) as unknown as Array<{ generated_at: string; daily_run_at: string }>;
    assert.strictEqual(new Date(jakarta[0].generated_at).toISOString(), '2036-03-10T04:59:00.000Z', 'the Jakarta stamps are the anonymous clock read');
    assert.strictEqual(new Date(jakarta[0].daily_run_at).toISOString(), '2036-03-10T04:59:00.000Z');
    const pago = await db.execute(sql`SELECT generated_at FROM discovery_buckets b JOIN users u ON u.id = b.user_id WHERE u.name = 'sets-pago-1'`) as unknown as Array<{ generated_at: string }>;
    assert.strictEqual(new Date(pago[0].generated_at).toISOString(), CLOCK.toISOString(), 'an extra load stamps its own clock read');
    // Without the anonymous set (the row was not due this tick) the user step loads the Jakarta set itself, once.
    await db.execute(sql`UPDATE discovery_buckets SET daily_run_at = '2036-03-09T00:00:00Z' WHERE user_id IS NOT NULL AND daily_run_at IS NOT NULL AND generated_at <= '2036-03-10T05:00:03Z'`);
    loaderCalls.length = 0;
    await run();
    assert.deepStrictEqual([...loaderCalls].sort(), ['Asia/Jakarta', 'Asia/Makassar', PAGO, 'Pacific/Midway'].sort(), 'one load per zone and date');
  });

  await t.test('AC 11 and 10: log lines hold counts and durations only; gbSeconds from the memory size, null without it', async () => {
    const userId = await frequent('logs');
    await run();
    const run1 = logs().find((l) => l.event === 'discovery_user_rebuild_run')!;
    assert.deepStrictEqual(Object.keys(run1).sort(), ['built', 'candidateLoads', 'durationMs', 'event', 'failed', 'gbSeconds', 'left', 'memoryMb', 'revoked', 'selected', 'superseded']);
    assert.deepStrictEqual([run1.selected, run1.built, run1.memoryMb, run1.gbSeconds], [1, 1, null, null]);
    const build = logs().find((l) => l.event === 'discovery_user_build')!;
    assert.deepStrictEqual(Object.keys(build).sort(), ['builtBy', 'candidates', 'durationMs', 'event', 'outcome', 'sizes']);
    assert.deepStrictEqual([build.builtBy, build.outcome], ['DAILY', 'WRITTEN']);
    const text = lines.join('\n');
    assert.ok(!text.includes(userId) && !mine.some((id) => text.includes(id)), 'no user id or event id');
    await db.update(userDiscoveryState).set({ dailyRunFailureDay: null }).where(eq(userDiscoveryState.userId, userId));
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id = ${userId}::uuid`);
    process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE = '1024';
    await run();
    delete process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE;
    const run2 = logs().find((l) => l.event === 'discovery_user_rebuild_run')!;
    assert.strictEqual(run2.memoryMb, 1024);
    assert.strictEqual(run2.gbSeconds, computeGbSeconds(run2.durationMs, 1024));
  });

  await t.test('the tick: users are built after the anonymous step with its clock read; a still-due anonymous row builds nobody; the switch off builds only the anonymous row', async () => {
    setDailyScrapeGateForTest(async () => ({ waitingFor: [] }));
    const userId = await frequent('tick-user');
    const tickClock = new Date('2036-03-10T05:00:01Z');
    const tick = async () => { quiet(); try { return await runDiscoveryRebuildTick({ now: NOW, getRemainingTimeInMillis: plenty, readClock: () => tickClock }); } finally { loud(); } };
    const dropAnonymous = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await dropAnonymous();
    try {
      delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
      const off = await tick();
      assert.deepStrictEqual([off.anonymousBuilt, off.usersBuilt], [true, 0]);
      assert.strictEqual(await bucket(userId), undefined);
      await dropAnonymous();
      process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
      // The anonymous write loses to a newer row, so the row stays due and no user is built (AC 4).
      setAnonymousCandidatesLoaderForTest(async (args) => {
        await db.execute(sql`INSERT INTO discovery_buckets (user_id, for_day, generated_at, built_by, algo_version) VALUES (NULL, '2036-03-10', '2036-03-10T09:00:00Z', 'INLINE', ${DISCOVERY_ALGO_VERSION}::int) ON CONFLICT (area_key) WHERE user_id IS NULL DO NOTHING`);
        return loadDiscoveryCandidatesByList(args);
      });
      const stuck = await tick();
      assert.deepStrictEqual([stuck.anonymousBuilt, stuck.usersBuilt], [false, 0]);
      assert.strictEqual(await bucket(userId), undefined);
      setAnonymousCandidatesLoaderForTest(null);
      await dropAnonymous();
      const done = await tick();
      assert.deepStrictEqual(done, { state: 'RAN', anonymousBuilt: true, usersBuilt: 1, usersFailed: 0, usersLeft: 0 });
      const row = await bucket(userId);
      const [anonymous] = await db.select().from(discoveryBuckets).where(sql`user_id IS NULL`);
      assert.strictEqual(row.generatedAt.toISOString(), anonymous.dailyRunAt?.toISOString(), 'the Jakarta user row is not older than the daily run');
      assert.strictEqual(loaderCalls.length, 0, 'the anonymous set was handed over: the user step loaded nothing');
      assert.strictEqual((await tick()).usersBuilt, 0, 'a second tick the same day builds nobody');
    } finally {
      setAnonymousCandidatesLoaderForTest(null);
      setDailyScrapeGateForTest(null);
      await dropAnonymous();
    }
  });

  await t.test('AC 6: a throw from the selection is caught by the tick (the row counts as still due on the last tick)', async () => {
    setDailyScrapeGateForTest(async () => ({ waitingFor: [] }));
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    const original = db.execute.bind(db);
    let armed = false;
    const patched = db as unknown as { execute: typeof db.execute };
    patched.execute = ((query: Parameters<typeof db.execute>[0]) => {
      // Raw selection statements only (drizzle-built queries hold circular column objects that cannot be stringified).
      let text = '';
      try { text = JSON.stringify(query); } catch { text = ''; }
      if (armed && text.includes('pg_timezone_names')) throw new SyntaxError('selection broke');
      return original(query);
    }) as typeof db.execute;
    try {
      armed = true;
      quiet();
      const result = await runDiscoveryRebuildTick({ now: NOW, getRemainingTimeInMillis: plenty, readClock: () => CLOCK });
      loud();
      assert.strictEqual(result.anonymousBuilt, true, 'the anonymous row was built before the selection threw');
      assert.deepStrictEqual([result.usersBuilt, result.usersFailed, result.usersLeft], [0, 0, 0]);
      assert.ok(lines.some((l) => l.includes('discovery_rebuild_tick_failed') && l.includes('SyntaxError')));
    } finally {
      loud();
      patched.execute = original as typeof db.execute;
      setDailyScrapeGateForTest(null);
      await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    }
  });
});
