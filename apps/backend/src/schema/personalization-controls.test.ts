import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, isNull, and } from 'drizzle-orm';
import { users, events, schedules, discoveryBuckets, eventNotInterested, userDiscoveryState, userSettings, userConsents, eventViews, favorites, calendarAdditions } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setOwnBucketQueryForTest, setAnonymousBucketQueryForTest, setPersonalizationFailureForTest, claimOnDemandBuild, ON_DEMAND_DAILY_CAP, writeUserBucket, updateSettingsWithPersonalization } from '../lib/discovery/index.js';
import { isRowStale } from '../lib/discovery/read-own-bucket.js';
import { readUserBucketRow } from '../lib/discovery/user-bucket-store.js';

// Story 15.10 (API batch): the personalization switch and the reset, on the real test database through the real Yoga harness. `context.now` is
// pinned (testing.md "Time in Tests"); every row a test makes is removed (testing.md "Backend Tests Must Not Leave Rows").

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });

let mockUser: { userId: string; role: string } | null = null;
let mockNow: Date | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow ?? undefined, clientIp: { address: null, source: 'none' } }) as any });

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json() as Promise<any>;
}

const MY = `query { mySettings { personalizationEnabled personalizationAvailable keepViewHistory hidePastEventsAfterDays } }`;
const SET = `mutation S($input: UpdateUserSettingsInput!) { updateUserSettings(input: $input) { personalizationEnabled keepViewHistory hidePastEventsAfterDays pushNotificationsEnabled } }`;
const RESET = `mutation { resetPersonalization }`;
const DISCOVER = `query D($input: DiscoveryInput!) { discovery(input: $input, limit: 50) { discovery { ids stale source } } }`;
const REFRESH = `mutation R { refreshDiscoveryBucket(timezone: "Asia/Jakarta") { bucket(list: ANYTIME) { ids source } } }`;
const NEXT = `mutation N { nextDiscoveryBatch(list: ANYTIME, timezone: "Asia/Jakarta") }`;

const PREFIX = 'personalization-15-10 ';
const NOW = new Date('2036-05-10T05:00:00Z');
const BUILT = new Date('2036-05-10T01:00:00Z');

test('Personalization switch and reset API (Story 15.10)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdUserIds: string[] = [];
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';

  const [eventA] = await db.insert(events).values({ eventName: `${PREFIX}a`, location: 'Test City' }).returning();
  const [eventB] = await db.insert(events).values({ eventName: `${PREFIX}b`, location: 'Test City' }).returning();
  const mine = [eventA.id, eventB.id];
  for (const id of mine) await db.insert(schedules).values({ eventId: id, eventStartDate: '2036-05-12', isMainSchedule: true });
  // Story 17.1 (AD-68): personalization is off by default, also with no settings row. Most tests here are about a user whose switch is ON, so
  // `makeUser` writes that row directly (a fixture, not the API; it goes with the user). `{ on: false }` makes a user with NO settings row.
  async function makeUser(label: string, options: { on?: boolean } = {}) {
    const [user] = await db.insert(users).values({ email: `pc-1510-${label}-${Math.random()}@example.com`, name: `PC ${label}`, role: 'user' }).returning();
    createdUserIds.push(user.id);
    if (options.on !== false) await db.insert(userSettings).values({ userId: user.id, personalizationEnabled: true });
    return user.id;
  }
  const me = await makeUser('me');
  let anonymousCreatedId: string | null = null;
  const other = await makeUser('other');

  setOwnBucketQueryForTest(async (userId, list, ctx) => {
    const row = await readUserBucketRow(userId, list);
    return row ? { ids: row.ids, generatedAt: new Date(row.meta.generatedAt), source: 'OWN', stale: await isRowStale(row, ctx) } : null;
  });
  setAnonymousBucketQueryForTest(async () => null);

  t.after(async () => {
    mockUser = null;
    mockNow = null;
    setPersonalizationFailureForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    setOwnBucketQueryForTest(null);
    setAnonymousBucketQueryForTest(null);
    enableQueryDebug(false);
    await db.delete(eventNotInterested).where(inArray(eventNotInterested.userId, createdUserIds));
    await db.delete(eventViews).where(inArray(eventViews.userId, createdUserIds));
    await db.delete(discoveryBuckets).where(inArray(discoveryBuckets.userId, createdUserIds));
    await db.delete(userDiscoveryState).where(inArray(userDiscoveryState.userId, createdUserIds));
    if (anonymousCreatedId) await db.delete(discoveryBuckets).where(eq(discoveryBuckets.id, anonymousCreatedId));
    await db.delete(events).where(inArray(events.id, mine));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  mockNow = NOW;
  mockUser = { userId: me, role: 'user' };
  const bucketOf = async (userId: string) => (await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, userId)))[0];
  const stateOf = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const marksOf = async (userId: string) => db.select().from(eventNotInterested).where(eq(eventNotInterested.userId, userId));
  const settingOf = async (userId: string) => (await db.select().from(userSettings).where(eq(userSettings.userId, userId)))[0];
  const giveBucket = async (userId: string) => {
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, userId));
    await db.insert(discoveryBuckets).values({ userId, anytimeIds: [eventA.id], todayIds: [], next7Ids: [], forDay: '2036-05-10', generatedAt: BUILT, builtBy: 'ON_DEMAND', algoVersion: 1 });
  };
  const [scheduleA] = await db.select().from(schedules).where(eq(schedules.eventId, eventA.id));
  // What a switch or a reset must leave alone besides the user's own bucket: the anonymous bucket (the one row with a NULL user id; a row that was
  // already there is only observed, never deleted), a favorite and a calendar addition (AC 3, AC 5).
  const ensureAnonymous = async () => {
    const [existing] = await db.select().from(discoveryBuckets).where(isNull(discoveryBuckets.userId));
    if (existing) return existing;
    const [row] = await db.insert(discoveryBuckets).values({ userId: null, anytimeIds: [eventB.id], todayIds: [], next7Ids: [], forDay: '2036-05-10', generatedAt: BUILT, dailyRunAt: BUILT, builtBy: 'DAILY', algoVersion: 1 }).returning();
    anonymousCreatedId = row.id;
    return row;
  };
  const seedKept = async (userId: string) => {
    await db.delete(favorites).where(eq(favorites.userId, userId));
    await db.delete(calendarAdditions).where(eq(calendarAdditions.userId, userId));
    await db.insert(favorites).values({ userId, eventId: eventA.id });
    await db.insert(calendarAdditions).values({ userId, eventId: eventA.id, scheduleId: scheduleA.id });
  };
  const assertKept = async (userId: string, anonymous: Awaited<ReturnType<typeof ensureAnonymous>>, when: string) => {
    const [anonymousNow] = await db.select().from(discoveryBuckets).where(isNull(discoveryBuckets.userId));
    assert.ok(anonymousNow, `the anonymous bucket stays ${when}`);
    assert.strictEqual(anonymousNow.id, anonymous.id);
    assert.deepStrictEqual(anonymousNow.anytimeIds, anonymous.anytimeIds, `the anonymous bucket is not rewritten ${when}`);
    assert.strictEqual(anonymousNow.updatedAt.getTime(), anonymous.updatedAt.getTime());
    assert.strictEqual((await db.select().from(favorites).where(and(eq(favorites.userId, userId), activeOnly(favorites)))).length, 1, `the favorite stays ${when}`);
    assert.strictEqual((await db.select().from(calendarAdditions).where(and(eq(calendarAdditions.userId, userId), activeOnly(calendarAdditions)))).length, 1, `the calendar addition stays ${when}`);
  };
  const clearAll = async (userId: string) => {
    await db.delete(eventNotInterested).where(eq(eventNotInterested.userId, userId));
    await db.delete(eventViews).where(eq(eventViews.userId, userId));
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, userId));
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, userId));
    await db.delete(favorites).where(eq(favorites.userId, userId));
    await db.delete(calendarAdditions).where(eq(calendarAdditions.userId, userId));
    await db.delete(userConsents).where(eq(userConsents.userId, userId));
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, userId));
  };

  await t.test('schema: the field defaults to false (Story 17.1); null leaves it; on needs the 18+ confirmation; false saves it; personalizationAvailable is not an input', async () => {
    const fresh = await makeUser('fresh', { on: false });
    mockUser = { userId: fresh, role: 'user' };
    try {
      const first = await gql(MY);
      assert.strictEqual(first.data.mySettings.personalizationEnabled, false, 'a new user reads off');
      const nulled = await gql(SET, { input: { personalizationEnabled: null, keepViewHistory: true } });
      assert.strictEqual(nulled.data.updateUserSettings.personalizationEnabled, false);
      const refused = await gql(SET, { input: { personalizationEnabled: true } });
      assert.strictEqual(refused.errors[0].extensions.code, 'CONSENT_REQUIRED');
      assert.strictEqual((await gql(MY)).data.mySettings.personalizationEnabled, false, 'a refused call changes nothing');
      const on = await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
      assert.strictEqual(on.data.updateUserSettings.personalizationEnabled, true);
      const off = await gql(SET, { input: { personalizationEnabled: false } });
      assert.strictEqual(off.data.updateUserSettings.personalizationEnabled, false);
      assert.strictEqual((await gql(MY)).data.mySettings.personalizationEnabled, false);
      const bad = await gql(SET, { input: { personalizationAvailable: true } });
      assert.ok(bad.errors, 'personalizationAvailable is read-only');
    } finally {
      mockUser = { userId: me, role: 'user' };
    }
  });

  await t.test('off: deletes the bucket in the same call, sets inputs_changed_at, serves DATE, refresh and next batch are not available; marks, record, history stay', async () => {
    await giveBucket(me);
    await db.insert(eventNotInterested).values({ userId: me, eventId: eventA.id });
    await db.insert(userDiscoveryState).values({ userId: me, discoveredIds: [eventB.id] }).onConflictDoUpdate({ target: userDiscoveryState.userId, set: { discoveredIds: [eventB.id] } });
    await db.insert(eventViews).values({ userId: me, eventId: eventB.id, lastViewedAt: BUILT });
    await seedKept(me);
    const anonymous = await ensureAnonymous();
    const result = await gql(SET, { input: { personalizationEnabled: false } });
    assert.strictEqual(result.data.updateUserSettings.personalizationEnabled, false);
    assert.strictEqual(await bucketOf(me), undefined, 'the bucket row is gone');
    await assertKept(me, anonymous, 'after off');
    const state = await stateOf(me);
    assert.strictEqual(state.inputsChangedAt?.toISOString(), NOW.toISOString());
    assert.deepStrictEqual(state.discoveredIds, [eventB.id], 'the discovered record is not touched by off');
    assert.strictEqual((await marksOf(me)).length, 1, 'marks are not touched by off');
    assert.strictEqual((await db.select().from(eventViews).where(eq(eventViews.userId, me))).length, 1, 'history stays');
    const read = await gql(DISCOVER, { input: { list: 'ANYTIME' } });
    assert.ok(!read.errors, JSON.stringify(read.errors));
    assert.strictEqual(read.data.discovery.discovery.source, 'DATE');
    assert.deepStrictEqual(read.data.discovery.discovery.ids, []);
    const refresh = await gql(REFRESH);
    assert.strictEqual(refresh.data.refreshDiscoveryBucket.bucket.source, 'DATE');
    assert.deepStrictEqual((await gql(NEXT)).data.nextDiscoveryBatch, []);
    assert.strictEqual(await bucketOf(me), undefined, 'no build happened');
  });

  await t.test('a repeated off deletes a stray bucket but does not move inputs_changed_at; a repeat of on moves nothing', async () => {
    const markBefore = (await stateOf(me)).inputsChangedAt!.getTime();
    await giveBucket(me);
    mockNow = new Date(NOW.getTime() + 60_000);
    await gql(SET, { input: { personalizationEnabled: false } });
    assert.strictEqual(await bucketOf(me), undefined, 'idempotent: a repeated off leaves no bucket');
    assert.strictEqual((await stateOf(me)).inputsChangedAt?.getTime(), markBefore, 'no change, no mark');
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    const afterOn = (await stateOf(me)).inputsChangedAt!.getTime();
    assert.strictEqual(afterOn, mockNow.getTime(), 'a change sets the mark');
    mockNow = new Date(NOW.getTime() + 120_000);
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual((await stateOf(me)).inputsChangedAt?.getTime(), afterOn, 'a repeat of on sets nothing');
    assert.strictEqual(await bucketOf(me), undefined, 'on builds nothing');
    // A change with an earlier `now` never moves inputs_changed_at back (AC 4).
    mockNow = new Date(NOW.getTime() - 3_600_000);
    await gql(SET, { input: { personalizationEnabled: false } });
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false, 'the change itself was applied');
    assert.strictEqual((await stateOf(me)).inputsChangedAt?.getTime(), afterOn, 'inputs_changed_at never goes backwards');
    mockNow = NOW;
    await clearAll(me);
  });

  await t.test('on again and after a reset: the claim skips the 30 minutes (inputs changed after the last claim) but never the daily cap', async () => {
    await clearAll(me);
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    assert.strictEqual(await claimOnDemandBuild({ userId: me, now: at(0), exemption: 'ALLOWED' }), true, 'first claim of the day');
    assert.strictEqual(await claimOnDemandBuild({ userId: me, now: at(5), exemption: 'ALLOWED' }), false, 'within 30 minutes, nothing changed');
    // One slot left. Off and on at +10 minutes: the change is after the last claim, so the claim at +20 (only 20 minutes after the last) is allowed.
    await db.update(userDiscoveryState).set({ onDemandCount: ON_DEMAND_DAILY_CAP - 1 }).where(eq(userDiscoveryState.userId, me));
    mockNow = at(10);
    await gql(SET, { input: { personalizationEnabled: false } });
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual(await claimOnDemandBuild({ userId: me, now: at(20), exemption: 'ALLOWED' }), true, 'the change skips the 30 minutes');
    assert.strictEqual((await stateOf(me)).onDemandCount, ON_DEMAND_DAILY_CAP, 'the cap is now reached');
    // On again at +25 (after the claim at +20), claim at +55: 35 minutes after the last claim AND the inputs changed, so only the cap can refuse.
    mockNow = at(25);
    await gql(SET, { input: { personalizationEnabled: false } });
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual(await claimOnDemandBuild({ userId: me, now: at(55), exemption: 'ALLOWED' }), false, 'the daily cap stands after turning on');
    // A reset at +60 leaves the budget columns alone: a claim at +100 (80 minutes after the last claim, inputs changed) is still refused by the cap.
    mockNow = at(60);
    await gql(RESET);
    assert.strictEqual((await stateOf(me)).onDemandCount, ON_DEMAND_DAILY_CAP, 'the reset leaves the budget alone');
    assert.strictEqual(await claimOnDemandBuild({ userId: me, now: at(100), exemption: 'ALLOWED' }), false, 'the daily cap stands after a reset');
    mockNow = NOW;
    await clearAll(me);
  });

  await t.test('a call without personalizationEnabled changes no bucket and no mark, and runs the same statements as before', async () => {
    await giveBucket(me);
    mockNow = NOW;
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await gql(SET, { input: { keepViewHistory: false, hidePastEventsAfterDays: 3, pushNotificationsEnabled: false } });
    // The existing path: the settings row creation and one update, no transaction, no lock (one statement each).
    assert.strictEqual(getExecutedQueryCount(), 2, 'unchanged path: getOrCreate + update');
    enableQueryDebug(false);
    assert.strictEqual(result.data.updateUserSettings.keepViewHistory, false);
    assert.ok(await bucketOf(me), 'the bucket stays');
    assert.strictEqual((await stateOf(me))?.inputsChangedAt ?? null, null, 'no mark');
    await clearAll(me);
    await db.update(userSettings).set({ keepViewHistory: true, hidePastEventsAfterDays: 0, pushNotificationsEnabled: true }).where(eq(userSettings.userId, me)).catch(() => undefined);
  });

  await t.test('a call with personalizationEnabled is one transaction; the statement count is written with the reason', async () => {
    await giveBucket(me);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await gql(SET, { input: { personalizationEnabled: false } });
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    await clearAll(me);
    // BEGIN (1), lock insert (2), lock select (3), settings read (4), settings row insert that does nothing when the row exists (5), update (6), bucket delete (7),
    // consent withdrawal (8, Story 17.1: one UPDATE, it matches nothing when no consent is active), mark (9), COMMIT (10): the debug counter counts BEGIN and COMMIT.
    assert.strictEqual(counted, 10);
  });

  await t.test('hidePastEventsAfterDays that fails validation changes nothing, with personalizationEnabled: false', async () => {
    await giveBucket(me);
    const result = await gql(SET, { input: { hidePastEventsAfterDays: -5, personalizationEnabled: false } });
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions.code, 'BAD_REQUEST');
    assert.ok(await bucketOf(me));
    assert.strictEqual((await settingOf(me)).personalizationEnabled, true);
    await clearAll(me);
  });

  await t.test('atomicity: a failure on the last statement of the settings transaction changes nothing', async () => {
    await giveBucket(me);
    const settingBefore = await settingOf(me);
    const stateBefore = await stateOf(me);
    const bucketBefore = await bucketOf(me);
    setPersonalizationFailureForTest('SETTINGS_AFTER_MARK');
    const failed = await gql(SET, { input: { personalizationEnabled: false, keepViewHistory: false } });
    setPersonalizationFailureForTest(null);
    assert.ok(failed.errors);
    // The whole settings row (updated_at, personalizationEnabled and every other field), the state row (inputs_changed_at and the rest) and the bucket.
    assert.deepStrictEqual(await settingOf(me), settingBefore, 'the settings row is unchanged as a whole');
    assert.strictEqual((await settingOf(me)).personalizationEnabled, true);
    assert.strictEqual((await settingOf(me)).keepViewHistory, true);
    assert.deepStrictEqual(await stateOf(me), stateBefore, 'the state row (inputs_changed_at included) is unchanged as a whole');
    assert.deepStrictEqual(await bucketOf(me), bucketBefore, 'the bucket remains as it was');
    await clearAll(me);
  });

  await t.test('atomicity: a failure on the unchanged path (off to off, a stray bucket) changes nothing either', async () => {
    await db.update(userSettings).set({ personalizationEnabled: false }).where(eq(userSettings.userId, me));
    await giveBucket(me);
    setPersonalizationFailureForTest('SETTINGS_AFTER_MARK');
    const failed = await gql(SET, { input: { personalizationEnabled: false, keepViewHistory: false } });
    setPersonalizationFailureForTest(null);
    assert.ok(failed.errors);
    assert.strictEqual((await settingOf(me)).keepViewHistory, true, 'the other field is not saved');
    assert.ok(await bucketOf(me), 'the stray bucket is not deleted');
    await clearAll(me);
  });

  await t.test('a settings row that does not exist throws inside the transaction: nothing is deleted or marked, the call does not return nothing', async () => {
    const bare = await makeUser('bare', { on: false });
    await db.insert(discoveryBuckets).values({ userId: bare, anytimeIds: [eventA.id], todayIds: [], next7Ids: [], forDay: '2036-05-10', generatedAt: BUILT, builtBy: 'ON_DEMAND', algoVersion: 1 });
    assert.strictEqual((await settingOf(bare)), undefined, 'the user has no settings row');
    await assert.rejects(updateSettingsWithPersonalization({ userId: bare, now: NOW, fields: { personalizationEnabled: false } }), /settings row/);
    assert.ok(await bucketOf(bare), 'the bucket is not deleted');
    assert.strictEqual((await stateOf(bare))?.inputsChangedAt ?? null, null, 'nothing is marked');
  });

  await t.test('the next first read after turning on, and after a reset, builds inline and skips the 30 minutes; the daily cap still stands', async () => {
    setOwnBucketQueryForTest(null);
    try {
      const sixMinutes = 6 * 60_000;
      // After turning on: a build 6 minutes ago would hold the next one for 30 minutes; the change skips that.
      await clearAll(me);
      assert.strictEqual(await claimOnDemandBuild({ userId: me, now: new Date(NOW.getTime() - sixMinutes), exemption: 'ALLOWED' }), true);
      mockNow = new Date(NOW.getTime() + 1000);
      await gql(SET, { input: { personalizationEnabled: false } });
      mockNow = new Date(NOW.getTime() + 2000);
      await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
      assert.strictEqual(await bucketOf(me), undefined);
      mockNow = new Date(NOW.getTime() + 3000);
      const afterOn = await gql(DISCOVER, { input: { list: 'ANYTIME' } });
      assert.ok(!afterOn.errors, JSON.stringify(afterOn.errors));
      assert.strictEqual(afterOn.data.discovery.discovery.source, 'OWN', 'the first read after on builds inline');
      assert.strictEqual((await bucketOf(me))?.builtBy, 'INLINE');
      // After a reset: the same, and with the daily cap reached the read serves DATE and builds nothing.
      await clearAll(me);
      assert.strictEqual(await claimOnDemandBuild({ userId: me, now: new Date(NOW.getTime() - sixMinutes), exemption: 'ALLOWED' }), true);
      mockNow = new Date(NOW.getTime() + 1000);
      await gql(RESET);
      mockNow = new Date(NOW.getTime() + 3000);
      const afterReset = await gql(DISCOVER, { input: { list: 'ANYTIME' } });
      assert.ok(!afterReset.errors, JSON.stringify(afterReset.errors));
      assert.strictEqual(afterReset.data.discovery.discovery.source, 'OWN', 'the first read after a reset builds inline');
      assert.strictEqual((await bucketOf(me))?.builtBy, 'INLINE');
      await clearAll(me);
      assert.strictEqual(await claimOnDemandBuild({ userId: me, now: new Date(NOW.getTime() - sixMinutes), exemption: 'ALLOWED' }), true);
      await db.update(userDiscoveryState).set({ onDemandCount: 6 }).where(eq(userDiscoveryState.userId, me));
      mockNow = new Date(NOW.getTime() + 1000);
      await gql(RESET);
      mockNow = new Date(NOW.getTime() + 3000);
      const capped = await gql(DISCOVER, { input: { list: 'ANYTIME' } });
      assert.strictEqual(capped.data.discovery.discovery.source, 'DATE', 'the cap stands after a reset');
      assert.strictEqual(await bucketOf(me), undefined, 'no build over the cap');
    } finally {
      setOwnBucketQueryForTest(async (userId, list, ctx) => {
        const row = await readUserBucketRow(userId, list);
        return row ? { ids: row.ids, generatedAt: new Date(row.meta.generatedAt), source: 'OWN', stale: await isRowStale(row, ctx) } : null;
      });
      mockNow = NOW;
      await clearAll(me);
    }
  });

  await t.test('reset: deletes own marks, bucket and record, sets reset_at and inputs_changed_at; keeps history, budget, setting, other users and the anonymous bucket', async () => {
    await giveBucket(me);
    await giveBucket(other);
    await db.insert(eventNotInterested).values([{ userId: me, eventId: eventA.id }, { userId: me, eventId: eventB.id }, { userId: other, eventId: eventA.id }]);
    await db.insert(eventViews).values({ userId: me, eventId: eventB.id, lastViewedAt: BUILT });
    await db.insert(userDiscoveryState).values({ userId: me, discoveredIds: [eventA.id], onDemandCount: 2, onDemandDay: '2036-05-10', lastOnDemandBuildAt: BUILT, lastOpenedAt: BUILT, openDays: ['2036-05-10'] })
      .onConflictDoUpdate({ target: userDiscoveryState.userId, set: { discoveredIds: [eventA.id], onDemandCount: 2, onDemandDay: '2036-05-10', lastOnDemandBuildAt: BUILT, lastOpenedAt: BUILT, openDays: ['2036-05-10'] } });
    await db.update(userSettings).set({ personalizationEnabled: false }).where(eq(userSettings.userId, me));
    await seedKept(me);
    const anonymous = await ensureAnonymous();
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const result = await gql(RESET);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.deepStrictEqual(result.data, { resetPersonalization: true }, 'works with the server switch and the user setting off');
    assert.strictEqual(await bucketOf(me), undefined);
    assert.strictEqual((await marksOf(me)).length, 0);
    assert.strictEqual((await marksOf(other)).length, 1, 'another user\'s marks stay');
    assert.ok(await bucketOf(other), 'another user\'s bucket stays');
    await assertKept(me, anonymous, 'after a reset');
    const state = await stateOf(me);
    assert.deepStrictEqual(state.discoveredIds, []);
    assert.strictEqual(state.resetAt?.toISOString(), NOW.toISOString());
    assert.strictEqual(state.inputsChangedAt?.toISOString(), NOW.toISOString());
    assert.strictEqual(state.onDemandCount, 2, 'no budget slot spent, none refunded');
    assert.strictEqual(state.lastOnDemandBuildAt?.toISOString(), BUILT.toISOString());
    assert.deepStrictEqual(state.openDays, ['2036-05-10']);
    assert.strictEqual((await db.select().from(eventViews).where(eq(eventViews.userId, me))).length, 1, 'history stays');
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false, 'the setting keeps its value');
    // Idempotent: a second call changes only the times.
    mockNow = new Date(NOW.getTime() + 1000);
    assert.strictEqual((await gql(RESET)).data.resetPersonalization, true);
    const again = await stateOf(me);
    assert.strictEqual(again.resetAt?.getTime(), mockNow.getTime());
    assert.deepStrictEqual(again.discoveredIds, []);
    // A stored later time is never moved back.
    mockNow = new Date(NOW.getTime() - 3_600_000);
    await gql(RESET);
    assert.strictEqual((await stateOf(me)).resetAt?.getTime(), NOW.getTime() + 1000, 'never backwards');
    mockNow = NOW;
    await clearAll(me);
    await clearAll(other);
  });

  await t.test('reset: a build that read before it is REVOKED, one at reset_at is written; the statement count is seven', async () => {
    // AC 9, build then reset: a bucket written through the real writer is deleted by the reset.
    const built = { anytime: [eventA.id], today: [], next7: [] };
    assert.strictEqual(await writeUserBucket({ userId: me, lists: built, forDay: '2036-05-10', generatedAt: new Date(NOW.getTime() - 1000), builtBy: 'INLINE' }), 'WRITTEN');
    assert.ok(await bucketOf(me), 'the writer made a row');
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await gql(RESET);
    // BEGIN (1), lock insert (2), lock select (3), bucket delete (4), marks delete (5), state update (6), COMMIT (7): the debug counter counts BEGIN and COMMIT.
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.strictEqual(counted, 7);
    const lists = { anytime: [eventA.id], today: [], next7: [] };
    assert.strictEqual(await writeUserBucket({ userId: me, lists, forDay: '2036-05-10', generatedAt: new Date(NOW.getTime() - 1000), builtBy: 'INLINE' }), 'REVOKED');
    assert.strictEqual(await bucketOf(me), undefined);
    assert.strictEqual(await writeUserBucket({ userId: me, lists, forDay: '2036-05-10', generatedAt: NOW, builtBy: 'INLINE' }), 'WRITTEN');
    await clearAll(me);
  });

  await t.test('atomicity: a failure on the last statement of the reset changes nothing', async () => {
    await giveBucket(me);
    await db.insert(eventNotInterested).values({ userId: me, eventId: eventA.id });
    // A discovered record and times that a reset would clear or move; a rolled-back reset must leave every one of them.
    const seeded = { discoveredIds: [eventA.id, eventB.id], onDemandCount: 2, onDemandDay: '2036-05-10', lastOnDemandBuildAt: BUILT, lastOpenedAt: BUILT, openDays: ['2036-05-10'], inputsChangedAt: BUILT, resetAt: BUILT };
    await db.insert(userDiscoveryState).values({ userId: me, ...seeded }).onConflictDoUpdate({ target: userDiscoveryState.userId, set: seeded });
    const stateBefore = await stateOf(me);
    const marksBefore = await marksOf(me);
    const bucketBefore = await bucketOf(me);
    assert.deepStrictEqual(stateBefore.discoveredIds, [eventA.id, eventB.id], 'the record is seeded');
    setPersonalizationFailureForTest('RESET_AFTER_STATE');
    const failed = await gql(RESET);
    setPersonalizationFailureForTest(null);
    assert.ok(failed.errors);
    assert.deepStrictEqual(await bucketOf(me), bucketBefore, 'the bucket remains');
    assert.deepStrictEqual(await marksOf(me), marksBefore, 'the mark remains');
    const stateAfter = await stateOf(me);
    assert.deepStrictEqual(stateAfter, stateBefore, 'the state row (record, reset_at, inputs_changed_at, budget, times) is unchanged as a whole');
    assert.deepStrictEqual(stateAfter.discoveredIds, [eventA.id, eventB.id]);
    assert.strictEqual(stateAfter.resetAt?.toISOString(), BUILT.toISOString());
    assert.strictEqual(stateAfter.inputsChangedAt?.toISOString(), BUILT.toISOString());
    await clearAll(me);
  });

  await t.test('signed out: both are UNAUTHENTICATED with zero statements', async () => {
    mockUser = null;
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const off = await gql(SET, { input: { personalizationEnabled: false } });
    const reset = await gql(RESET);
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.strictEqual(off.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual(reset.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual(counted, 0);
    mockUser = { userId: me, role: 'user' };
  });

  await t.test('the settings write is accepted with the server switch off', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const result = await gql(SET, { input: { personalizationEnabled: false } });
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.updateUserSettings.personalizationEnabled, false);
    await clearAll(me);
  });
});
