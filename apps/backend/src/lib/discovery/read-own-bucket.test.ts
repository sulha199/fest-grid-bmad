import test from 'node:test';
import * as assert from 'node:assert';
import { eq, sql } from 'drizzle-orm';
import { discoveryBuckets, events, userDiscoveryState } from '@festgrid/database';
import { db } from '../../db/client.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../test-support/discovery-fixtures.js';
import { readOwnBucket, type OwnBucketContext } from './read-own-bucket.js';
import { rebuildUserBucket, setUserCandidatesLoaderForTest } from './rebuild-user-bucket.js';
import { readUserBucketRow, writeUserBucket } from './user-bucket-store.js';

// Story 15.5 AC 1 to 5, 11 and 12: the reader and the rebuild flow on the real test database. `now` is pinned; the budget is moved by SQL.
const HOUR = 3_600_000;
const at = (hoursAgo: number) => new Date(FIXTURE_NOW.getTime() - hoursAgo * HOUR);
const context = (extra: Partial<OwnBucketContext> = {}): OwnBucketContext => ({ now: FIXTURE_NOW, timezone: 'Asia/Jakarta', location: null, allowBuild: true, ...extra });

test('readOwnBucket and rebuildUserBucket (Story 15.5)', async (t) => {
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  const e1 = await fixtures.event('r1', '2036-03-10');
  const e2 = await fixtures.event('r2', '2036-03-12');
  const e3 = await fixtures.event('r3', '2036-03-30');
  const mine = [e1, e2, e3];
  t.after(async () => {
    setUserCandidatesLoaderForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await fixtures.cleanup();
  });
  const ours = (ids: string[]) => ids.filter((id) => mine.includes(id));
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const fresh = (userId: string, extra: Partial<Parameters<typeof writeUserBucket>[0]> = {}) =>
    writeUserBucket({ userId, lists: { anytime: [e1, e2], today: [e1], next7: [e2] }, forDay: '2036-03-10', generatedAt: at(1), builtBy: 'ON_DEMAND', ...extra });

  await t.test('AC 1: no row builds inline (INLINE, OWN, fresh) and serves the list from the build; the second read serves the row with no claim', async () => {
    const userId = await fixtures.user('read-a');
    assert.strictEqual(await readOwnBucket(userId, 'ANYTIME', context({ allowBuild: false })), null, 'allowBuild false never builds');
    assert.strictEqual(await readUserBucketRow(userId, 'ANYTIME'), null);
    const first = await readOwnBucket(userId, 'ANYTIME', context());
    assert.strictEqual(first?.source, 'OWN');
    assert.strictEqual(first?.stale, false);
    assert.strictEqual(first?.generatedAt.toISOString(), FIXTURE_NOW.toISOString());
    assert.deepStrictEqual(ours(first?.ids ?? []).sort(), [e1, e2, e3].sort());
    const row = await readUserBucketRow(userId, 'ANYTIME');
    assert.strictEqual(row?.meta.builtBy, 'INLINE');
    assert.strictEqual(row?.meta.forDay, '2036-03-10');
    assert.deepStrictEqual(row?.ids, first?.ids, 'served from the build, equal to what was written');
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    const second = await readOwnBucket(userId, 'ANYTIME', context());
    assert.deepStrictEqual(second?.ids, first?.ids);
    assert.strictEqual(second?.stale, false);
    assert.strictEqual((await state(userId)).onDemandCount, 1, 'a fresh row is served with no claim');
  });

  await t.test('AC 2: each of the six reasons serves the row as stale and does not rebuild it', async () => {
    const reasons: [string, (userId: string) => Promise<void>, Partial<Parameters<typeof writeUserBucket>[0]>][] = [
      ['older than 6 hours', async () => undefined, { generatedAt: at(7) }],
      ['for_day differs (ANYTIME)', async () => undefined, { forDay: '2036-03-09' }],
      ['inputs changed after generated_at', async (userId) => { await db.update(userDiscoveryState).set({ inputsChangedAt: at(0.5) }).where(eq(userDiscoveryState.userId, userId)); }, {}],
      ['algo_version differs', async (userId) => { await db.update(discoveryBuckets).set({ algoVersion: 999 }).where(eq(discoveryBuckets.userId, userId)); }, {}],
      ['built by the daily run', async () => undefined, { builtBy: 'DAILY' }],
      ['an active event created after generated_at', async () => { newEventId = await fixtures.event('new', '2036-03-15', { createdAt: at(0.5) }); }, {}],
    ];
    const freshUser = await fixtures.user('read-fresh');
    await fresh(freshUser);
    assert.strictEqual((await readOwnBucket(freshUser, 'ANYTIME', context()))?.stale, false, 'control: the same row is fresh');
    // The "new" event is created in 2036 (after the pinned `generated_at`), so while it is active any row another test file builds at the
    // real clock reads as stale. It is soft-deleted as soon as this case is done, so it exists only for its own check.
    let newEventId: string | null = null;
    try {
      for (const [label, change, extra] of reasons) {
        const userId = await fixtures.user('read-stale');
        await fresh(userId, extra);
        await change(userId);
        const before = await readUserBucketRow(userId, 'ANYTIME');
        const served = await readOwnBucket(userId, 'ANYTIME', context());
        assert.strictEqual(served?.stale, true, label);
        assert.deepStrictEqual(served?.ids, [e1, e2], `${label}: the stored list is served`);
        const after = await readUserBucketRow(userId, 'ANYTIME');
        assert.deepStrictEqual(after?.meta, before?.meta, `${label}: not rebuilt by the read`);
        assert.strictEqual((await state(userId)).onDemandCount, 0, `${label}: no claim`);
      }
    } finally {
      if (newEventId) await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, newEventId));
    }
  });

  await t.test('AC 3: a day change builds TODAY and NEXT_7_DAYS before they are shown; ANYTIME only turns stale; the claim skips the 30 minutes', async () => {
    const userId = await fixtures.user('read-day');
    await fresh(userId, { forDay: '2036-03-09', generatedAt: at(1) });
    // A claim 5 minutes ago: only the day-change exemption lets the build through.
    await db.update(userDiscoveryState).set({ lastOnDemandBuildAt: new Date(FIXTURE_NOW.getTime() - 5 * 60_000), onDemandDay: '2036-03-10', onDemandCount: 1 }).where(eq(userDiscoveryState.userId, userId));
    assert.strictEqual((await readOwnBucket(userId, 'ANYTIME', context()))?.stale, true);
    assert.strictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.meta.forDay, '2036-03-09');
    const today = await readOwnBucket(userId, 'TODAY', context());
    assert.strictEqual(today?.stale, false);
    assert.deepStrictEqual(ours(today?.ids ?? []), [e1]);
    const row = await readUserBucketRow(userId, 'TODAY');
    assert.strictEqual(row?.meta.forDay, '2036-03-10');
    assert.strictEqual(row?.meta.builtBy, 'INLINE');
    assert.strictEqual((await state(userId)).onDemandCount, 2);
  });

  await t.test('AC 5 and AD-66 rule 2: a refused claim serves the old row (stale) or, with no row, DATE', async () => {
    const userId = await fixtures.user('read-refused');
    await fresh(userId, { forDay: '2036-03-09' });
    await db.update(userDiscoveryState).set({ lastOnDemandBuildAt: FIXTURE_NOW, onDemandDay: '2036-03-10', onDemandCount: 6 }).where(eq(userDiscoveryState.userId, userId));
    const served = await readOwnBucket(userId, 'NEXT_7_DAYS', context());
    assert.strictEqual(served?.stale, true, 'the daily cap holds even for a day change');
    assert.deepStrictEqual(served?.ids, [e2]);
    const noRow = await fixtures.user('read-refused-b');
    await db.execute(sql`INSERT INTO user_discovery_state (user_id, last_on_demand_build_at, on_demand_day, on_demand_count) VALUES (${noRow}::uuid, ${FIXTURE_NOW.toISOString()}::timestamptz, '2036-03-10', 1)`);
    assert.strictEqual(await readOwnBucket(noRow, 'ANYTIME', context()), null);
  });

  await t.test('AC 11 and 12: a failed build serves the old row or DATE, spends its slot, and logs the error name only', async () => {
    const userId = await fixtures.user('read-failed');
    setUserCandidatesLoaderForTest(async () => { throw new TypeError(`boom ${userId}`); });
    const logs: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      assert.strictEqual(await readOwnBucket(userId, 'ANYTIME', context()), null);
    } finally {
      console.error = originalError;
      setUserCandidatesLoaderForTest(null);
    }
    assert.strictEqual((await state(userId)).onDemandCount, 1, 'the slot is spent');
    const line = logs.find((l) => l.includes('discovery_user_build'));
    assert.ok(line);
    const parsed = JSON.parse(line);
    assert.strictEqual(parsed.outcome, 'FAILED');
    assert.strictEqual(parsed.message, 'TypeError');
    assert.ok(!line.includes(userId), 'no user id, no error text');
    // Not retried in a loop: the 30 minutes now refuse.
    assert.strictEqual(await readOwnBucket(userId, 'ANYTIME', context()), null);
    assert.strictEqual((await state(userId)).onDemandCount, 1);
  });

  await t.test('AC 6 and 11: a REVOKED write is not served (DATE); a SUPERSEDED write serves the lists it built', async () => {
    const revoked = await fixtures.user('read-revoked');
    await db.execute(sql`INSERT INTO user_discovery_state (user_id, reset_at) VALUES (${revoked}::uuid, ${new Date(FIXTURE_NOW.getTime() + 1000).toISOString()}::timestamptz)`);
    assert.strictEqual(await readOwnBucket(revoked, 'ANYTIME', context()), null);
    assert.strictEqual(await readUserBucketRow(revoked, 'ANYTIME'), null);
    assert.deepStrictEqual(await rebuildUserBucket({ userId: revoked, now: new Date(FIXTURE_NOW.getTime() + 31 * 60_000 * 2), timezone: 'Asia/Jakarta', location: null, builtBy: 'ON_DEMAND' }).then((r) => r.status), 'BUILT');

    // A day change whose rebuild is REVOKED (reset_at later than the build) serves DATE, not the old row, like the no-row path.
    const dayRevoked = await fixtures.user('read-day-revoked');
    await fresh(dayRevoked, { forDay: '2036-03-09', generatedAt: at(1) });
    await db.update(userDiscoveryState).set({ resetAt: new Date(FIXTURE_NOW.getTime() + 1000) }).where(eq(userDiscoveryState.userId, dayRevoked));
    assert.strictEqual(await readOwnBucket(dayRevoked, 'TODAY', context()), null);

    // SUPERSEDED: a newer row is already stored (another writer won), so this build's write changes nothing; the response still equals the lists it built.
    const superseded = await fixtures.user('read-superseded');
    await fresh(superseded, { lists: { anytime: [e3], today: [], next7: [] }, generatedAt: at(1) });
    const outcome = await rebuildUserBucket({ userId: superseded, now: at(2), timezone: 'Asia/Jakarta', location: null, builtBy: 'ON_DEMAND' });
    assert.strictEqual(outcome.status, 'BUILT');
    const stored = await readUserBucketRow(superseded, 'ANYTIME');
    assert.deepStrictEqual(stored?.ids, [e3], 'the stored (newer) row was not overwritten');
    assert.ok(outcome.status === 'BUILT' && outcome.generatedAt.getTime() === at(2).getTime());
    assert.ok(outcome.status === 'BUILT' && outcome.lists.anytime.length > 0 && outcome.lists.anytime.some((id) => id === e1 || id === e2), 'the lists it built are returned');
  });

  await t.test('AC 12: the build log carries counts and durations, never an id, a coordinate or a category; a refusal logs the builtBy only', async () => {
    const userId = await fixtures.user('read-log');
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      await rebuildUserBucket({ userId, now: FIXTURE_NOW, timezone: 'Asia/Jakarta', location: { latitude: -6.123456, longitude: 106.654321 }, builtBy: 'ON_DEMAND' });
      await rebuildUserBucket({ userId, now: FIXTURE_NOW, timezone: 'Asia/Jakarta', location: null, builtBy: 'ON_DEMAND' });
    } finally {
      console.log = originalLog;
    }
    const build = lines.find((l) => l.includes('"discovery_user_build"'));
    assert.ok(build);
    const parsed = JSON.parse(build);
    assert.strictEqual(parsed.builtBy, 'ON_DEMAND');
    assert.strictEqual(parsed.outcome, 'WRITTEN');
    for (const key of ['candidates', 'sizes', 'durationMs', 'parts']) assert.ok(key in parsed, key);
    assert.deepStrictEqual(Object.keys(parsed.parts).sort(), ['candidatesMs', 'inputsMs', 'rankingMs', 'writeMs']);
    const refused = lines.find((l) => l.includes('discovery_user_build_refused'));
    assert.deepStrictEqual(refused && JSON.parse(refused), { event: 'discovery_user_build_refused', builtBy: 'ON_DEMAND' });
    for (const line of lines) {
      assert.ok(!line.includes(userId) && !line.includes('-6.12') && !line.includes('106.65') && !mine.some((id) => line.includes(id)), line);
    }
  });
});
