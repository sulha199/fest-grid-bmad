import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { and, eq, inArray, like } from 'drizzle-orm';
import { users, events, schedules, discoveryBuckets, eventNotInterested, userDiscoveryState, userSettings } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setOwnBucketQueryForTest, setAnonymousBucketQueryForTest } from '../lib/discovery/index.js';
import { isRowStale } from '../lib/discovery/read-own-bucket.js';
import { readUserBucketRow } from '../lib/discovery/user-bucket-store.js';

// Story 15.8 (API batch): `Mutation.setNotInterested` and what a mark does to every Discovery read, on the real test database through the real Yoga
// harness. Fixtures live on far-future dates with a name prefix; `context.now` is pinned (testing.md "Time in Tests").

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

const MARK = `mutation M($eventId: ID!, $value: Boolean!) { setNotInterested(eventId: $eventId, value: $value) }`;
const DISCOVER = `query D($input: DiscoveryInput!, $limit: Int, $offset: Int) {
  discovery(input: $input, limit: $limit, offset: $offset) { items { id } hasMore totalCount discovery { ids stale source } }
}`;
const REFRESH = `mutation R { refreshDiscoveryBucket(timezone: "Asia/Jakarta") { bucket(list: ANYTIME) { ids source } } }`;
const LIST = `query L($name: JSON) { events(query: {field: "eventName", operator: "contains", value: $name}, limit: 50) { items { id } } }`;
const BY_SLUG = `query S($slug: String!) { eventBySlug(slug: $slug) { id } }`;

const PREFIX = 'not-interested-15-8 ';
const NOW = new Date('2036-03-10T05:00:00Z');

test('Not interested API (Story 15.8)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdUserIds: string[] = [];
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  async function seed(name: string, start: string) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true });
    return { id: event.id, slug: event.slug as string };
  }
  async function makeUser(label: string) {
    const [user] = await db.insert(users).values({ email: `ni-158-${label}-${Math.random()}@example.com`, name: `NI ${label}`, role: 'user' }).returning();
    createdUserIds.push(user.id);
    return user.id;
  }

  const A = await seed('a', '2036-03-12');
  const B = await seed('b', '2036-03-13');
  const C = await seed('c', '2036-03-14');
  const gone = await seed('deleted', '2036-03-15');
  const loser = await seed('loser', '2036-03-16');
  const winner = await seed('winner', '2036-03-16');
  const [a, b, c] = [A.id, B.id, C.id];
  const mine = [a, b, c, gone.id, loser.id, winner.id];
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, gone.id));
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winner.id }).where(eq(events.id, loser.id));

  const me = await makeUser('me');
  const other = await makeUser('other');
  const generatedAt = new Date('2036-03-10T01:00:00Z');
  const storedIds = [a, b, c, winner.id];
  await db.insert(discoveryBuckets).values({
    userId: me, anytimeIds: storedIds, todayIds: [], next7Ids: [], forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND', algoVersion: 1,
  });
  // Serve the stored row as it is (Story 15.4's seam): these cases are about the marks, not about a build.
  setOwnBucketQueryForTest(async (userId, list, ctx) => {
    const row = await readUserBucketRow(userId, list);
    return row ? { ids: row.ids, generatedAt: new Date(row.meta.generatedAt), source: 'OWN', stale: await isRowStale(row, ctx) } : null;
  });
  setAnonymousBucketQueryForTest(async () => null);

  t.after(async () => {
    mockUser = null;
    mockNow = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    setOwnBucketQueryForTest(null);
    setAnonymousBucketQueryForTest(null);
    enableQueryDebug(false);
    await db.delete(eventNotInterested).where(inArray(eventNotInterested.userId, createdUserIds));
    await db.delete(discoveryBuckets).where(inArray(discoveryBuckets.userId, createdUserIds));
    await db.delete(userDiscoveryState).where(inArray(userDiscoveryState.userId, createdUserIds));
    await db.delete(events).where(inArray(events.id, mine));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  mockNow = NOW;
  mockUser = { userId: me, role: 'user' };
  const marksOf = async (userId: string) => db.select().from(eventNotInterested).where(eq(eventNotInterested.userId, userId));
  const markOf = async (userId: string, eventId: string) =>
    (await db.select().from(eventNotInterested).where(and(eq(eventNotInterested.userId, userId), eq(eventNotInterested.eventId, eventId))))[0];
  const mark = (eventId: string, value = true) => gql(MARK, { eventId, value });
  const reset = async () => { await db.delete(eventNotInterested).where(inArray(eventNotInterested.userId, createdUserIds)); };
  const ours = (ids: string[]) => ids.filter((id) => mine.includes(id));
  const discover = async (input: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const result = await gql(DISCOVER, { input, ...extra });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    return result.data.discovery;
  };

  await t.test('true inserts one row at now and returns true; a repeat keeps the first created_at; true, false, true makes a new row', async () => {
    mockNow = new Date(NOW.getTime() - 3600_000);
    assert.deepStrictEqual((await mark(a)).data, { setNotInterested: true });
    const first = await markOf(me, a);
    assert.strictEqual(first.createdAt.getTime(), mockNow.getTime());
    mockNow = NOW;
    assert.strictEqual((await mark(a)).data.setNotInterested, true);
    assert.strictEqual((await marksOf(me)).length, 1);
    assert.strictEqual((await markOf(me, a)).createdAt.getTime(), first.createdAt.getTime(), 'a repeat does not renew created_at');
    assert.strictEqual((await mark(a, false)).data.setNotInterested, true);
    assert.strictEqual((await marksOf(me)).length, 0);
    assert.strictEqual((await mark(a, false)).data.setNotInterested, true, 'Undo with no row is still true');
    assert.strictEqual((await mark(a)).data.setNotInterested, true);
    assert.strictEqual((await markOf(me, a)).createdAt.getTime(), NOW.getTime(), 'a new choice has a new time');
    await reset();
  });

  await t.test('an unknown or soft-deleted event: true is false and nothing is written; Undo of a deleted event is true', async () => {
    assert.strictEqual((await mark('00000000-0000-4000-8000-0000000000aa')).data.setNotInterested, false);
    assert.strictEqual((await mark(gone.id)).data.setNotInterested, false);
    assert.strictEqual((await marksOf(me)).length, 0);
    assert.strictEqual((await mark(gone.id, false)).data.setNotInterested, true);
  });

  await t.test('rejections: signed out, malformed id, switch off (true only), the user setting does not matter', async () => {
    mockUser = null;
    assert.strictEqual((await mark(a)).errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    mockUser = { userId: me, role: 'user' };
    enableQueryDebug(true);
    resetExecutedQueryCount();
    assert.strictEqual((await mark('not-a-uuid')).errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual((await mark(a)).errors?.[0]?.extensions?.code, 'FORBIDDEN');
    assert.strictEqual(getExecutedQueryCount(), 0, 'no statement before the checks pass');
    enableQueryDebug(false);
    assert.strictEqual((await marksOf(me)).length, 0, 'nothing written');
    await db.insert(eventNotInterested).values({ userId: me, eventId: b });
    assert.strictEqual((await mark(b, false)).data.setNotInterested, true, 'Undo is not blocked by the switch');
    assert.strictEqual((await marksOf(me)).length, 0);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId: me, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    assert.strictEqual((await mark(a)).data.setNotInterested, true, 'works with the user setting off');
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, me));
    await reset();
  });

  await t.test('the id is lower-cased and stored as given (a merge loser is not moved to its winner)', async () => {
    assert.strictEqual((await mark(loser.id.toUpperCase())).data.setNotInterested, false, 'the loser is soft-deleted');
    assert.strictEqual((await mark(a.toUpperCase())).data.setNotInterested, true);
    assert.strictEqual((await markOf(me, a)).eventId, a);
    await reset();
  });

  await t.test('Undo is one statement; a mark runs in one transaction (lock, insert) and leaves buckets, inputs_changed_at and reset_at as they were', async () => {
    const bucketsBefore = await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, me));
    enableQueryDebug(true);
    resetExecutedQueryCount();
    assert.strictEqual((await mark(b)).data.setNotInterested, true);
    const markStatements = getExecutedQueryCount();
    enableQueryDebug(false);
    // Story 17.3: BEGIN, insert-state-row-if-missing, SELECT ... FOR UPDATE, the one insert, COMMIT (recorded in the Completion Notes).
    assert.strictEqual(markStatements, 5, `a mark: five statements, got ${markStatements}`);
    for (const value of [true, false]) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      assert.strictEqual((await mark(b, value)).data.setNotInterested, true);
      assert.strictEqual(getExecutedQueryCount(), value ? 5 : 1, `value ${value}`);
      enableQueryDebug(false);
    }
    const [state] = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    assert.ok(state, 'the lock created the state row');
    assert.strictEqual(state.resetAt, null);
    assert.strictEqual(state.inputsChangedAt, null);
    assert.deepStrictEqual(await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, me)), bucketsBefore);
    await reset();
  });

  await t.test('Story 17.3: a mark whose request started before the reset is refused (false, no row); a later or equal now writes; Undo and unknown events are unchanged', async () => {
    const user = await makeUser('race');
    const T1 = new Date('2036-03-10T04:00:00Z');
    const T2 = new Date('2036-03-10T05:00:00Z');
    const T3 = new Date('2036-03-10T06:00:00Z');
    await db.insert(userDiscoveryState).values({ userId: user, resetAt: T2 });
    mockUser = { userId: user, role: 'user' };
    try {
      mockNow = T1;
      assert.strictEqual((await mark(a)).data.setNotInterested, false, 'older than the reset');
      assert.strictEqual((await marksOf(user)).length, 0);
      mockNow = T2;
      assert.strictEqual((await mark(a)).data.setNotInterested, true, 'equal to the reset is written');
      assert.strictEqual((await markOf(user, a))?.createdAt.toISOString(), T2.toISOString());
      await db.delete(eventNotInterested).where(eq(eventNotInterested.userId, user));
      mockNow = T3;
      assert.strictEqual((await mark(a)).data.setNotInterested, true);
      assert.strictEqual((await markOf(user, a))?.createdAt.toISOString(), T3.toISOString());
      mockNow = new Date('2036-03-10T07:00:00Z');
      assert.strictEqual((await mark(a)).data.setNotInterested, true);
      assert.strictEqual((await markOf(user, a))?.createdAt.toISOString(), T3.toISOString(), 'a repeat keeps created_at');
      mockNow = T1;
      assert.strictEqual((await mark(a, false)).data.setNotInterested, true, 'Undo after a reset is still true');
      assert.strictEqual((await marksOf(user)).length, 0);
      mockNow = T3;
      assert.strictEqual((await mark('00000000-0000-4000-8000-0000000000aa')).data.setNotInterested, false);
      assert.strictEqual((await mark(gone.id)).data.setNotInterested, false);
      assert.strictEqual((await marksOf(user)).length, 0);
    } finally {
      mockUser = { userId: me, role: 'user' };
      mockNow = NOW;
    }
  });

  await t.test('Story 17.3: a user with no state row is locked (the row is created) and the mark is written', async () => {
    const user = await makeUser('nostate');
    mockUser = { userId: user, role: 'user' };
    try {
      assert.strictEqual((await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, user))).length, 0);
      assert.strictEqual((await mark(c)).data.setNotInterested, true);
      assert.strictEqual((await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, user))).length, 1);
      assert.strictEqual((await marksOf(user)).length, 1);
    } finally {
      mockUser = { userId: me, role: 'user' };
    }
  });

  // Note: the API's `db` is one connection, so these calls run one after the other; the cross-connection race is covered by the writer's
  // statement shape (the answer is "the event is live", not a count of stored marks), not by this case.
  await t.test('two simultaneous true calls leave one row and no error', async () => {
    const results = await Promise.all([mark(c), mark(c)]);
    for (const r of results) { assert.ok(!r.errors, JSON.stringify(r.errors)); assert.strictEqual(r.data.setNotInterested, true); }
    assert.strictEqual((await marksOf(me)).length, 1);
    await reset();
  });

  await t.test('a marked event leaves every Discovery read, the control arm included; Undo brings it back in place', async () => {
    const ownBefore = await discover({ list: 'ANYTIME' });
    assert.strictEqual(ownBefore.discovery.source, 'OWN');
    assert.ok(ownBefore.discovery.ids.includes(b), 'precondition: the stored list holds the event before the mark');
    assert.ok(ownBefore.totalCount >= 1, 'precondition: the stored list counts the event');
    assert.strictEqual((await mark(b)).data.setNotInterested, true);
    const stored = await discover({ list: 'ANYTIME' });
    assert.strictEqual(stored.discovery.source, 'OWN');
    assert.strictEqual(stored.totalCount, ownBefore.totalCount - 1, 'AC 5: totalCount of the stored (OWN) list does not count the marked event');
    assert.deepStrictEqual(stored.discovery.ids, [a, c, winner.id]);
    assert.deepStrictEqual(stored.items.map((i: { id: string }) => i.id), [a, c, winner.id]);
    assert.ok(!ours(stored.items.map((i: { id: string }) => i.id)).includes(b));

    const control = await discover({ list: 'ANYTIME', personalized: false });
    assert.strictEqual(control.discovery.source, 'DATE');
    assert.ok(!control.items.some((i: { id: string }) => i.id === b), 'control arm');
    const dated = await discover({ list: 'ANYTIME', personalized: false }, { limit: 1, offset: 0 });
    assert.ok(!dated.items.some((i: { id: string }) => i.id === b));
    const continuation = await discover({ list: 'ANYTIME', excludeIds: [a] });
    assert.ok(!continuation.items.some((i: { id: string }) => i.id === b), 'the date continuation');
    const withIds = await discover({ list: 'ANYTIME', ids: [a, b, c] });
    assert.ok(!withIds.items.some((i: { id: string }) => i.id === b), 'a call with ids');
    const countAll = (await discover({ list: 'ANYTIME', personalized: false })).totalCount;
    await mark(b, false);
    assert.strictEqual((await discover({ list: 'ANYTIME', personalized: false })).totalCount, countAll + 1, 'totalCount counts it again after Undo');
    await mark(b);

    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const switchOff = await discover({ list: 'ANYTIME' });
    assert.strictEqual(switchOff.discovery.source, 'DATE');
    assert.ok(!switchOff.items.some((i: { id: string }) => i.id === b), 'switch off');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId: me, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    const settingOff = await discover({ list: 'ANYTIME' });
    assert.strictEqual(settingOff.discovery.source, 'DATE');
    assert.ok(!settingOff.items.some((i: { id: string }) => i.id === b), 'personalization off');
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, me));

    await mark(b, false);
    const back = await discover({ list: 'ANYTIME' });
    assert.deepStrictEqual(back.discovery.ids, [a, b, c, winner.id], 'Undo: back in its stored place');
    assert.strictEqual(back.discovery.source, 'OWN');
    assert.strictEqual(back.totalCount, ownBefore.totalCount, 'after Undo the stored list counts it again');
    await reset();
  });

  await t.test('a mark on a merge loser excludes its winner, and a mark on the winner excludes it', async () => {
    // The loser is soft-deleted so the API refuses a new mark on it; a stored mark on it (made while it was live) still counts.
    await db.insert(eventNotInterested).values({ userId: me, eventId: loser.id });
    const viaLoser = await discover({ list: 'ANYTIME' });
    assert.ok(!viaLoser.discovery.ids.includes(winner.id), 'loser marked, winner out');
    await reset();
    assert.strictEqual((await mark(winner.id)).data.setNotInterested, true);
    const viaWinner = await discover({ list: 'ANYTIME' });
    assert.ok(!viaWinner.discovery.ids.includes(winner.id), 'winner marked');
    await reset();
  });

  await t.test('refreshDiscoveryBucket after a mark: the marked id is not in the refreshed list', async () => {
    setOwnBucketQueryForTest(null);
    await mark(a);
    const refreshed = await gql(REFRESH);
    assert.ok(!refreshed.errors, JSON.stringify(refreshed.errors));
    assert.ok(!refreshed.data.refreshDiscoveryBucket.bucket.ids.includes(a));
    await reset();
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, me));
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
  });

  await t.test('a second user and a signed-out caller are unaffected by a mark; the event stays reachable elsewhere (AC 6)', async () => {
    await mark(c);
    mockUser = { userId: other, role: 'user' };
    const theirs = await discover({ list: 'ANYTIME', personalized: false });
    assert.ok(theirs.items.some((i: { id: string }) => i.id === c), 'a second user still sees it');
    assert.strictEqual((await marksOf(other)).length, 0);
    mockUser = null;
    const anon = await discover({ list: 'ANYTIME', personalized: false });
    assert.ok(anon.items.some((i: { id: string }) => i.id === c), 'signed out still sees it');
    mockUser = { userId: me, role: 'user' };
    const list = await gql(LIST, { name: `${PREFIX}c` });
    assert.ok(list.data.events.items.some((i: { id: string }) => i.id === c), 'Query.events still returns it');
    const bySlug = await gql(BY_SLUG, { slug: C.slug });
    assert.strictEqual(bySlug.data.eventBySlug?.id, c, 'the by-slug read still returns it');
    await reset();
  });

  await t.test('the marks of one user are never written for another (user id from the context only)', async () => {
    await mark(a);
    assert.strictEqual((await marksOf(other)).length, 0);
    mockUser = { userId: other, role: 'user' };
    await mark(a, false);
    assert.strictEqual((await marksOf(me)).length, 1, 'another user\'s Undo does not delete my mark');
    mockUser = { userId: me, role: 'user' };
    await reset();
  });
});
