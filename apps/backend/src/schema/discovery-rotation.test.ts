import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules, userSettings } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, setSqlCaptureSink } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setLocationCandidatesLoaderForTest, setSharedReadCacheTtlForTest, writeAnonymousBucket } from '../lib/discovery/index.js';
import { orderAnonymousByLocation } from '../lib/discovery/order-anonymous-by-location.js';
import { buildUserLists } from '../lib/discovery/build-user-bucket.js';
import { loadDiscoveryCandidates, loadDiscoveryCandidatesByList } from '../lib/discovery/load-candidates.js';
import { readUserBucketLists, writeUserBucket } from '../lib/discovery/user-bucket-store.js';

// FR154: what one page load gets from the shared list (all events, a new selection per device), and the churn limit of a user's full list.
// The shared row is global state: the file deletes it, with every event and user it created (row-count ratchet).
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const NOW = new Date('2036-03-10T05:00:00Z'); // 12:00 on Monday 2036-03-10 in Jakarta
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: NOW, clientIp: { address: null, source: 'none' } }) as any });

const QUERY = `
  query D($input: DiscoveryInput!, $limit: Int) {
    discovery(input: $input, limit: $limit) {
      items { id }
      totalCount
      discovery { ids source }
    }
  }`;
type Page = { items: { id: string }[]; totalCount: number; discovery: { ids: string[]; source: string } };
async function call(input: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: QUERY, variables: { input, ...extra } }) });
  return (await response.json()) as { data?: { discovery: Page }; errors?: Array<{ extensions?: { code?: string } }> };
}
async function ok(input: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<Page> {
  const result = await call(input, extra);
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data!.discovery;
}

const PREFIX = 'discovery-rotation ';
const JAKARTA = { latitude: -6.2, longitude: 106.8 };
const SURABAYA = { latitude: -7.25, longitude: 112.75 };
const keyOf = (id: string) => id.slice(0, 8);
const dropShared = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);

test('Query.discovery, the shared list per visit (FR154)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  const createdUsers: string[] = [];
  const created: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await dropShared();

  async function seedMany(name: string, count: number, startDate: (i: number) => string, at: { latitude: number; longitude: number } | null = null) {
    const rows = await db.insert(events).values(Array.from({ length: count }, (_, i) => ({ eventName: `${PREFIX}${name} ${i}`, location: 'Test City' }))).returning({ id: events.id });
    await db.insert(schedules).values(rows.map((row, i) => ({ eventId: row.id, eventStartDate: startDate(i), isMainSchedule: true, latitude: at?.latitude ?? null, longitude: at?.longitude ?? null })));
    const ids = rows.map((row) => row.id);
    created.push(...ids);
    return ids;
  }
  const soon = await seedMany('soon', 5, (i) => `2036-03-1${i % 4}`);
  const rest = await seedMany('rest', 20, () => '2036-03-25');
  const [me] = await db.insert(users).values({ email: `discovery-rotation-${Math.random()}@example.com`, name: 'Rotation', role: 'user' }).returning();
  createdUsers.push(me.id);

  t.after(async () => {
    mockUser = null;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    setSharedReadCacheTtlForTest(null);
    setLocationCandidatesLoaderForTest(null);
    setSqlCaptureSink(null);
    await db.delete(events).where(inArray(events.id, created));
    await dropShared();
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUsers));
  });

  await t.test('three of every ten cards start soon, and what the device has seen comes after what it has not', async () => {
    const first = await ok({ list: 'ANYTIME' }, { limit: 10 });
    assert.strictEqual(first.discovery.source, 'ANONYMOUS');
    const [row] = (await db.execute(sql`SELECT to_json(soon_ids) AS soon_ids FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as Array<{ soon_ids: string[] }>;
    const soonSet = new Set(row.soon_ids);
    assert.ok(soon.every((id) => soonSet.has(id)) && rest.every((id) => !soonSet.has(id)), 'the build stored the events that start soon');
    const soonSlots = (ids: string[]) => ids.slice(0, 10).flatMap((id, i) => (soonSet.has(id) ? [i] : []));
    assert.deepStrictEqual(soonSlots(first.discovery.ids), [2, 5, 7]);

    const shown = first.discovery.ids.slice(0, 5);
    const second = await ok({ list: 'ANYTIME', seen: shown.map(keyOf) }, { limit: 10 });
    assert.deepStrictEqual(soonSlots(second.discovery.ids), [2, 5, 7]);
    assert.ok(second.items.every((item) => !shown.includes(item.id)), 'the seen cards are not on the first page again');
    assert.deepStrictEqual([...second.discovery.ids].sort(), [...first.discovery.ids].sort(), 'the same events, in another order');
  });

  await t.test('with a location, unseen comes before seen, near first inside each group', async () => {
    const [far] = await seedMany('far', 1, () => '2036-03-20', SURABAYA);
    const [near] = await seedMany('near', 1, () => '2036-03-21', JAKARTA);
    await dropShared();
    await writeAnonymousBucket({ lists: { anytime: [far, near], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T01:00:00Z'), builtBy: 'DAILY' });
    assert.deepStrictEqual((await ok({ list: 'ANYTIME' })).discovery.ids, [far, near]);
    assert.deepStrictEqual((await ok({ list: 'ANYTIME', ...JAKARTA })).discovery.ids, [near, far]);
    assert.deepStrictEqual((await ok({ list: 'ANYTIME', seen: [keyOf(near)], ...JAKARTA })).discovery.ids, [far, near]);
  });

  await t.test('cached location fields that lack a newly visible id are loaded again, so it is not sorted last', async () => {
    const [far] = await seedMany('cache far', 1, () => '2036-03-20', SURABAYA);
    const [near] = await seedMany('cache near', 1, () => '2036-03-21', JAKARTA);
    const asked: string[][] = [];
    setLocationCandidatesLoaderForTest(async (args) => {
      asked.push(args.ids ?? []);
      return loadDiscoveryCandidates(args);
    });
    setSharedReadCacheTtlForTest(60_000);
    try {
      const order = (ids: string[]) => orderAnonymousByLocation({ ids, location: JAKARTA, now: NOW, timezone: 'Asia/Jakarta', list: 'ANYTIME', cacheKey: 'k' });
      assert.deepStrictEqual(await order([far]), [far]);
      assert.deepStrictEqual(await order([far, near]), [near, far]);
      assert.deepStrictEqual(await order([near, far]), [near, far]);
      assert.strictEqual(asked.length, 2, 'the third call is answered from the cache');
    } finally {
      setLocationCandidatesLoaderForTest(null);
      setSharedReadCacheTtlForTest(null);
    }
  });

  await t.test('a key that is not 8 hex characters, or more than 2000 keys, is refused before any database read', async () => {
    const statements: string[] = [];
    setSqlCaptureSink((query) => statements.push(query));
    try {
      for (const seen of [['xyz'], ['abcdef1'], ['abcdef123'], Array.from({ length: 2001 }, () => 'abcdef12')]) {
        const result = await call({ list: 'ANYTIME', seen });
        assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');
      }
      assert.deepStrictEqual(statements, []);
    } finally {
      setSqlCaptureSink(null);
    }
  });

  await t.test('cached for signed-out callers: a hidden event is still not served as a card; a signed-in caller is never served from the cache', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    await dropShared();
    setSharedReadCacheTtlForTest(60_000);
    try {
      const before = await ok({ list: 'ANYTIME' }, { limit: 50 });
      const hidden = before.items[0].id;
      await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, hidden));

      const after = await ok({ list: 'ANYTIME' }, { limit: 50 });
      assert.ok(after.discovery.ids.includes(hidden), 'the filter result came from the cache');
      assert.ok(!after.items.some((item) => item.id === hidden), 'its card is checked again');
      assert.strictEqual(after.totalCount, before.totalCount);

      mockUser = { userId: me.id, role: 'user' };
      const signedIn = await ok({ list: 'ANYTIME' }, { limit: 50 });
      assert.strictEqual(signedIn.discovery.source, 'ANONYMOUS');
      assert.ok(!signedIn.discovery.ids.includes(hidden));
      assert.strictEqual(signedIn.totalCount, before.totalCount - 1);
    } finally {
      mockUser = null;
      setSharedReadCacheTtlForTest(null);
    }
  });

  await t.test('more than 1,160 open events are all in the shared list and one answer carries 600; a full user list takes at most 200 new ones a day', async () => {
    const many = await seedMany('many', 1200, (i) => `2036-04-${String(1 + (i % 28)).padStart(2, '0')}`);
    await dropShared();
    const page = await ok({ list: 'ANYTIME' }, { limit: 20 });
    assert.strictEqual(page.discovery.ids.length, 600);
    assert.ok(page.totalCount >= 1200);
    const [row] = (await db.execute(sql`SELECT to_json(anytime_ids) AS ids FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as Array<{ ids: string[] }>;
    const held = new Set(row.ids);
    assert.ok(many.every((id) => held.has(id)), 'every open event is held');

    // A user whose full list is made of events the ranking would leave out, none of them discovered.
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId: me.id, personalizationEnabled: true })
      .onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: true } });
    const candidates = await loadDiscoveryCandidatesByList({ userId: me.id, now: NOW, timezone: 'Asia/Jakarta' });
    const build = () => buildUserLists({ userId: me.id, now: NOW, timezone: 'Asia/Jakarta', candidates, browserLocation: null });
    const ranked = new Set((await build()).anytime);
    assert.strictEqual(ranked.size, 600, 'an empty list is filled completely');
    const previous = many.filter((id) => !ranked.has(id)).slice(0, 600);
    assert.strictEqual(previous.length, 600);
    const write = (lists: Parameters<typeof writeUserBucket>[0]['lists'], forDay: string, hour: number) =>
      writeUserBucket({ userId: me.id, lists, forDay, generatedAt: new Date(NOW.getTime() - (10 - hour) * 3_600_000), builtBy: 'INLINE' });
    assert.strictEqual(await write({ anytime: previous, today: [], next7: [] }, '2036-03-09', 1), 'WRITTEN');

    // Held events that start soon are not pushed out, though they sit at the bottom of the previous list.
    const soonAtBottom = [...previous.slice(0, 600 - soon.length), ...soon];
    assert.strictEqual(await write({ anytime: soonAtBottom, today: [], next7: [] }, '2036-03-09', 1.5), 'WRITTEN');
    const kept = new Set((await build()).anytime);
    assert.ok(soon.every((id) => kept.has(id)), 'the user build protects the events starting soon');

    assert.strictEqual(await write({ anytime: previous, today: [], next7: [] }, '2036-03-09', 1.75), 'WRITTEN');
    const before = new Set(previous);
    for (const hour of [2, 3, 4]) {
      assert.strictEqual(await write(await build(), '2036-03-10', hour), 'WRITTEN');
      const lists = (await readUserBucketLists(me.id))!;
      assert.strictEqual(lists.anytime.length, 600);
      assert.strictEqual(lists.anytime.filter((id) => !before.has(id)).length, 200, `new ids after the build of hour ${hour}`);
    }
  });
});
