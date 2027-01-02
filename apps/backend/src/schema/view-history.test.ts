import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules, eventViews, discoveryBuckets, eventNotInterested, userSettings, userDiscoveryState, favorites, reports } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { markDiscoveryInputsChanged } from '../lib/discovery/user-discovery-state.js';
import { parseViewHistoryCursor, readViewHistoryPage } from '../lib/discovery/read-view-history.js';
import { clearViewHistory } from '../lib/discovery/event-view-writers.js';
import { loadUserBuildInputs } from '../lib/discovery/build-user-bucket.js';
import { isRowStale } from '../lib/discovery/read-own-bucket.js';
import { readUserBucketRow, writeUserBucket } from '../lib/discovery/user-bucket-store.js';

// Story 15.3 (API batch): `recordEventView`, `Query.events(history: true)`, `keepViewHistory`, `clearViewHistory` on the real test database,
// through the real Yoga harness. Fixtures live on far-future dates with a unique name prefix; `context.now` is pinned (testing.md "Time in Tests").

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

const RECORD = `mutation R($eventId: ID!, $level: Int!) { recordEventView(eventId: $eventId, level: $level) }`;
const CLEAR = `mutation C { clearViewHistory }`;
const HISTORY = `query H($limit: Int, $cursor: String) {
  events(history: true, limit: $limit, historyCursor: $cursor) { items { id eventName lastViewedAt } hasMore totalCount }
}`;
const LIST = `query L($limit: Int) { events(limit: $limit) { items { id lastViewedAt } } }`;

const PREFIX = 'history-15-3 ';
const NOW = new Date('2036-03-10T05:00:00Z');
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const at = (msBefore: number) => new Date(NOW.getTime() - msBefore);

test('View history API (Story 15.3)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdUserIds: string[] = [];
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  async function seed(name: string, start = '2036-03-20') {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true });
    return event.id;
  }
  async function makeUser(label: string) {
    const [user] = await db.insert(users).values({ email: `history-153-${label}-${Math.random()}@example.com`, name: `History ${label}`, role: 'user' }).returning();
    createdUserIds.push(user.id);
    return user.id;
  }

  const a = await seed('a');
  const b = await seed('b');
  const c = await seed('c');
  const ended = await seed('ended', '2036-03-01');
  const deleted = await seed('deleted');
  const reported = await seed('reported');
  const notInterested = await seed('not interested');
  const old = await seed('old');
  const merged = [await seed('winner'), await seed('loser one'), await seed('loser two')];
  const [winner, loserOne, loserTwo] = merged;
  const chain = [] as string[];
  for (let i = 0; i < 7; i++) chain.push(await seed(`chain ${i}`));
  const tieA = await seed('tie a');
  const tieB = await seed('tie b');
  const mine = [a, b, c, ended, deleted, reported, notInterested, old, ...merged, ...chain, tieA, tieB];
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, deleted));
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winner }).where(inArray(events.id, [loserOne, loserTwo]));
  // chain[0] -> chain[1] -> ... -> chain[6]: six hops from the first to the winner, over the cap of five.
  for (let i = 0; i < 6; i++) await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: chain[i + 1] }).where(eq(events.id, chain[i]));

  const me = await makeUser('me');
  const other = await makeUser('other');

  t.after(async () => {
    mockUser = null;
    mockNow = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    enableQueryDebug(false);
    await db.delete(eventViews).where(inArray(eventViews.userId, createdUserIds));
    await db.delete(reports).where(inArray(reports.reporterUserId, createdUserIds));
    await db.delete(eventNotInterested).where(inArray(eventNotInterested.userId, createdUserIds));
    await db.delete(favorites).where(inArray(favorites.userId, createdUserIds));
    await db.delete(userDiscoveryState).where(inArray(userDiscoveryState.userId, createdUserIds));
    await db.delete(events).where(inArray(events.id, mine));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  mockNow = NOW;
  mockUser = { userId: me, role: 'user' };
  const viewsOf = async (userId: string) => db.select().from(eventViews).where(eq(eventViews.userId, userId));
  const rowOf = async (userId: string, eventId: string) =>
    (await db.select().from(eventViews).where(and(eq(eventViews.userId, userId), eq(eventViews.eventId, eventId))))[0];
  const record = (eventId: string, level: number) => gql(RECORD, { eventId, level });
  const clean = async () => {
    await db.delete(eventViews).where(inArray(eventViews.userId, createdUserIds));
  };
  const seedView = (userId: string, eventId: string, lastViewedAt: Date, readLevel = 0) =>
    db.insert(eventViews).values({ userId, eventId, lastViewedAt, readLevel });
  const history = async (variables: Record<string, unknown> = {}) => gql(HISTORY, { limit: 50, ...variables });
  const ids = (result: any) => result.data.events.items.map((i: { id: string }) => i.id).filter((id: string) => mine.includes(id));

  await t.test('level 0 inserts one row; a repeat moves last_viewed_at and keeps the read level', async () => {
    mockNow = at(2 * HOUR);
    assert.deepStrictEqual((await record(a, 0)).data, { recordEventView: true });
    assert.strictEqual((await viewsOf(me)).length, 1);
    assert.strictEqual((await record(a, 2)).data.recordEventView, true);
    mockNow = at(HOUR);
    assert.strictEqual((await record(a, 0)).data.recordEventView, true);
    const rows = await viewsOf(me);
    assert.strictEqual(rows.length, 1, 'one row per (user, event)');
    assert.strictEqual(rows[0].lastViewedAt.getTime(), at(HOUR).getTime());
    assert.strictEqual(rows[0].readLevel, 2, 'the level reached is kept');
    mockNow = NOW;
    await clean();
  });

  await t.test('levels 1 and 2 raise, never lower, never touch last_viewed_at; a missing row writes nothing', async () => {
    assert.strictEqual((await record(b, 1)).data.recordEventView, false, 'no row: nothing written');
    assert.strictEqual((await viewsOf(me)).length, 0);
    await seedView(me, b, at(DAY), 0);
    assert.strictEqual((await record(b, 1)).data.recordEventView, true);
    assert.strictEqual((await rowOf(me, b)).readLevel, 1);
    await record(b, 2);
    assert.strictEqual((await rowOf(me, b)).readLevel, 2);
    await record(b, 1);
    const row = await rowOf(me, b);
    assert.strictEqual(row.readLevel, 2, 'never lowered');
    assert.strictEqual(row.lastViewedAt.getTime(), at(DAY).getTime(), 'last_viewed_at untouched by levels 1 and 2');
    await clean();
  });

  await t.test('an unknown id and a soft-deleted event write nothing and return false, no error', async () => {
    const unknown = await record('00000000-0000-4000-8000-0000000000aa', 0);
    assert.ok(!unknown.errors);
    assert.strictEqual(unknown.data.recordEventView, false);
    const gone = await record(deleted, 0);
    assert.ok(!gone.errors);
    assert.strictEqual(gone.data.recordEventView, false);
    assert.strictEqual((await viewsOf(me)).length, 0);
  });

  await t.test('keep switch off: nothing written for any level, an earlier row is not touched', async () => {
    await db.insert(userSettings).values({ userId: me, keepViewHistory: false });
    await seedView(me, c, at(DAY), 0);
    for (const level of [0, 1, 2]) {
      assert.strictEqual((await record(c, level)).data.recordEventView, false);
      assert.strictEqual((await record(a, level)).data.recordEventView, false);
    }
    const rows = await viewsOf(me);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].readLevel, 0);
    assert.strictEqual(rows[0].lastViewedAt.getTime(), at(DAY).getTime());
    await db.delete(userSettings).where(eq(userSettings.userId, me));
    await clean();
  });

  await t.test('a user with no user_settings row records, and no row is created; the server switch off does not stop it', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual((await record(a, 0)).data.recordEventView, true);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    const settings = await db.select().from(userSettings).where(eq(userSettings.userId, me));
    assert.strictEqual(settings.length, 0);
    await clean();
  });

  await t.test('signed out is UNAUTHENTICATED; a bad level or a malformed id is BAD_USER_INPUT before any query', async () => {
    mockUser = null;
    assert.strictEqual((await record(a, 0)).errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual((await gql(CLEAR)).errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual((await gql(HISTORY)).errors[0].extensions.code, 'UNAUTHENTICATED');
    mockUser = { userId: me, role: 'user' };
    enableQueryDebug(true);
    for (const variables of [{ eventId: a, level: 3 }, { eventId: a, level: -1 }, { eventId: 'not-a-uuid', level: 0 }]) {
      resetExecutedQueryCount();
      const result = await gql(RECORD, variables);
      assert.strictEqual(result.errors[0].extensions.code, 'BAD_USER_INPUT');
      assert.strictEqual(getExecutedQueryCount(), 0, 'no query before validation');
    }
    enableQueryDebug(false);
    assert.strictEqual((await viewsOf(me)).length, 0);
  });

  await t.test('recordEventView costs 2 statements (settings read + one write)', async () => {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await record(a, 0);
    assert.strictEqual(getExecutedQueryCount(), 2);
    resetExecutedQueryCount();
    await record(a, 2);
    assert.strictEqual(getExecutedQueryCount(), 2);
    enableQueryDebug(false);
    await clean();
  });

  await t.test('history: latest first, id tail on equal times, 90-day edge, ended in, deleted/reported out, others out, Not interested stays', async () => {
    const t1 = at(HOUR);
    await seedView(me, a, at(3 * HOUR));
    await seedView(me, b, at(2 * HOUR));
    await seedView(me, tieA, t1);
    await seedView(me, tieB, t1);
    await seedView(me, ended, at(DAY));
    await seedView(me, deleted, at(HOUR));
    await seedView(me, reported, at(HOUR));
    await seedView(me, notInterested, at(4 * HOUR));
    await seedView(me, old, new Date(NOW.getTime() - 90 * DAY - HOUR));
    await seedView(me, c, new Date(NOW.getTime() - 90 * DAY + HOUR));
    await seedView(other, winner, at(HOUR));
    await db.insert(reports).values({ eventId: reported, reporterUserId: me, reason: 'cancelled' });
    await db.insert(eventNotInterested).values({ userId: me, eventId: notInterested });
    const result = await history();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const [first, second] = [tieA, tieB].sort();
    assert.deepStrictEqual(ids(result), [first, second, b, a, notInterested, ended, c]);
    assert.strictEqual(result.data.events.totalCount, 0);
    assert.strictEqual(result.data.events.hasMore, false);
    for (const item of result.data.events.items) {
      assert.match(item.lastViewedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
    assert.strictEqual(result.data.events.items[0].lastViewedAt, t1.toISOString());
    await clean();
    await db.delete(reports).where(eq(reports.reporterUserId, me));
    await db.delete(eventNotInterested).where(eq(eventNotInterested.userId, me));
  });

  await t.test('a merged pair appears once at the later view; a deleted winner and a chain over the cap leave out', async () => {
    await seedView(me, loserOne, at(5 * HOUR));
    await seedView(me, loserTwo, at(2 * HOUR));
    await seedView(me, chain[0], at(HOUR));
    await seedView(me, chain[1], at(3 * HOUR));
    const result = await history();
    // The winner once, at the later of its losers' views; chain[1] is five hops from chain[6], the cap, so it resolves; chain[0] is six.
    assert.deepStrictEqual(ids(result), [winner, chain[6]]);
    const items = result.data.events.items.filter((i: { id: string }) => mine.includes(i.id));
    assert.strictEqual(items[0].lastViewedAt, at(2 * HOUR).toISOString(), 'the later of the two losers\' views');
    assert.strictEqual(items[1].lastViewedAt, at(3 * HOUR).toISOString());
    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, winner));
    assert.deepStrictEqual(ids(await history()), [chain[6]], 'a deleted winner leaves the pair out');
    await db.update(events).set({ deletedAt: null }).where(eq(events.id, winner));
    await clean();
  });

  await t.test('paging by the cursor: no row repeated or skipped, hasMore true then false', async () => {
    const t1 = at(HOUR);
    await seedView(me, tieA, t1);
    await seedView(me, tieB, t1);
    await seedView(me, a, at(2 * HOUR));
    await seedView(me, b, at(3 * HOUR));
    await seedView(me, c, at(4 * HOUR));
    const seen: string[] = [];
    let cursor: string | undefined;
    const flags: boolean[] = [];
    for (let guard = 0; guard < 5; guard++) {
      const result = await history({ limit: 2, cursor });
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const page = result.data.events;
      seen.push(...page.items.map((i: { id: string }) => i.id));
      flags.push(page.hasMore);
      if (!page.hasMore) break;
      const last = page.items[page.items.length - 1];
      cursor = `${last.lastViewedAt}|${last.id}`;
    }
    const [first, second] = [tieA, tieB].sort();
    assert.deepStrictEqual(seen, [first, second, a, b, c]);
    assert.deepStrictEqual(flags, [true, true, false]);
    await clean();
  });

  await t.test('forbidden argument combinations, limit 51 and a malformed cursor are BAD_USER_INPUT before any query', async () => {
    enableQueryDebug(true);
    const bad = async (query: string, variables: Record<string, unknown> = {}) => {
      resetExecutedQueryCount();
      const result = await gql(query, variables);
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT', JSON.stringify(result));
      assert.strictEqual(getExecutedQueryCount(), 0, 'no database read');
    };
    const sel = '{ items { id } }';
    await bad(`query { events(history: true, limit: 51) ${sel} }`);
    await bad(`query { events(history: true, limit: 0) ${sel} }`);
    await bad(`query { events(history: true, filter: {}) ${sel} }`);
    await bad(`query { events(history: true, offset: 5) ${sel} }`);
    await bad(`query { events(history: true, perDayLimit: 3) ${sel} }`);
    await bad(`query { events(history: true, includeSoftDeleted: true) ${sel} }`);
    await bad(`query { events(history: true, includeMyArchived: true) ${sel} }`);
    await bad(`query { events(history: true, expression: { op: "eq", field: "types", value: "x" }) ${sel} }`);
    await bad(`query { events(history: true, query: { operator: "AND", field: "eventName", value: "x" }) ${sel} }`);
    await bad(`query { events(historyCursor: "2036-03-10T05:00:00.000Z|00000000-0000-4000-8000-0000000000aa") ${sel} }`);
    await bad(`query { events(history: true, historyCursor: "nope") ${sel} }`);
    await bad(`query { events(history: true, historyCursor: "2036-03-10T05:00:00Z|00000000-0000-4000-8000-0000000000aa") ${sel} }`);
    await bad(`query { events(history: true, historyCursor: "2036-03-10T05:00:00.000Z|not-a-uuid") ${sel} }`);
    await bad(`query { events(history: true, historyCursor: "0000-01-01T00:00:00.000Z|00000000-0000-4000-8000-0000000000aa") ${sel} }`);
    enableQueryDebug(false);
  });

  await t.test('levels 1 and 2 return false and write nothing when the level is not higher or the row is past the 90 days', async () => {
    await seedView(me, b, at(DAY), 2);
    await seedView(me, old, new Date(NOW.getTime() - 90 * DAY - HOUR), 0);
    const before = await rowOf(me, b);
    mockNow = new Date(NOW.getTime() + HOUR);
    assert.strictEqual((await record(b, 1)).data.recordEventView, false, 'a lower level changes nothing');
    assert.strictEqual((await record(b, 2)).data.recordEventView, false, 'the same level changes nothing');
    assert.strictEqual((await rowOf(me, b)).updatedAt.getTime(), before.updatedAt.getTime(), 'updated_at is not moved by a no-op');
    assert.strictEqual((await record(old, 2)).data.recordEventView, false, 'an expired row is not raised');
    assert.strictEqual((await rowOf(me, old)).readLevel, 0);
    mockNow = NOW;
    await clean();
  });

  await t.test('the History page leaves out an event soft-deleted between the page statement and the row statement', async () => {
    await seedView(me, a, at(HOUR));
    await seedView(me, b, at(2 * HOUR));
    await seedView(me, c, at(3 * HOUR));
    let pending: Promise<unknown> | null = null;
    const page = await readViewHistoryPage({
      userId: me,
      now: NOW,
      limit: 2,
      cursor: null,
      items: {
        // `select` runs after the page statement and before the row statement: queue the soft delete on the one connection in between.
        select: () => {
          pending = db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, a)).then(() => undefined);
          return {};
        },
        hydrate: async () => undefined,
      },
    });
    await pending;
    await db.update(events).set({ deletedAt: null }).where(eq(events.id, a));
    assert.deepStrictEqual(page.items.map((item) => item.id).filter((id) => mine.includes(id)), [b], 'the deleted event is not returned');
    assert.strictEqual(page.hasMore, true, 'the page had more entries than the limit');
    await clean();
  });

  await t.test('round 2: a level 0 repeat on a row older than 90 days restarts at level 0; an earlier now never moves last_viewed_at back', async () => {
    await seedView(me, b, new Date(NOW.getTime() - 95 * DAY), 2);
    assert.strictEqual((await record(b, 0)).data.recordEventView, true);
    const revived = await rowOf(me, b);
    assert.strictEqual(revived.readLevel, 0, 'an expired row restarts as a first opening');
    assert.strictEqual(revived.lastViewedAt.getTime(), NOW.getTime());
    await record(b, 2);
    mockNow = at(3 * HOUR);
    assert.strictEqual((await record(b, 0)).data.recordEventView, true);
    const kept = await rowOf(me, b);
    assert.strictEqual(kept.lastViewedAt.getTime(), NOW.getTime(), 'GREATEST: an earlier now does not move it back');
    assert.strictEqual(kept.readLevel, 2, 'a row inside the 90 days keeps its level');
    mockNow = NOW;
    await clean();
  });

  await t.test('round 2: levels 1 and 2 on a soft-deleted event with an existing row return false and raise nothing', async () => {
    await seedView(me, deleted, at(DAY), 0);
    assert.strictEqual((await record(deleted, 1)).data.recordEventView, false);
    assert.strictEqual((await record(deleted, 2)).data.recordEventView, false);
    assert.strictEqual((await rowOf(me, deleted)).readLevel, 0);
    await clean();
  });

  await t.test('round 2: a page whose entries are all dropped between the statements returns no items and hasMore false', async () => {
    await seedView(me, a, at(HOUR));
    await seedView(me, b, at(2 * HOUR));
    let pending: Promise<unknown> | null = null;
    const page = await readViewHistoryPage({
      userId: me,
      now: NOW,
      limit: 1,
      cursor: null,
      items: {
        select: () => {
          pending = db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, a)).then(() => undefined);
          return {};
        },
        hydrate: async () => undefined,
      },
    });
    await pending;
    await db.update(events).set({ deletedAt: null }).where(eq(events.id, a));
    assert.deepStrictEqual(page.items, []);
    assert.strictEqual(page.hasMore, false, 'no last item to build a cursor from, so no hasMore');
    await clean();
  });

  await t.test('round 2: paging with limit 1 over tied rows leaves the tied row for the next page', async () => {
    const t1 = at(HOUR);
    await seedView(me, tieA, t1);
    await seedView(me, tieB, t1);
    await seedView(me, a, at(2 * HOUR));
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 6; guard++) {
      const page = (await history({ limit: 1, cursor })).data.events;
      seen.push(...page.items.map((i: { id: string }) => i.id));
      if (!page.hasMore) break;
      cursor = `${page.items[0].lastViewedAt}|${page.items[0].id}`;
    }
    assert.deepStrictEqual(seen, [...[tieA, tieB].sort(), a]);
    await clean();
  });

  await t.test('round 2: rows with microseconds order and page by the millisecond value the cursor carries', async () => {
    const [low, high] = [tieA, tieB].sort();
    await seedView(me, low, at(HOUR));
    await seedView(me, high, at(HOUR));
    // Same millisecond, the lower id has the earlier microseconds: without date_trunc('milliseconds') the order would flip.
    await db.execute(sql`UPDATE event_views SET last_viewed_at = '2036-03-10 04:00:00.123100+00' WHERE user_id = ${me}::uuid AND event_id = ${low}::uuid`);
    await db.execute(sql`UPDATE event_views SET last_viewed_at = '2036-03-10 04:00:00.123900+00' WHERE user_id = ${me}::uuid AND event_id = ${high}::uuid`);
    const first = (await history({ limit: 1 })).data.events;
    assert.deepStrictEqual(first.items.map((i: { id: string }) => i.id), [low]);
    assert.strictEqual(first.items[0].lastViewedAt, '2036-03-10T04:00:00.123Z');
    const second = (await history({ limit: 1, cursor: `${first.items[0].lastViewedAt}|${first.items[0].id}` })).data.events;
    assert.deepStrictEqual(second.items.map((i: { id: string }) => i.id), [high]);
    await clean();
  });

  await t.test('round 2: a view at exactly now minus 90 days is read and raised (>=)', async () => {
    await seedView(me, a, new Date(NOW.getTime() - 90 * DAY), 0);
    assert.deepStrictEqual(ids(await history()), [a]);
    assert.strictEqual((await record(a, 1)).data.recordEventView, true);
    assert.strictEqual((await rowOf(me, a)).readLevel, 1);
    await clean();
  });

  await t.test('round 2: signed out, history with invalid arguments is BAD_USER_INPUT (arguments are checked before the session)', async () => {
    mockUser = null;
    const result = await gql(`query { events(history: true, limit: 51) { items { id } } }`);
    assert.strictEqual(result.errors[0].extensions.code, 'BAD_USER_INPUT');
    mockUser = { userId: me, role: 'user' };
  });

  await t.test('round 2: an event recorded while live and merged later stays under the opened id and shows as its winner', async () => {
    await db.update(events).set({ deletedAt: null, mergedIntoEventId: null }).where(eq(events.id, loserOne));
    assert.strictEqual((await record(loserOne, 0)).data.recordEventView, true);
    await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winner }).where(eq(events.id, loserOne));
    assert.ok(await rowOf(me, loserOne), 'the row stays under the id that was opened');
    assert.strictEqual((await rowOf(me, winner)), undefined, 'merge moves no rows');
    assert.deepStrictEqual(ids(await history()), [winner]);
    await clean();
  });

  await t.test('cursor parser accepts only <ISO ms UTC>|<uuid>', () => {
    assert.deepStrictEqual(parseViewHistoryCursor('2036-03-10T05:00:00.000Z|00000000-0000-4000-8000-0000000000AA'), {
      lastViewedAt: '2036-03-10T05:00:00.000Z',
      eventId: '00000000-0000-4000-8000-0000000000aa',
    });
    assert.strictEqual(parseViewHistoryCursor('2036-02-31T05:00:00.000Z|00000000-0000-4000-8000-0000000000aa'), null);
    assert.strictEqual(parseViewHistoryCursor(''), null);
    assert.strictEqual(parseViewHistoryCursor('0000-01-01T00:00:00.000Z|00000000-0000-4000-8000-0000000000aa'), null);
    assert.strictEqual(parseViewHistoryCursor('1969-12-31T23:59:59.999Z|00000000-0000-4000-8000-0000000000aa'), null);
    assert.notStrictEqual(parseViewHistoryCursor('1970-01-01T00:00:00.000Z|00000000-0000-4000-8000-0000000000aa'), null);
  });

  await t.test('history costs at most 4 statements in series, writes nothing, and a normal list item has lastViewedAt null', async () => {
    await seedView(me, a, at(HOUR));
    const before = await db.select().from(eventViews).where(eq(eventViews.userId, me));
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await gql(`query { events(history: true, limit: 10) { items { id eventName schedules { id } highlight } hasMore totalCount } }`);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.ok(getExecutedQueryCount() <= 4, `at most 4 statements, got ${getExecutedQueryCount()}`);
    enableQueryDebug(false);
    assert.deepStrictEqual(await db.select().from(eventViews).where(eq(eventViews.userId, me)), before, 'a read writes nothing');
    const list = await gql(LIST, { limit: 5 });
    assert.ok(!list.errors, JSON.stringify(list.errors));
    for (const item of list.data.events.items) assert.strictEqual(item.lastViewedAt, null);
    await clean();
  });

  await t.test('keepViewHistory: default true with no row, round trip, an input without it leaves it, no inputs_changed_at', async () => {
    const SETTINGS = `query { mySettings { keepViewHistory } }`;
    const UPDATE = `mutation U($input: UpdateUserSettingsInput!) { updateUserSettings(input: $input) { keepViewHistory pushNotificationsEnabled } }`;
    const fresh = await gql(SETTINGS);
    assert.ok(!fresh.errors, JSON.stringify(fresh.errors));
    assert.strictEqual(fresh.data.mySettings.keepViewHistory, true);
    const off = await gql(UPDATE, { input: { keepViewHistory: false } });
    assert.strictEqual(off.data.updateUserSettings.keepViewHistory, false);
    assert.strictEqual((await gql(SETTINGS)).data.mySettings.keepViewHistory, false);
    const untouched = await gql(UPDATE, { input: { pushNotificationsEnabled: true } });
    assert.strictEqual(untouched.data.updateUserSettings.keepViewHistory, false, 'an input without the field leaves it');
    const on = await gql(UPDATE, { input: { keepViewHistory: true } });
    assert.strictEqual(on.data.updateUserSettings.keepViewHistory, true);
    const state = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    assert.strictEqual(state.length, 0, 'the switch alone sets no inputs_changed_at (and creates no state row)');
    await db.delete(userSettings).where(eq(userSettings.userId, me));
  });

  await t.test('clearViewHistory deletes only the caller, sets inputs_changed_at (row created), works with the switch off, is idempotent', async () => {
    await seedView(me, a, at(HOUR));
    await seedView(me, b, at(2 * HOUR));
    await seedView(other, a, at(HOUR));
    await db.insert(favorites).values({ userId: me, eventId: a });
    await db.insert(eventNotInterested).values({ userId: me, eventId: c });
    await db.insert(userSettings).values({ userId: me, keepViewHistory: false });
    assert.deepStrictEqual((await gql(CLEAR)).data, { clearViewHistory: true });
    assert.strictEqual((await viewsOf(me)).length, 0);
    assert.strictEqual((await viewsOf(other)).length, 1, 'another user is untouched');
    assert.strictEqual((await db.select().from(favorites).where(eq(favorites.userId, me))).length, 1);
    assert.strictEqual((await db.select().from(eventNotInterested).where(eq(eventNotInterested.userId, me))).length, 1);
    const [state] = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    assert.strictEqual(state.inputsChangedAt?.getTime(), NOW.getTime());
    mockNow = new Date(NOW.getTime() + HOUR);
    assert.deepStrictEqual((await gql(CLEAR)).data, { clearViewHistory: true }, 'idempotent on an empty history');
    const [again] = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    assert.strictEqual(again.inputsChangedAt?.getTime(), NOW.getTime() + HOUR, 'an empty history still sets the mark');
    mockNow = NOW;
    await db.delete(userSettings).where(eq(userSettings.userId, me));
    await clean();
  });

  await t.test('clearViewHistory is atomic: when the mark fails after the delete, the history rows survive', async () => {
    await seedView(me, a, at(HOUR));
    await seedView(me, b, at(2 * HOUR));
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    // An invalid `now` makes `markDiscoveryInputsChanged` throw (`toISOString`) after the DELETE ran inside the transaction.
    await assert.rejects(clearViewHistory({ userId: me, now: new Date(Number.NaN) }), RangeError);
    assert.strictEqual((await viewsOf(me)).length, 2, 'the delete is rolled back with the failed mark');
    assert.strictEqual((await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me))).length, 0);
    await clean();
  });

  await t.test('cross-story (15.3 + 15.5): what recordEventView writes is what the build reads; clear history empties both and turns the bucket stale; one 90-day cutoff', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    // Story 17.1: personalization is off with no settings row, and the bucket writer rechecks it, so this user's switch is written ON (a fixture).
    await db.insert(userSettings).values({ userId: me, personalizationEnabled: true });
    // Levels 0, 1 and 2 through the mutation: `a` stays at 0, `b` reaches 1, `c` reaches 2.
    assert.strictEqual((await record(a, 0)).data.recordEventView, true);
    assert.strictEqual((await record(b, 0)).data.recordEventView, true);
    assert.strictEqual((await record(b, 1)).data.recordEventView, true);
    assert.strictEqual((await record(c, 0)).data.recordEventView, true);
    assert.strictEqual((await record(c, 2)).data.recordEventView, true);
    // One row at 89 days (inside) and one at 91 days (outside): the History read and the build inputs must agree on the cutoff.
    await seedView(me, tieA, new Date(NOW.getTime() - 89 * DAY));
    await seedView(me, tieB, new Date(NOW.getTime() - 91 * DAY));
    const inputs = await loadUserBuildInputs({ userId: me, now: NOW });
    const fromBuild = [...inputs.openedIds].filter((id) => mine.includes(id)).sort();
    assert.deepStrictEqual(fromBuild, [a, b, c, tieA].sort(), 'opened ids: every level within 90 days');
    const kindOf = (kind: string) => inputs.signals.filter((s) => s.kind === kind).map((s) => s.eventId).filter((id) => mine.includes(id));
    assert.deepStrictEqual(kindOf('READ_5S'), [b]);
    assert.deepStrictEqual(kindOf('READ_10S'), [c]);
    assert.deepStrictEqual(ids(await history()).sort(), fromBuild, 'the History page and the build inputs read the same rows (one shared cutoff)');
    assert.ok(!ids(await history()).includes(tieB), 'a row at 91 days is in neither');

    // A stored bucket, then clear history: both reads see nothing and the bucket is stale (inputs_changed_at is later than generated_at).
    await writeUserBucket({ userId: me, lists: { anytime: [a], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: at(HOUR), builtBy: 'ON_DEMAND' });
    const row = await readUserBucketRow(me, 'ANYTIME');
    assert.ok(row, 'the bucket was stored');
    assert.strictEqual(await isRowStale(row, { now: NOW, timezone: 'Asia/Jakarta' }), false, 'control: fresh before the clear');
    assert.deepStrictEqual((await gql(CLEAR)).data, { clearViewHistory: true });
    const after = await loadUserBuildInputs({ userId: me, now: NOW });
    assert.deepStrictEqual([...after.openedIds].filter((id) => mine.includes(id)), []);
    assert.deepStrictEqual(after.signals.filter((s) => mine.includes(s.eventId) && (s.kind === 'READ_5S' || s.kind === 'READ_10S')), []);
    assert.deepStrictEqual(ids(await history()), []);
    const stored = await readUserBucketRow(me, 'ANYTIME');
    assert.ok(stored);
    assert.strictEqual(await isRowStale(stored, { now: NOW, timezone: 'Asia/Jakarta' }), true, 'clear history marks the stored bucket stale');
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, me));
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    await db.delete(userSettings).where(eq(userSettings.userId, me));
    await clean();
  });

  await t.test('markDiscoveryInputsChanged joins the caller\'s transaction: a rollback undoes the mark; a later stored value is kept', async () => {
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    const [{ id: viewId }] = await seedView(me, a, at(HOUR)).returning();
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.delete(eventViews).where(eq(eventViews.id, viewId));
        await markDiscoveryInputsChanged(tx, me, NOW);
        throw new Error('boom');
      }),
      /boom/,
    );
    assert.strictEqual((await viewsOf(me)).length, 1, 'the delete is rolled back');
    assert.strictEqual((await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me))).length, 0, 'the mark is rolled back');
    await markDiscoveryInputsChanged(db, me, new Date(NOW.getTime() + DAY));
    await markDiscoveryInputsChanged(db, me, NOW);
    const [state] = await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    assert.strictEqual(state.inputsChangedAt?.getTime(), NOW.getTime() + DAY, 'a later stored value is kept');
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
    await clean();
  });

  await t.test('logs: a call and a read log no event id or user id', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      await record(a, 0);
      await history();
      await gql(CLEAR);
    } finally {
      console.log = original;
    }
    const text = lines.join('\n');
    for (const id of [a, me, ...mine]) assert.ok(!text.includes(id), 'no id in any log line');
    await clean();
    await db.delete(userDiscoveryState).where(eq(userDiscoveryState.userId, me));
  });
});
