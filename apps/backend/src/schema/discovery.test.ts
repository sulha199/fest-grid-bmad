import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules, discoveryBuckets, eventNotInterested, userSettings, userDiscoveryState, eventViews, favorites, reports } from '@festgrid/database';
import { resolvers, setEventsAuthProbe, eventsAuthProbe } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setOwnBucketQueryForTest, setAnonymousBucketQueryForTest } from '../lib/discovery/index.js';
import { isRowStale } from '../lib/discovery/read-own-bucket.js';
import { readUserBucketRow } from '../lib/discovery/user-bucket-store.js';
import { requireAuth } from '../lib/auth/context.js';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';

// Story 15.4: `Query.discovery` and `UserSettings.personalizationAvailable` on the real test database, through the real Yoga harness. Every
// fixture lives on far-future, uniquely prefixed dates; `context.now` is pinned (testing.md "Time in Tests").

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });

let mockUser: { userId: string; role: string } | null = null;
let mockNow: Date | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow ?? undefined, clientIp: { address: null, source: 'none' } }) as any });

type Result = {
  data?: {
    discovery: {
      items: { id: string; eventName: string }[];
      hasMore: boolean;
      totalCount: number;
      discovery: { ids: string[]; generatedAt: string | null; stale: boolean; source: string };
    };
  };
  errors?: { message: string; extensions?: { code?: string } }[];
};

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json() as Promise<any>;
}

const DISCOVERY_QUERY = `
  query D($input: DiscoveryInput!, $limit: Int, $offset: Int, $timezone: String) {
    discovery(input: $input, limit: $limit, offset: $offset, timezone: $timezone) {
      items { id eventName }
      hasMore
      totalCount
      discovery { ids generatedAt stale source }
    }
  }`;

async function discover(input: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<Result> {
  return gql(DISCOVERY_QUERY, { input, ...extra });
}

async function ok(input: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const result = await discover(input, extra);
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data!.discovery;
}

// The selection of the event card of the list (`getEvents` of the web, plus the price fields the card reads): schedules, the virtual fields
// built from `conditions.fieldMap`, and the two fields with `EVENT_FIELD_DEPENDENCIES`.
const CARD_SELECTION = `
  id eventName slug isFavorited favoriteCount isAddedToCalendar imageUrl location types categories highlight
  fromPrice
  eventTiers { label kind audience price lowConfidence }
  schedules { id isMainSchedule eventStartDate eventEndDate datePrecision timezone isAddedToCalendar }`;
const CARD_DISCOVERY_QUERY = `
  query D($input: DiscoveryInput!, $limit: Int, $timezone: String) {
    discovery(input: $input, limit: $limit, timezone: $timezone) {
      items { ${CARD_SELECTION} }
      hasMore
      discovery { ids source }
    }
  }`;
const CARD_EVENTS_QUERY = `
  query E($f: EventFilterInput, $timezone: String) {
    events(filter: $f, limit: 1000, timezone: $timezone) { items { ${CARD_SELECTION} } }
  }`;

const PREFIX = 'discovery-15-4 ';
// now = 2036-03-10 05:00Z = 12:00 in Jakarta, so the viewer's day is 2036-03-10.
const NOW = new Date('2036-03-10T05:00:00Z');

test('Query.discovery (Story 15.4)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdUserIds: string[] = [];
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  async function seed(name: string, start: string, extra: { end?: string; precision?: 'day' | 'month' } = {}) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({
      eventId: event.id,
      eventStartDate: start,
      eventEndDate: extra.end ?? null,
      isMainSchedule: true,
      ...(extra.precision ? { datePrecision: extra.precision } : {}),
    });
    return event.id;
  }

  const e1 = await seed('e1 today', '2036-03-10');
  const e2 = await seed('e2 in two days', '2036-03-12');
  const e3 = await seed('e3 far', '2036-03-30');
  const e4 = await seed('e4 ended', '2036-03-01');
  const e5 = await seed('e5 soft deleted', '2036-03-11');
  const e6 = await seed('e6 loser of e7', '2036-03-11');
  const e7 = await seed('e7 winner', '2036-03-11');
  const e8 = await seed('e8 not interested', '2036-03-13');
  const e9 = await seed('e9 winner of e10', '2036-03-14');
  const e10 = await seed('e10 loser of e9', '2036-03-14');
  const e11 = await seed('e11 month only', '2036-03-01', { end: '2036-03-31', precision: 'month' });
  await db.update(events).set({ eventTiers: [{ label: 'Early', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 100000, lowConfidence: false }] }).where(eq(events.id, e3));
  const mine = [e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11];
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, e5));
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: e7 }).where(eq(events.id, e6));
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: e9 }).where(eq(events.id, e10));

  const [me] = await db.insert(users).values({ email: `discovery-154-${Math.random()}@example.com`, name: 'Discovery', role: 'user' }).returning();
  createdUserIds.push(me.id);
  // Story 17.1: personalization is off by default, so this user's switch is written ON directly (a fixture, not the API; the row goes with the user).
  await db.insert(userSettings).values({ userId: me.id, personalizationEnabled: true });
  // The caller marked e8 Not interested, and e10 (merged into e9), so e9 is out through its loser.
  await db.insert(eventNotInterested).values([{ userId: me.id, eventId: e8 }, { userId: me.id, eventId: e10 }]);
  const generatedAt = new Date('2036-03-10T01:00:00Z');
  await db.insert(discoveryBuckets).values({
    userId: me.id,
    // e3, ended, soft deleted, loser of e7, e7 again (a duplicate), Not interested, loser-marked winner, today, a missing id
    anytimeIds: [e3, e4, e5, e6, e7, e8, e10, e1, '00000000-0000-4000-8000-000000000001'],
    todayIds: [e1, e2, e3],
    next7Ids: [e1, e2, e3],
    forDay: '2036-03-10',
    generatedAt,
    builtBy: 'ON_DEMAND',
    algoVersion: DISCOVERY_ALGO_VERSION,
  });

  // Story 15.5: a signed-in first call with no row, or a day change on TODAY and NEXT_7_DAYS, now BUILDS the bucket, and on a shared database the
  // build takes in other events of the window. These cases of Story 15.4 are about serving the stored row (or `DATE` with none), so they read through
  // this seam: the stored row with its `stale` flag, never a build. The build, the day change and the statement counts are tested in
  // `discovery-refresh.test.ts`, `read-own-bucket.test.ts` and the "query counts" case below (which uses the real reader).
  const storedRowOnly: Parameters<typeof setOwnBucketQueryForTest>[0] = async (userId, list, ctx) => {
    const row = await readUserBucketRow(userId, list);
    return row ? { ids: row.ids, generatedAt: new Date(row.meta.generatedAt), source: 'OWN', stale: await isRowStale(row, ctx) } : null;
  };
  setOwnBucketQueryForTest(storedRowOnly);

  t.after(async () => {
    mockUser = null;
    mockNow = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    setOwnBucketQueryForTest(null);
    setAnonymousBucketQueryForTest(null);
    setEventsAuthProbe(requireAuth);
    enableQueryDebug(false);
    await db.delete(events).where(inArray(events.id, mine));
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, me.id));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  const ours = (items: { id: string }[]) => items.map((i) => i.id).filter((id) => mine.includes(id));
  // The list's default order of the visible fixtures: by (display) date, a month-only event by the last day of its month.
  const DATE_ORDER_ALL = [e1, e7, e2, e8, e9, e3, e11];

  mockNow = NOW;
  // Story 15.6: the anonymous reader now builds and stores the one global anonymous row. These Story 15.4 tests are about the date order and the
  // pipeline, so the reader is a stub that finds no row; the real reader is tested in `anonymous-discovery.test.ts`.
  const noAnonymousRow = async () => null;
  setAnonymousBucketQueryForTest(noAnonymousRow);

  await t.test('signed out: DATE, no ids, no generatedAt, stale false, totalCount of the window', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = null;
    const page = await ok({ list: 'ANYTIME' }, { limit: 50 });
    assert.deepStrictEqual(page.discovery, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
    assert.deepStrictEqual(ours(page.items), DATE_ORDER_ALL);
    assert.strictEqual(page.totalCount, DATE_ORDER_ALL.length);
    assert.strictEqual(page.hasMore, false);
  });

  await t.test('signed in with a stored row: OWN, the survivors in stored order, once each (AC 3, 4, 6)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    const page = await ok({ list: 'ANYTIME' });
    // ended, soft deleted, the loser (served as its winner, first position wins), the Not interested event and the winner of a
    // loser the caller marked are all gone; the missing id too.
    assert.deepStrictEqual(page.discovery.ids, [e3, e7, e1]);
    assert.deepStrictEqual(page.items.map((i) => i.id), [e3, e7, e1]);
    assert.strictEqual(page.discovery.source, 'OWN');
    assert.strictEqual(page.discovery.generatedAt, generatedAt.toISOString());
    assert.strictEqual(page.discovery.stale, false);
    assert.strictEqual(page.hasMore, false);
    // totalCount: every event of the window that passes the pipeline; the Not interested ones are not counted.
    assert.strictEqual(page.totalCount, [e1, e2, e3, e7, e11].length);
  });

  await t.test('the stored list of the list asked for, and its own window (TODAY, NEXT_7_DAYS)', async () => {
    mockUser = { userId: me.id, role: 'user' };
    const today = await ok({ list: 'TODAY' });
    assert.deepStrictEqual(today.discovery.ids, [e1]);
    const next7 = await ok({ list: 'NEXT_7_DAYS' });
    assert.deepStrictEqual(next7.discovery.ids, [e1, e2]);
    assert.strictEqual(next7.totalCount, [e1, e2, e7].length);
    // The viewer's zone decides the day: at 05:00Z it is already 2036-03-10 in Jakarta, still 2036-03-09 in Los Angeles.
    const la = await ok({ list: 'TODAY' }, { timezone: 'America/Los_Angeles' });
    assert.deepStrictEqual(la.discovery.ids, [], 'e1 starts on the 10th, which is tomorrow in Los Angeles');
  });

  await t.test('the windows are the list\'s own: a month-only event and every fixture match as in Query.events (AC 7)', async () => {
    mockUser = null;
    for (const list of ['TODAY', 'NEXT_7_DAYS'] as const) {
      const discovered = ours((await ok({ list }, { limit: 50 })).items);
      const listed = await gql(
        `query($f: EventFilterInput) { events(filter: $f, limit: 1000) { items { id } } }`,
        { f: { temporalFilter: list } },
      );
      assert.ok(!listed.errors, JSON.stringify(listed.errors));
      assert.deepStrictEqual(discovered, ours(listed.data.events.items), `${list}: same events, same order as the list`);
      assert.ok(!discovered.includes(e11), 'a whole-month row does not match a short window');
    }
  });

  await t.test('the event-card selection runs through the pipeline: schedules, virtual fields and price dependencies, stored and date source (signed in)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    await db.insert(favorites).values({ userId: me.id, eventId: e3 });
    try {
      const stored = await gql(CARD_DISCOVERY_QUERY, { input: { list: 'ANYTIME' } });
      assert.ok(!stored.errors, JSON.stringify(stored.errors));
      assert.strictEqual(stored.data.discovery.discovery.source, 'OWN');
      assert.deepStrictEqual(stored.data.discovery.items.map((i: { id: string }) => i.id), [e3, e7, e1]);
      const [first] = stored.data.discovery.items;
      assert.strictEqual(first.isFavorited, true);
      assert.strictEqual(first.favoriteCount, 1);
      assert.strictEqual(first.isAddedToCalendar, false);
      assert.strictEqual(first.fromPrice, 100000, 'fromPrice is derived from the tiers the select carried');
      assert.deepStrictEqual(first.eventTiers.map((tier: { label: string }) => tier.label), ['Early']);
      for (const item of stored.data.discovery.items) {
        assert.strictEqual(item.schedules.length, 1, 'the schedules batch is attached to every item');
        assert.strictEqual(item.schedules[0].isAddedToCalendar, false);
      }
      assert.strictEqual(stored.data.discovery.items[1].isFavorited, false);
      // The date source runs the same selection, and each item equals the one `Query.events` returns for it.
      const date = await gql(CARD_DISCOVERY_QUERY, { input: { list: 'ANYTIME', personalized: false }, limit: 50 });
      assert.ok(!date.errors, JSON.stringify(date.errors));
      assert.strictEqual(date.data.discovery.discovery.source, 'DATE');
      const listed = await gql(CARD_EVENTS_QUERY, {});
      assert.ok(!listed.errors, JSON.stringify(listed.errors));
      const byId = new Map<string, unknown>(listed.data.events.items.map((i: { id: string }) => [i.id, i]));
      for (const item of date.data.discovery.items.filter((i: { id: string }) => mine.includes(i.id))) {
        assert.deepStrictEqual(item, byId.get(item.id), 'same card as Query.events');
      }
    } finally {
      await db.delete(favorites).where(eq(favorites.userId, me.id));
    }
  });

  await t.test('signed in: the windows match Query.events (stored viewer zone, reported events out) and a reported event is in no Discovery source (AC 6, AC 7, FR148)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    // No Not interested marks, so the one difference the list and Discovery may show is the pipeline's own.
    const [viewer] = await db.insert(users).values({ email: `discovery-154-d-${Math.random()}@example.com`, name: 'Reporter', role: 'user', timezone: 'Asia/Jakarta' }).returning();
    createdUserIds.push(viewer.id);
    await db.insert(userSettings).values({ userId: viewer.id, personalizationEnabled: true });
    await db.insert(reports).values({ eventId: e2, reporterUserId: viewer.id, reason: 'cancelled' });
    await db.insert(discoveryBuckets).values({
      userId: viewer.id, anytimeIds: [e2, e1, e3], todayIds: [e2, e1], next7Ids: [e2, e1, e3], forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND', algoVersion: DISCOVERY_ALGO_VERSION,
    });
    try {
      mockUser = { userId: viewer.id, role: 'user' };
      // The stored zone decides the day with no `timezone` argument: Jakarta, where it is the 10th at 05:00Z.
      for (const list of ['TODAY', 'NEXT_7_DAYS'] as const) {
        const discovered = ours((await ok({ list, personalized: false }, { limit: 50 })).items);
        const listed = await gql(`query($f: EventFilterInput) { events(filter: $f, limit: 1000) { items { id } } }`, { f: { temporalFilter: list } });
        assert.ok(!listed.errors, JSON.stringify(listed.errors));
        assert.deepStrictEqual(discovered, ours(listed.data.events.items), `${list}: same events, same order as the list for a signed-in caller`);
        assert.ok(!discovered.includes(e2), `${list}: the reported event is out`);
      }
      const stored = await ok({ list: 'ANYTIME' });
      assert.strictEqual(stored.discovery.source, 'OWN');
      assert.deepStrictEqual(stored.items.map((i) => i.id), [e1, e3], 'stored source: the reported event is dropped');
      assert.deepStrictEqual(stored.discovery.ids, [e1, e3]);
      assert.ok(!ours((await ok({ list: 'ANYTIME', personalized: false }, { limit: 50 })).items).includes(e2), 'date source');
      assert.ok(!ours((await ok({ list: 'ANYTIME', excludeIds: [] }, { limit: 50 })).items).includes(e2), 'date continuation');
      assert.deepStrictEqual((await ok({ list: 'ANYTIME', ids: [e2, e1] })).items.map((i) => i.id), [e1], 'ids call');
      // Counted: a reported event is not part of the window.
      assert.ok(!stored.items.some((i) => i.id === e2));
      const total = await ok({ list: 'ANYTIME', personalized: false });
      assert.strictEqual(total.totalCount, DATE_ORDER_ALL.length - 1, 'totalCount leaves the reported event out');
    } finally {
      await db.delete(reports).where(eq(reports.reporterUserId, viewer.id));
      await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, viewer.id));
    }
  });

  await t.test('the shared list is not under the server switch: signed out, and signed in with the switch off, read it (AD-69 rule 1, FR154)', async () => {
    mockUser = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    setAnonymousBucketQueryForTest(async () => ({ ids: [e3, e2], generatedAt, source: 'ANONYMOUS' }));
    try {
      const page = await ok({ list: 'ANYTIME' });
      assert.strictEqual(page.discovery.source, 'ANONYMOUS');
      assert.deepStrictEqual(page.discovery.ids, [e3, e2]);
      assert.deepStrictEqual(page.items.map((i) => i.id), [e3, e2]);
      // `personalized: false` still wins; a signed-in caller with the switch off is not personalized, so it reads the same list.
      assert.strictEqual((await ok({ list: 'ANYTIME', personalized: false })).discovery.source, 'DATE');
      mockUser = { userId: me.id, role: 'user' };
      assert.strictEqual((await ok({ list: 'ANYTIME' })).discovery.source, 'ANONYMOUS');
      assert.strictEqual((await ok({ list: 'ANYTIME', personalized: false })).discovery.source, 'DATE');
    } finally {
      setAnonymousBucketQueryForTest(noAnonymousRow);
    }
  });

  await t.test('DATE for: switch off, personalization off, personalized false, a user with no row', async () => {
    mockUser = { userId: me.id, role: 'user' };
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual((await ok({ list: 'ANYTIME' })).discovery.source, 'DATE');
    // Not interested still applies with the switch off.
    assert.ok(!ours((await ok({ list: 'ANYTIME' })).items).includes(e8));
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.strictEqual((await ok({ list: 'ANYTIME', personalized: false })).discovery.source, 'DATE');
    // An earlier test of this file may have created the row (a signed-in `Query.events` seeds it): set it either way.
    await db.insert(userSettings).values({ userId: me.id, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    try {
      assert.strictEqual((await ok({ list: 'ANYTIME' })).discovery.source, 'DATE');
    } finally {
      await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, me.id));
    }
    // Story 17.1: a user with NO settings row reads off, so the date order is served (it was the stored list before the default changed).
    const [other] = await db.insert(users).values({ email: `discovery-154-b-${Math.random()}@example.com`, name: 'No row', role: 'user' }).returning();
    createdUserIds.push(other.id);
    mockUser = { userId: other.id, role: 'user' };
    const page = await ok({ list: 'ANYTIME' });
    assert.strictEqual(page.discovery.source, 'DATE');
    assert.deepStrictEqual(page.discovery.ids, []);
    assert.ok(ours(page.items).includes(e8), 'another user did not mark e8');
  });

  await t.test('a stored row with an empty list, or whose ids all drop out, serves the date order as DATE (owner, 2026-12-25)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    const [other] = await db.insert(users).values({ email: `discovery-154-c-${Math.random()}@example.com`, name: 'Empty bucket', role: 'user' }).returning();
    createdUserIds.push(other.id);
    await db.insert(userSettings).values({ userId: other.id, personalizationEnabled: true });
    await db.insert(discoveryBuckets).values({
      userId: other.id, anytimeIds: [], todayIds: [e4, e5], next7Ids: [], forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND', algoVersion: DISCOVERY_ALGO_VERSION,
    });
    try {
      mockUser = { userId: other.id, role: 'user' };
      const empty = await ok({ list: 'ANYTIME' });
      assert.deepStrictEqual(empty.discovery, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
      assert.deepStrictEqual(ours(empty.items), DATE_ORDER_ALL);
      // Every stored id is ended or soft deleted: nothing survives, so the date order again.
      const dead = await ok({ list: 'TODAY' });
      assert.strictEqual(dead.discovery.source, 'DATE');
      assert.deepStrictEqual(dead.discovery.ids, []);
      mockUser = null;
      assert.deepStrictEqual(dead.items.map((i) => i.id), (await ok({ list: 'TODAY' })).items.map((i) => i.id), 'the same page a signed-out caller gets');
    } finally {
      await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, other.id));
    }
  });

  await t.test('a month-only event is matched exactly as in Query.events on the first and the last day of its month (AC 7)', async () => {
    mockUser = null;
    const saved = mockNow;
    try {
      for (const day of ['2036-03-01T05:00:00Z', '2036-03-31T05:00:00Z']) {
        mockNow = new Date(day);
        for (const list of ['TODAY', 'NEXT_7_DAYS'] as const) {
          const discovered = ours((await ok({ list }, { limit: 50 })).items);
          const listed = await gql(`query($f: EventFilterInput) { events(filter: $f, limit: 1000) { items { id } } }`, { f: { temporalFilter: list } });
          assert.ok(!listed.errors, JSON.stringify(listed.errors));
          assert.deepStrictEqual(discovered, ours(listed.data.events.items), `${day} ${list}: same events as the list, the month event included or not as the list decides`);
        }
      }
    } finally {
      mockNow = saved;
    }
  });

  await t.test('a failed bucket read serves DATE, never an error', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    setOwnBucketQueryForTest(async () => { throw new Error('boom'); });
    const originalError = console.error;
    console.error = () => {};
    try {
      assert.strictEqual((await ok({ list: 'ANYTIME' })).discovery.source, 'DATE');
    } finally {
      console.error = originalError;
      setOwnBucketQueryForTest(storedRowOnly);
    }
  });

  await t.test('a call with ids: exactly those events in the order sent, after the pipeline; a short page is normal', async () => {
    mockUser = { userId: me.id, role: 'user' };
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    const page = await ok({ list: 'ANYTIME', ids: [e2, e4, e1, e6, e8, e2] });
    assert.deepStrictEqual(page.items.map((i) => i.id), [e2, e1, e7]);
    assert.deepStrictEqual(page.discovery.ids, []);
    assert.strictEqual(page.hasMore, false);
    assert.strictEqual(page.totalCount, 0);
    assert.deepStrictEqual((await ok({ list: 'ANYTIME', ids: [] })).items, []);
  });

  await t.test('date continuation: excludeIds and their winners left out, offset counts within it, no stored ids', async () => {
    mockUser = null;
    const first = await ok({ list: 'ANYTIME', excludeIds: [] });
    assert.deepStrictEqual(ours(first.items), DATE_ORDER_ALL);
    assert.strictEqual(first.totalCount, 0);
    assert.deepStrictEqual(first.discovery, { ids: [], generatedAt: null, stale: false, source: 'DATE' });
    const left = await ok({ list: 'ANYTIME', excludeIds: [e1, e6] });
    assert.deepStrictEqual(ours(left.items), DATE_ORDER_ALL.filter((id) => id !== e1 && id !== e7));
    // `offset` above 0 with no ids is a continuation too.
    const all = (await ok({ list: 'ANYTIME' }, { limit: 50 })).items.map((i) => i.id);
    const paged = await ok({ list: 'ANYTIME' }, { limit: 2, offset: 1 });
    assert.deepStrictEqual(paged.items.map((i) => i.id), all.slice(1, 3));
    assert.strictEqual(paged.hasMore, all.length > 3);
    assert.strictEqual(paged.totalCount, 0);
  });

  await t.test('paging by offset repeats nothing and skips nothing', async () => {
    mockUser = null;
    const whole = (await ok({ list: 'ANYTIME' }, { limit: 50 })).items.map((i) => i.id);
    const seen: string[] = [];
    for (let offset = 0; ; offset += 3) {
      const page = await ok({ list: 'ANYTIME' }, { limit: 3, offset });
      seen.push(...page.items.map((i) => i.id));
      if (!page.hasMore) break;
    }
    assert.deepStrictEqual(seen, whole);
  });

  await t.test('input limits are BAD_USER_INPUT and run no query (AC 2)', async () => {
    mockUser = { userId: me.id, role: 'user' };
    const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ['limit 51', { list: 'ANYTIME' }, { limit: 51 }],
      ['limit 0', { list: 'ANYTIME' }, { limit: 0 }],
      ['offset -1', { list: 'ANYTIME' }, { offset: -1 }],
      ['51 ids', { list: 'ANYTIME', ids: Array.from({ length: 51 }, (_, i) => uuid(i)) }, {}],
      ['1001 excludeIds', { list: 'ANYTIME', excludeIds: Array.from({ length: 1001 }, (_, i) => uuid(i)) }, {}],
      ['malformed id', { list: 'ANYTIME', ids: ['not-a-uuid'] }, {}],
      ['malformed excluded id', { list: 'ANYTIME', excludeIds: ['1'] }, {}],
      ['bad zone', { list: 'ANYTIME' }, { timezone: 'Mars/Base' }],
      ['latitude alone', { list: 'ANYTIME', latitude: 1 }, {}],
      ['longitude alone', { list: 'ANYTIME', longitude: 1 }, {}],
      ['latitude 91', { list: 'ANYTIME', latitude: 91, longitude: 1 }, {}],
      ['longitude -181', { list: 'ANYTIME', latitude: 1, longitude: -181 }, {}],
    ];
    for (const [label, input, extra] of cases) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      const result = await discover(input, extra);
      const queries = getExecutedQueryCount();
      enableQueryDebug(false);
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT', label);
      assert.strictEqual(queries, 0, `${label}: no database read before the limit is checked`);
    }
    const edge = await ok({ list: 'ANYTIME', ids: Array.from({ length: 50 }, (_, i) => uuid(i)), latitude: 90, longitude: -180 }, { limit: 50 });
    assert.deepStrictEqual(edge.items, []);
  });

  await t.test('query counts: one after another, within the plan (AD-64, one connection per Lambda)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    setOwnBucketQueryForTest(null); // the real reader: the counts include its staleness check
    async function count(input: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<number> {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      await ok(input, extra);
      const n = getExecutedQueryCount();
      enableQueryDebug(false);
      return n;
    }
    // Story 15.5 (re-measured: 9): settings, bucket row with its state, newest-active-event check, id filter, items, totalCount, stored timezone, then the
    // record of the read (the one open-days upsert; Story 15.9: the second settings read goes, the discovered write comes, so still 9). It was 6 before the row was checked for staleness and the read recorded.
    // Story 15.12 (+1: 10): the merged-read check `readAnonymousDailyRunAt` runs on every first read of a signed-in user with a row (null ends it).
    assert.ok((await count({ list: 'ANYTIME' })) <= 10);
    // The event-card selection adds the schedules batch and the highlight attach: at most 12 for a first OWN call (Story 15.5: the three statements above the id-only selection).
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const card = await gql(CARD_DISCOVERY_QUERY, { input: { list: 'ANYTIME' } });
    const cardCount = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.ok(!card.errors, JSON.stringify(card.errors));
    // Story 15.12 (+1: 13): the same one statement, `readAnonymousDailyRunAt` of the merged-read check.
    assert.ok(cardCount <= 13, `card selection ran ${cardCount} statements`);
    // DATE first call: page, count, timezone, then (Story 15.9) the one access read and the discovered write, no longer behind the first-call-only check: at most 6 (was 5).
    assert.ok((await count({ list: 'ANYTIME', personalized: false })) <= 6);
    // ids: filter, items, timezone, then (Story 15.9) the access read and the discovered write: at most 5 (was 4).
    assert.ok((await count({ list: 'ANYTIME', ids: [e1, e2] })) <= 5);
    // Story 15.9 review round 3: a signed-in date continuation call (measured 5): stored timezone, page, then the access read (settings) and the discovered
    // upsert, which `readDiscoveryPage` now asks for on every call kind (AC 9: the record needs the answer, so the settings read is no longer first-call-only). With the
    // server switch off the settings statement and the upsert are both skipped (measured 3): the difference is exactly those two.
    const continuationOn = await count({ list: 'ANYTIME', excludeIds: [e1] });
    assert.ok(continuationOn <= 5, `signed-in continuation ran ${continuationOn} statements`);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const continuationOff = await count({ list: 'ANYTIME', excludeIds: [e1] });
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.ok(continuationOff <= 3, `continuation with the switch off ran ${continuationOff} statements`);
    assert.strictEqual(continuationOn - continuationOff, 2, 'the settings read and the discovered upsert, nothing else');
    mockUser = null;
    // Signed out with no anonymous row (the stub): no settings read and no timezone read. The real reader's counts are pinned in `anonymous-discovery.test.ts` (Story 15.6).
    assert.ok((await count({ list: 'ANYTIME' })) <= 3);
    // AD-17: the count statement runs only when `totalCount` is requested (exactly one statement less without it).
    const withoutTotal = async () => {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      const result = await gql(`query($input: DiscoveryInput!) { discovery(input: $input) { items { id } hasMore } }`, { input: { list: 'ANYTIME' } });
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const n = getExecutedQueryCount();
      enableQueryDebug(false);
      return n;
    };
    assert.strictEqual((await count({ list: 'ANYTIME' })) - (await withoutTotal()), 1, 'one count statement more when totalCount is asked');
    setOwnBucketQueryForTest(storedRowOnly);
  });

  await t.test('no writes: the Discovery tables and settings do not change over a call', async () => {
    mockUser = { userId: me.id, role: 'user' };
    // One after another: four or more queries in flight on the one connection are unsafe (backend-database.md).
    const counts = async () => {
      const tables = [userDiscoveryState, discoveryBuckets, eventViews, userSettings, eventNotInterested];
      const result: number[] = [];
      for (const table of tables) {
        const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table);
        result.push(row.n);
      }
      return result;
    };
    // Story 15.5: a first call also upserts the user's state row (open days), once per viewer day; that adds no row here because an earlier case of
    // this file already created it, so the counts stay equal. The bucket, view, settings and Not interested tables are never written by a read.
    const before = await counts();
    await ok({ list: 'ANYTIME' });
    await ok({ list: 'TODAY', ids: [e1] });
    await ok({ list: 'ANYTIME', excludeIds: [e1] });
    assert.deepStrictEqual(await counts(), before);
  });

  await t.test('authorization: a field with no session works; only UNAUTHENTICATED is swallowed by the probe', async () => {
    mockUser = null;
    assert.ok((await discover({ list: 'ANYTIME' })).data);
    setEventsAuthProbe(() => { throw Object.assign(new Error('db down'), { extensions: { code: 'INTERNAL_SERVER_ERROR' } }); });
    try {
      const result = await discover({ list: 'ANYTIME' });
      assert.ok(result.errors, 'a genuine failure is not hidden');
    } finally {
      setEventsAuthProbe(requireAuth);
    }
    assert.strictEqual(eventsAuthProbe, requireAuth);
  });

  await t.test('the log line carries counts and durations, never an id (AD-65 rule 4)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      await ok({ list: 'ANYTIME' });
      await ok({ list: 'ANYTIME', ids: [e1] });
    } finally {
      console.log = originalLog;
    }
    const readLines = lines.filter((line) => line.includes('"discovery_read"'));
    assert.strictEqual(readLines.length, 2);
    for (const line of readLines) {
      const parsed = JSON.parse(line);
      assert.ok(typeof parsed.durationMs === 'number' && typeof parsed.items === 'number');
      for (const id of [...mine, me.id]) assert.ok(!line.includes(id), 'no id in a log line');
    }
  });

  await t.test('UserSettings.personalizationAvailable: read-only, follows the server switch, no database access of its own (AC 12)', async () => {
    mockUser = { userId: me.id, role: 'user' };
    const result = async () => (await gql(`query { mySettings { personalizationAvailable } }`));
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.strictEqual((await result()).data.mySettings.personalizationAvailable, true);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual((await result()).data.mySettings.personalizationAvailable, false);
    const withoutField = await gql(`query { mySettings { id } }`);
    assert.ok(!withoutField.errors);
    // Not an input of updateUserSettings.
    const rejected = await gql(`mutation { updateUserSettings(input: { personalizationAvailable: true }) { id } }`);
    assert.ok(rejected.errors, 'the field is not in UpdateUserSettingsInput');
    const updated = await gql(`mutation { updateUserSettings(input: { hidePastEventsAfterDays: 3 }) { personalizationAvailable } }`);
    assert.strictEqual(updated.data.updateUserSettings.personalizationAvailable, false);
  });
});

test('Query.discovery merge chains (Story 15.4, AD-64 rule 1: depth capped at 5)', async (t) => {
  const PREFIX_CHAIN = 'discovery-15-4-chain ';
  await db.delete(events).where(like(events.eventName, `${PREFIX_CHAIN}%`));
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  const chain: string[] = [];
  // c[0] merged into c[1] ... merged into c[6], the winner: c[0] is six hops below it, c[1] five.
  for (let i = 0; i < 7; i += 1) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX_CHAIN}c${i}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: '2036-03-20', isMainSchedule: true });
    chain.push(event.id);
  }
  for (let i = 0; i < 6; i += 1) {
    await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: chain[i + 1] }).where(eq(events.id, chain[i]));
  }
  const winner = chain[6];
  const [viewer] = await db.insert(users).values({ email: `discovery-154-chain-${Math.random()}@example.com`, name: 'Chain', role: 'user' }).returning();
  await db.insert(userSettings).values({ userId: viewer.id, personalizationEnabled: true });
  t.after(async () => {
    mockUser = null;
    mockNow = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    await db.delete(eventNotInterested).where(eq(eventNotInterested.userId, viewer.id));
    await db.delete(events).where(inArray(events.id, chain));
    await db.delete(users).where(eq(users.id, viewer.id));
  });
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  mockNow = NOW;
  mockUser = { userId: viewer.id, role: 'user' };
  const served = async (ids: string[]) => (await ok({ list: 'ANYTIME', ids })).items.map((i) => i.id);

  await t.test('a loser of a loser resolves to the winner, once; a chain of six hops is dropped', async () => {
    assert.deepStrictEqual(await served([chain[2]]), [winner]);
    assert.deepStrictEqual(await served([chain[1]]), [winner], 'five hops is the cap and still served');
    assert.deepStrictEqual(await served([chain[0]]), [], 'six hops is over the cap');
    assert.deepStrictEqual(await served([chain[0], chain[3], winner]), [winner], 'one winner, first position wins');
  });

  await t.test('a Not interested mark on a loser excludes the winner through the chain, to the same depth', async () => {
    await db.insert(eventNotInterested).values({ userId: viewer.id, eventId: chain[0] });
    assert.deepStrictEqual(await served([winner]), [winner], 'a mark six hops below does not reach the winner');
    await db.delete(eventNotInterested).where(eq(eventNotInterested.userId, viewer.id));
    await db.insert(eventNotInterested).values({ userId: viewer.id, eventId: chain[1] });
    assert.deepStrictEqual(await served([winner]), [], 'a mark five hops below excludes the winner');
    assert.deepStrictEqual(await served([chain[4]]), [], 'and so does an id that resolves to it');
  });
});
