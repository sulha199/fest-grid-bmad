import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, sql } from 'drizzle-orm';
import { events, userDiscoveryState, userSettings } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../lib/test-support/discovery-fixtures.js';
import { setOwnBucketQueryForTest } from '../lib/discovery/index.js';
import { readUserBucketRow, writeUserBucket } from '../lib/discovery/user-bucket-store.js';

// Story 15.5 AC 4, 10 and 15: `Mutation.refreshDiscoveryBucket` and `DiscoveryRefresh.bucket`, and the build and the record inside
// `Query.discovery`, through the real Yoga harness on the real test database. `context.now` is pinned (testing.md "Time in Tests").
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: FIXTURE_NOW, clientIp: { address: null, source: 'none' } }) as any });
async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return response.json() as Promise<any>;
}

const REFRESH = `mutation R($tz: String, $lat: Float, $lng: Float) {
  refreshDiscoveryBucket(timezone: $tz, latitude: $lat, longitude: $lng) { bucket(list: ANYTIME) { ids generatedAt stale source } }
}`;
const HOUR = 3_600_000;

test('Mutation.refreshDiscoveryBucket (Story 15.5)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  const e1 = await fixtures.event('m1', '2036-03-12');
  const e2 = await fixtures.event('m2', '2036-03-14');
  t.after(async () => {
    mockUser = null;
    setOwnBucketQueryForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    enableQueryDebug(false);
    await fixtures.cleanup();
    await deleteUserSettingsCreatedSince(settingsBefore);
  });
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const ours = (ids: string[]) => ids.filter((id) => id === e1 || id === e2);
  const staleRow = (userId: string) => writeUserBucket({ userId, lists: { anytime: [e2], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - 7 * HOUR), builtBy: 'ON_DEMAND' });

  await t.test('a signed-out caller is UNAUTHENTICATED; bad input is BAD_USER_INPUT before any statement', async () => {
    mockUser = null;
    assert.strictEqual((await gql(REFRESH)).errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    mockUser = { userId: await fixtures.user('mut-a'), role: 'user' };
    for (const variables of [{ tz: 'Mars/Base' }, { lat: 1 }, { lng: 1 }, { lat: 91, lng: 1 }, { lat: 1, lng: -181 }]) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      const result = await gql(REFRESH, variables);
      const queries = getExecutedQueryCount();
      enableQueryDebug(false);
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT', JSON.stringify(variables));
      assert.strictEqual(queries, 0, 'no statement before the inputs are checked');
    }
  });

  await t.test('a missing row is built once (ON_DEMAND); a fresh row is not rebuilt; a stale row is rebuilt once and two quick refreshes build once', async () => {
    const userId = await fixtures.user('mut-b');
    mockUser = { userId, role: 'user' };
    const built = await gql(REFRESH, { tz: 'Asia/Jakarta', lat: -6.2, lng: 106.8 });
    assert.ok(!built.errors, JSON.stringify(built.errors));
    assert.strictEqual(built.data.refreshDiscoveryBucket.bucket.source, 'OWN');
    assert.strictEqual(built.data.refreshDiscoveryBucket.bucket.stale, false);
    assert.deepStrictEqual(ours(built.data.refreshDiscoveryBucket.bucket.ids).sort(), [e1, e2].sort());
    const row = await readUserBucketRow(userId, 'ANYTIME');
    assert.strictEqual(row?.meta.builtBy, 'ON_DEMAND');
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    const again = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual((await state(userId)).onDemandCount, 1, 'a row that is not stale is not rebuilt');
    assert.strictEqual(again.data.refreshDiscoveryBucket.bucket.stale, false);

    const other = await fixtures.user('mut-c');
    mockUser = { userId: other, role: 'user' };
    await staleRow(other);
    const first = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual(first.data.refreshDiscoveryBucket.bucket.stale, false, 'rebuilt');
    assert.deepStrictEqual(ours(first.data.refreshDiscoveryBucket.bucket.ids).sort(), [e1, e2].sort());
    assert.strictEqual((await state(other)).onDemandCount, 1);
    await db.update(userDiscoveryState).set({ inputsChangedAt: null }).where(eq(userDiscoveryState.userId, other));
    // Make the row stale again at once; the 30 minutes now refuse the second build and the old row is answered, still stale.
    await db.execute(sql`UPDATE discovery_buckets SET generated_at = ${new Date(FIXTURE_NOW.getTime() - 7 * HOUR).toISOString()}::timestamptz WHERE user_id = ${other}::uuid`);
    const second = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual((await state(other)).onDemandCount, 1, 'refused, so the count did not move');
    assert.strictEqual(second.data.refreshDiscoveryBucket.bucket.stale, true, 'after a refused build the old row is still stale');
    assert.strictEqual(second.data.refreshDiscoveryBucket.bucket.source, 'OWN');
  });

  await t.test('a row stale only because its day differs is rebuilt within 30 minutes of the last claim (the day change is exempt), the cap still holds', async () => {
    const userId = await fixtures.user('mut-day');
    mockUser = { userId, role: 'user' };
    // Fresh by age, stale only by day; the last claim was 5 minutes ago and the inputs did not change.
    await writeUserBucket({ userId, lists: { anytime: [e2], today: [], next7: [] }, forDay: '2036-03-09', generatedAt: new Date(FIXTURE_NOW.getTime() - HOUR), builtBy: 'ON_DEMAND' });
    await db.update(userDiscoveryState).set({ lastOnDemandBuildAt: new Date(FIXTURE_NOW.getTime() - 5 * 60_000), onDemandDay: '2036-03-10', onDemandCount: 1 }).where(eq(userDiscoveryState.userId, userId));
    const result = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.refreshDiscoveryBucket.bucket.stale, false, 'rebuilt');
    assert.strictEqual((await state(userId)).onDemandCount, 2);
    assert.strictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.meta.forDay, '2036-03-10');
    // The same situation at the cap is refused: the exemption never skips the cap.
    const capped = await fixtures.user('mut-day-cap');
    mockUser = { userId: capped, role: 'user' };
    await writeUserBucket({ userId: capped, lists: { anytime: [e2], today: [], next7: [] }, forDay: '2036-03-09', generatedAt: new Date(FIXTURE_NOW.getTime() - HOUR), builtBy: 'ON_DEMAND' });
    await db.update(userDiscoveryState).set({ lastOnDemandBuildAt: new Date(FIXTURE_NOW.getTime() - 5 * 60_000), onDemandDay: '2036-03-10', onDemandCount: 6 }).where(eq(userDiscoveryState.userId, capped));
    const refused = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual(refused.data.refreshDiscoveryBucket.bucket.stale, true);
    assert.strictEqual((await state(capped)).onDemandCount, 6);
  });

  await t.test('a fresh row whose visible events were all discovered is rebuilt: new events first, within the 30 minutes and 6 a day', async () => {
    // Far enough out that neither is starting soon, so a discovered one moves down.
    const shown = await fixtures.event('used-shown', '2036-03-25');
    const unseen = await fixtures.event('used-new', '2036-03-26');
    const gone = await fixtures.event('used-deleted', '2036-03-27');
    const ended = await fixtures.event('used-ended', '2036-03-01');
    const merged = await fixtures.event('used-merged', '2036-03-28');
    await db.update(events).set({ deletedAt: new Date('2036-03-09T00:00:00Z') }).where(eq(events.id, gone));
    await db.update(events).set({ mergedIntoEventId: shown }).where(eq(events.id, merged));
    const seed = async (label: string, anytime: string[], discoveredIds: string[]) => {
      const userId = await fixtures.user(label);
      mockUser = { userId, role: 'user' };
      await writeUserBucket({ userId, lists: { anytime, today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - HOUR), builtBy: 'ON_DEMAND' });
      await db.update(userDiscoveryState).set({ discoveredIds }).where(eq(userDiscoveryState.userId, userId));
      return userId;
    };
    const stored = async (userId: string) => (await readUserBucketRow(userId, 'ANYTIME'))?.ids ?? [];

    // Ended and deleted ids in the stored list, and a recorded event that was merged into `shown` since, do not block it.
    const userId = await seed('mut-used', [shown, gone, ended], [merged]);
    const result = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    const rebuilt = await stored(userId);
    assert.ok(rebuilt.includes(unseen), 'the free room takes events not yet discovered');
    assert.ok(rebuilt.indexOf(unseen) < rebuilt.indexOf(shown), 'the discovered one is at the bottom');
    assert.strictEqual(rebuilt[rebuilt.length - 1], shown);
    assert.strictEqual(result.data.refreshDiscoveryBucket.bucket.stale, false);

    // Used up again at once: refused inside the 30 minutes, the old row stays.
    await db.update(userDiscoveryState).set({ discoveredIds: rebuilt }).where(eq(userDiscoveryState.userId, userId));
    await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    assert.deepStrictEqual(await stored(userId), rebuilt);

    // One visible event not yet discovered: no rebuild and no claim.
    const other = await seed('mut-not-used', [shown, unseen], [shown]);
    await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.strictEqual((await state(other)).onDemandCount, 0);
    assert.deepStrictEqual(await stored(other), [shown, unseen]);
  });

  await t.test('the server switch off, or personalization off: source DATE, no ids, not stale, no build and no bucket row', async () => {
    const userId = await fixtures.user('mut-d');
    mockUser = { userId, role: 'user' };
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const off = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.deepStrictEqual(off.data.refreshDiscoveryBucket.bucket, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    const userOff = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.deepStrictEqual(userOff.data.refreshDiscoveryBucket.bucket, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
    assert.strictEqual(await readUserBucketRow(userId, 'ANYTIME'), null);
    assert.strictEqual(await state(userId), undefined, 'no claim either');
  });

  await t.test('a rebuild that is REVOKED (reset_at later than the build) answers DATE, not the old stored row (AC 6)', async () => {
    const userId = await fixtures.user('mut-revoked');
    mockUser = { userId, role: 'user' };
    await staleRow(userId);
    await db.update(userDiscoveryState).set({ resetAt: new Date(FIXTURE_NOW.getTime() + 1000) }).where(eq(userDiscoveryState.userId, userId));
    const result = await gql(REFRESH, { tz: 'Asia/Jakarta' });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.deepStrictEqual(result.data.refreshDiscoveryBucket.bucket, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
  });

  await t.test('three aliased `bucket` fields never run two statements at once (the serial queue)', async () => {
    const userId = await fixtures.user('mut-e');
    mockUser = { userId, role: 'user' };
    await writeUserBucket({ userId, lists: { anytime: [e1], today: [e1], next7: [e2] }, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - HOUR), builtBy: 'ON_DEMAND' });
    let inFlight = 0;
    let maxInFlight = 0;
    let calls = 0;
    setOwnBucketQueryForTest(async (_user, list) => {
      calls++;
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight--;
      return { ids: [list === 'NEXT_7_DAYS' ? e2 : e1], generatedAt: new Date(FIXTURE_NOW.getTime() - HOUR), source: 'OWN', stale: false };
    });
    const result = await gql(`mutation { refreshDiscoveryBucket(timezone: "Asia/Jakarta") {
      a: bucket(list: ANYTIME) { ids } b: bucket(list: TODAY) { ids } c: bucket(list: NEXT_7_DAYS) { ids } } }`);
    setOwnBucketQueryForTest(null);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(calls, 3);
    assert.strictEqual(maxInFlight, 1);
    assert.deepStrictEqual(result.data.refreshDiscoveryBucket, { a: { ids: [e1] }, b: { ids: [] }, c: { ids: [e2] } }); // b: e1 is outside today's window, so the pipeline drops it
  });
});

test('Query.discovery builds, records and flags (Story 15.5, AC 1, 2, 10, 11)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  const e1 = await fixtures.event('q1', '2036-03-12');
  t.after(async () => {
    mockUser = null;
    setOwnBucketQueryForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await fixtures.cleanup();
    await deleteUserSettingsCreatedSince(settingsBefore);
  });
  const QUERY = `query D($input: DiscoveryInput!, $tz: String) { discovery(input: $input, limit: 10, timezone: $tz) { items { id } discovery { ids generatedAt stale source } } }`;
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];

  await t.test('a first call with no row builds and serves OWN, not stale; the viewer day is recorded once', async () => {
    const userId = await fixtures.user('q-a');
    mockUser = { userId, role: 'user' };
    const result = await gql(QUERY, { input: { list: 'ANYTIME' }, tz: 'Asia/Jakarta' });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const info = result.data.discovery.discovery;
    assert.strictEqual(info.source, 'OWN');
    assert.strictEqual(info.stale, false);
    assert.strictEqual(info.generatedAt, FIXTURE_NOW.toISOString());
    assert.ok(info.ids.includes(e1));
    assert.deepStrictEqual((await state(userId)).openDays, ['2036-03-10']);
    // An ids call and a continuation never build and never record the viewer day (Story 15.9: they record the discovered cards, nothing else).
    const other = await fixtures.user('q-b');
    mockUser = { userId: other, role: 'user' };
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [e1] }, tz: 'Asia/Jakarta' });
    assert.strictEqual(await readUserBucketRow(other, 'ANYTIME'), null);
    const idsState = await state(other);
    assert.deepStrictEqual(idsState.discoveredIds, [e1], 'the returned card is recorded as discovered');
    assert.deepStrictEqual([idsState.openDays, idsState.lastOpenedAt, idsState.onDemandCount], [[], null, 0], 'no viewer day, no claim');
    // A continuation (offset > 0, or `excludeIds`) never builds and never records the viewer day either.
    for (const [label, extra] of [['offset', { offset: 10 }], ['excludeIds', { excludeIds: [e1] }]] as const) {
      const user = await fixtures.user(`q-cont-${label}`);
      mockUser = { userId: user, role: 'user' };
      const query = `query D($input: DiscoveryInput!, $tz: String) { discovery(input: $input, limit: 10, timezone: $tz${label === 'offset' ? ', offset: 10' : ''}) { items { id } } }`;
      const result = await gql(query, { input: { list: 'ANYTIME', ...(label === 'excludeIds' ? extra : {}) }, tz: 'Asia/Jakarta' });
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(await readUserBucketRow(user, 'ANYTIME'), null, `${label}: no build`);
      const held = await state(user);
      assert.deepStrictEqual([held?.openDays ?? [], held?.lastOpenedAt ?? null, held?.onDemandCount ?? 0], [[], null, 0], `${label}: no viewer day, no claim`);
    }
  });

  await t.test('a stale row whose ids all drop out falls back to DATE and still says stale: true', async () => {
    const userId = await fixtures.user('q-c');
    mockUser = { userId, role: 'user' };
    await writeUserBucket({ userId, lists: { anytime: ['00000000-0000-4000-8000-0000000000ff'], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - 7 * HOUR), builtBy: 'ON_DEMAND' });
    const result = await gql(QUERY, { input: { list: 'ANYTIME' }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual({ ids: result.data.discovery.discovery.ids, source: result.data.discovery.discovery.source, stale: result.data.discovery.discovery.stale }, { ids: [], source: 'DATE', stale: true });
  });

  await t.test('a failing reader serves DATE with the error name only; a failing record never fails the list', async () => {
    const userId = await fixtures.user('q-d');
    mockUser = { userId, role: 'user' };
    setOwnBucketQueryForTest(async () => { throw new RangeError(`secret ${userId}`); });
    const lines: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      const result = await gql(QUERY, { input: { list: 'ANYTIME' }, tz: 'Asia/Jakarta' });
      assert.strictEqual(result.data.discovery.discovery.source, 'DATE');
    } finally {
      console.error = originalError;
      setOwnBucketQueryForTest(null);
    }
    assert.ok(lines.some((l) => l.includes('RangeError')));
    assert.ok(!lines.some((l) => l.includes(userId)));
  });
});
