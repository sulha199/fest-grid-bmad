import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules, userSettings } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setOwnBucketQueryForTest, setAnonymousBucketQueryForTest, setLocationCandidatesLoaderForTest, writeAnonymousBucket } from '../lib/discovery/index.js';

// Story 15.6: `Query.discovery` for a signed-out caller with the REAL anonymous reader, through the Yoga harness (AC 1, 7, 8, 9, 13).
// The anonymous row is global state: every test starts from the row this file writes and the file deletes it (row-count ratchet).
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const NOW = new Date('2036-03-10T05:00:00Z'); // 12:00 on Monday 2036-03-10 in Jakarta
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: NOW, clientIp: { address: null, source: 'none' } }) as any });

const QUERY = `
  query D($input: DiscoveryInput!, $limit: Int, $timezone: String) {
    discovery(input: $input, limit: $limit, timezone: $timezone) {
      items { id eventName }
      hasMore
      totalCount
      discovery { ids generatedAt stale source }
    }
  }`;
async function ok(input: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: QUERY, variables: { input, ...extra } }) });
  const result = (await response.json()) as any;
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data.discovery as { items: { id: string }[]; hasMore: boolean; totalCount: number; discovery: { ids: string[]; generatedAt: string | null; stale: boolean; source: string } };
}

const PREFIX = 'anonymous-discovery-15-6 ';
const JAKARTA = { latitude: -6.2, longitude: 106.8 };
const SURABAYA = { latitude: -7.25, longitude: 112.75 };

test('Query.discovery, signed out (Story 15.6)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  const createdUsers: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
  setAnonymousBucketQueryForTest(null);

  const created: string[] = [];
  async function seed(name: string, start: string, at: { latitude: number; longitude: number } | null) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true, latitude: at?.latitude ?? null, longitude: at?.longitude ?? null });
    created.push(event.id);
    return event.id;
  }
  const far = await seed('far first', '2036-03-12', SURABAYA); // stored first
  const near = await seed('near second', '2036-03-13', JAKARTA); // stored second, same ISO week
  const later = await seed('next week', '2036-03-18', JAKARTA);
  const ended = await seed('ended', '2036-03-01', null);
  const [me] = await db.insert(users).values({ email: `anon-discovery-${Math.random()}@example.com`, name: 'Anon', role: 'user' }).returning();
  createdUsers.push(me.id);
  // Story 17.1: personalization is off with no settings row; this signed-in user's switch is written ON (a fixture; the row goes with the user).
  await db.insert(userSettings).values({ userId: me.id, personalizationEnabled: true });
  const ours = (ids: string[]) => ids.filter((id) => created.includes(id));
  const generatedAt = new Date('2036-03-10T01:00:00.000Z');
  const storeRow = () => writeAnonymousBucket({ lists: { anytime: [far, near, later, ended], today: [], next7: [far, near] }, forDay: '2036-03-10', generatedAt, builtBy: 'DAILY' });

  t.after(async () => {
    mockUser = null;
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    setAnonymousBucketQueryForTest(null);
    setLocationCandidatesLoaderForTest(null);
    setOwnBucketQueryForTest(null);
    enableQueryDebug(false);
    await db.delete(events).where(inArray(events.id, created));
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUsers));
  });

  await t.test('no row: the first signed-out call builds it and serves ANONYMOUS, with the switch off (AC 1, AD-69 rule 1)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const page = await ok({ list: 'ANYTIME' }, { limit: 50 });
    assert.strictEqual(page.discovery.source, 'ANONYMOUS');
    assert.strictEqual(page.discovery.generatedAt, NOW.toISOString());
    assert.strictEqual(page.discovery.stale, false);
    assert.deepStrictEqual(new Set(ours(page.discovery.ids)), new Set([far, near, later]));
    assert.ok(!page.discovery.ids.includes(ended));
    const [{ n }] = (await db.execute(sql`SELECT count(*)::int AS n FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as { n: number }[];
    assert.strictEqual(n, 1);
  });

  await t.test('a stored row: ids are the survivors in stored order, generatedAt is the row\'s, the page holds the first limit', async () => {
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await storeRow();
    const page = await ok({ list: 'ANYTIME' }, { limit: 2 });
    assert.deepStrictEqual(page.discovery, { ids: [far, near, later], generatedAt: generatedAt.toISOString(), stale: false, source: 'ANONYMOUS' });
    assert.deepStrictEqual(page.items.map((i) => i.id), [far, near]);
    assert.strictEqual(page.hasMore, false);
    assert.deepStrictEqual((await ok({ list: 'NEXT_7_DAYS' })).discovery.ids, [far, near]);
  });

  await t.test('personalized false is DATE; signed in with the switch off reads the shared list (FR154)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual((await ok({ list: 'ANYTIME', personalized: false })).discovery.source, 'DATE');
    mockUser = { userId: me.id, role: 'user' };
    assert.strictEqual((await ok({ list: 'ANYTIME' })).discovery.source, 'ANONYMOUS');
    assert.strictEqual((await ok({ list: 'ANYTIME', personalized: false })).discovery.source, 'DATE');
    assert.strictEqual((await ok({ list: 'ANYTIME', ids: [far] })).discovery.source, 'ANONYMOUS');
    mockUser = null;
  });

  await t.test('a signed-out ids call answers ANONYMOUS, with personalized false DATE; ids are served as sent, never reordered (AC 7, 9)', async () => {
    const withLocation = await ok({ list: 'ANYTIME', ids: [far, near], ...JAKARTA });
    assert.strictEqual(withLocation.discovery.source, 'ANONYMOUS');
    assert.deepStrictEqual(withLocation.items.map((i) => i.id), [far, near]);
    assert.strictEqual((await ok({ list: 'ANYTIME', ids: [far], personalized: false })).discovery.source, 'DATE');
  });

  await t.test('an ids call neither claims nor builds, even when the row is stale and its lease is over', async () => {
    await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    const before = (await db.execute(sql`SELECT updated_at::text AS at FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as { at: string }[];
    await ok({ list: 'ANYTIME', ids: [far, near] });
    const after = (await db.execute(sql`SELECT for_day::text AS day, updated_at::text AS at FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as { day: string; at: string }[];
    assert.strictEqual(after[0].day, '2036-03-01', 'not rebuilt');
    assert.strictEqual(after[0].at, before[0].at, 'not claimed');
  });

  await t.test('a continuation neither reads nor builds the anonymous row', async () => {
    await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    const page = await ok({ list: 'ANYTIME', excludeIds: [far] }, { limit: 5 });
    assert.strictEqual(page.discovery.source, 'DATE');
    const [{ day }] = (await db.execute(sql`SELECT for_day::text AS day FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as { day: string }[];
    assert.strictEqual(day, '2036-03-01', 'not rebuilt');
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await storeRow();
  });

  await t.test('location: the first call reorders within the week by 30 km before the first response; no location keeps the stored order (AC 7)', async () => {
    const located = await ok({ list: 'ANYTIME', ...JAKARTA }, { limit: 1 });
    assert.deepStrictEqual(located.discovery.ids, [near, far, later], 'near first inside the week, the next week after');
    assert.deepStrictEqual(located.items.map((i) => i.id), [near]);
    assert.deepStrictEqual((await ok({ list: 'ANYTIME' })).discovery.ids, [far, near, later]);
  });

  await t.test('a failing location reorder serves the stored order, never an error (review of 15.6)', async () => {
    setLocationCandidatesLoaderForTest(async () => { throw new Error('boom'); });
    const log = console.error;
    console.error = () => {};
    try {
      const page = await ok({ list: 'ANYTIME', ...JAKARTA });
      assert.strictEqual(page.discovery.source, 'ANONYMOUS');
      assert.deepStrictEqual(page.discovery.ids, [far, near, later]);
    } finally {
      console.error = log;
      setLocationCandidatesLoaderForTest(null);
    }
  });

  await t.test('a signed-in call with a location is not reordered (an own bucket is never reordered by it)', async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    mockUser = { userId: me.id, role: 'user' };
    setOwnBucketQueryForTest(async () => ({ ids: [far, near, later], generatedAt, source: 'OWN' }));
    const page = await ok({ list: 'ANYTIME', ...JAKARTA });
    assert.strictEqual(page.discovery.source, 'OWN');
    assert.deepStrictEqual(page.discovery.ids, [far, near, later]);
    setOwnBucketQueryForTest(null);
    mockUser = null;
  });

  await t.test('nothing is kept per visitor; the logs hold no id and no coordinate; the row is one (AC 8)', async () => {
    const tables = ['discovery_buckets', 'user_discovery_state', 'event_views', 'user_settings', 'event_not_interested', 'users'];
    const counts = async () => {
      const result: number[] = [];
      for (const table of tables) {
        const [row] = (await db.execute(sql`SELECT count(*)::int AS n FROM ${sql.raw(table)}`)) as unknown as { n: number }[];
        result.push(row.n);
      }
      return result;
    };
    const before = await counts();
    const lines: string[] = [];
    const original = { log: console.log, error: console.error };
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    console.error = console.log;
    try {
      await ok({ list: 'ANYTIME', ...JAKARTA });
      await ok({ list: 'ANYTIME', ids: [far] });
      // A rebuild too: its log line is counts and durations.
      await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
      await ok({ list: 'ANYTIME', ...JAKARTA });
    } finally {
      console.log = original.log;
      console.error = original.error;
    }
    assert.deepStrictEqual(await counts(), before, 'a signed-out read writes no row but the one anonymous row, which already existed');
    assert.ok(lines.some((l) => l.includes('discovery_anonymous_build')));
    for (const line of lines) {
      for (const id of created) assert.ok(!line.includes(id), 'no id in a log line');
      assert.ok(!/106\.8|-6\.2|latitude|longitude/.test(line), 'no coordinate in a log line');
    }
  });

  await t.test('query counts: measured 2026-12-25: a fresh row 4 statements (row, survivors, items, count), a location adds one (5), the one read that builds 12', async () => {
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await storeRow();
    async function count(input: Record<string, unknown>) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      await ok(input);
      const n = getExecutedQueryCount();
      enableQueryDebug(false);
      return n;
    }
    // row, survivors, items, count: at most 4.
    assert.ok((await count({ list: 'ANYTIME' })) <= 4);
    // with a location: one statement more.
    assert.ok((await count({ list: 'ANYTIME', ...JAKARTA })) <= 5);
    // The one read that builds: claim, 3 candidate loads, previous row, 3 filters, write, plus the read (measured 12 in all, once per day).
    await db.execute(sql`UPDATE discovery_buckets SET for_day = '2036-03-01', updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    const built = await count({ list: 'ANYTIME' });
    assert.ok(built <= 12, `a build read ran ${built} statements`);
  });
});
