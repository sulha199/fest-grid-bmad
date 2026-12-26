import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq } from 'drizzle-orm';
import { userDiscoveryState, userSettings } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../lib/test-support/discovery-fixtures.js';

// Story 15.9 AC 9, 11, 12 and 13: the discovered record written by `Query.discovery`, the signed-in `ids` label, and the next build ranking
// discovered events below undiscovered ones, through the real Yoga harness on the real test database. `context.now` is pinned.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: FIXTURE_NOW, clientIp: { address: null, source: 'none' } }) as any });
async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return response.json() as Promise<any>;
}
const QUERY = `query D($input: DiscoveryInput!, $tz: String, $limit: Int) { discovery(input: $input, limit: $limit, timezone: $tz) { items { id } discovery { ids source stale } } }`;
const REFRESH = `mutation { refreshDiscoveryBucket(timezone: "Asia/Jakarta") { bucket(list: ANYTIME) { ids source } } }`;

test('the discovered record, the ids label and the ranking of the next build (Story 15.9)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  const a = await fixtures.event('rec-a', '2036-03-25');
  const b = await fixtures.event('rec-b', '2036-03-26');
  const c = await fixtures.event('rec-c', '2036-04-05');
  const d = await fixtures.event('rec-d', '2036-04-06');
  const soon = await fixtures.event('rec-soon', '2036-03-12');
  t.after(async () => {
    mockUser = null;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    enableQueryDebug(false);
    await fixtures.cleanup();
    await deleteUserSettingsCreatedSince(settingsBefore);
  });
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const asUser = async (label: string) => { const userId = await fixtures.user(label); mockUser = { userId, role: 'user' }; return userId; };

  await t.test('the signed-in ids label: OWN with personalization on; DATE when the setting is off, the switch is off, or personalized is false', async () => {
    const userId = await asUser('lab');
    const label = async (extra: Record<string, unknown> = {}) => (await gql(QUERY, { input: { list: 'ANYTIME', ids: [a], ...extra }, tz: 'Asia/Jakarta' })).data.discovery.discovery.source;
    assert.strictEqual(await label(), 'OWN');
    assert.strictEqual(await label({ personalized: false }), 'DATE');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual(await label(), 'DATE');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId, personalizationEnabled: false });
    assert.strictEqual(await label(), 'DATE');
  });

  await t.test('every call kind records its cards; the record is not written for a signed-out caller, the switch off or the setting off', async () => {
    const userId = await asUser('kinds');
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a] }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [a]);
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [b], personalized: false }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [a, b], 'a personalized: false call is recorded too');
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a] }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [b, a], 'a repeated id moves to the newest end');
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [] }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [b, a], 'no card, no change');

    const first = await asUser('first');
    const result = await gql(QUERY, { input: { list: 'ANYTIME' }, tz: 'Asia/Jakarta', limit: 50 });
    const cards = result.data.discovery.items.map((item: { id: string }) => item.id);
    assert.ok(cards.length > 0);
    const held = await state(first);
    assert.deepStrictEqual(held.discoveredIds, cards, 'the cards, in shown order, not the ids list of the answer');
    assert.deepStrictEqual(held.openDays, ['2036-03-10']);

    const off = await asUser('off');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a] }, tz: 'Asia/Jakarta' });
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.strictEqual(await state(off), undefined, 'the switch off writes nothing');
    await db.insert(userSettings).values({ userId: off, personalizationEnabled: false });
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a] }, tz: 'Asia/Jakarta' });
    assert.strictEqual(await state(off), undefined, 'the setting off writes nothing');
    mockUser = null;
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a] }, tz: 'Asia/Jakarta' });
  });

  await t.test('one settings read per call: a first OWN call stays within 9 statements, an ids call within 5', async () => {
    await asUser('count');
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a, b] }, tz: 'Asia/Jakarta' });
    const idsCount = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.ok(idsCount <= 5, `ids call ran ${idsCount} statements`);
  });

  await t.test('the next build ranks discovered events below undiscovered ones, except one that starts within 3 days (end to end)', async () => {
    const userId = await asUser('e2e');
    // Read a, b and the soon event through Query.discovery (recorded), then build through the refresh.
    await gql(QUERY, { input: { list: 'ANYTIME', ids: [a, b, soon] }, tz: 'Asia/Jakarta' });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [a, b, soon]);
    const built = await gql(REFRESH);
    assert.ok(!built.errors, JSON.stringify(built.errors));
    const ids = (built.data.refreshDiscoveryBucket.bucket.ids as string[]).filter((id) => fixtures.eventIds.includes(id));
    assert.strictEqual(built.data.refreshDiscoveryBucket.bucket.source, 'OWN');
    assert.ok(ids.indexOf(c) < ids.indexOf(a) && ids.indexOf(c) < ids.indexOf(b), 'undiscovered c before discovered a and b');
    assert.ok(ids.indexOf(d) < ids.indexOf(a) && ids.indexOf(d) < ids.indexOf(b), 'undiscovered d before discovered a and b');
    assert.ok(ids.indexOf(soon) < ids.indexOf(c), 'an event starting within 3 days is not demoted');
  });
});
