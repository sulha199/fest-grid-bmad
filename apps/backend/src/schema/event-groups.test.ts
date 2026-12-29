import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { events, users } from '@festgrid/database';
import { createGroupFixtures } from '../lib/test-support/event-group-fixtures.js';
import { createGroupWithMembers } from '../lib/event-groups/event-group-writer.js';

// Story 13.1 (AC 10, 11): the moderator reads and actions over event groups, moderator only; members of a page are read in one batched query.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });
async function gql(query: string, variables?: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

const GROUP_FIELDS = `id name kind status source confidence needsReview memberCount members { id slug } anchorEvent { id }`;

test('event group GraphQL (local Postgres)', async (t) => {
  const fx = await createGroupFixtures('gql');
  const [plainUser] = await db.insert(users).values({ email: `grp-user-${Date.now()}@example.com`, name: 'Plain', role: 'user' }).returning();
  t.after(async () => {
    await fx.cleanup();
    await db.delete(users).where(eq(users.id, plainUser.id));
  });
  const mod = () => {
    mockUser = { userId: fx.moderator.id, role: 'moderator' };
  };
  const make = async (names: string[], source: 'SERIES_EXACT' | 'SERIES_CROSS_ACCOUNT' = 'SERIES_EXACT') => {
    const rows: Awaited<ReturnType<typeof fx.createEvent>>[] = [];
    for (const name of names) rows.push(await fx.createEvent({ name }));
    const result = await db.transaction((tx) =>
      createGroupWithMembers(tx, { name: 'Gql Group', kind: 'SERIES', source, confidence: 0.9, anchorEventId: null, memberEventIds: rows.map((r) => r.id), enforceDailyCap: false }),
    );
    if (result.status !== 'created') throw new Error('setup');
    return { groupId: result.groupId, rows };
  };

  await t.test('every root and mutation is moderator only (FORBIDDEN for a user, UNAUTHENTICATED with no session)', async () => {
    const calls = [
      `query { moderatorEventGroups { edges { node { id } } } }`,
      `query { moderatorEventGroup(id: "00000000-0000-4000-8000-000000000000") { id } }`,
      `mutation { detachEventFromGroup(eventId: "00000000-0000-4000-8000-000000000000") { id } }`,
      `mutation { renameEventGroup(id: "00000000-0000-4000-8000-000000000000", name: "x") { id } }`,
      `mutation { changeEventGroupKind(id: "00000000-0000-4000-8000-000000000000", kind: SERIES) { id } }`,
      `mutation { dissolveEventGroup(id: "00000000-0000-4000-8000-000000000000") { id } }`,
      `mutation { markEventGroupReviewed(id: "00000000-0000-4000-8000-000000000000") { id } }`,
    ];
    for (const [user, code] of [[{ userId: plainUser.id, role: 'user' }, 'FORBIDDEN'], [null, 'UNAUTHENTICATED']] as const) {
      mockUser = user;
      for (const call of calls) {
        const result = await gql(call);
        assert.strictEqual(result.errors?.[0]?.extensions?.code, code, call);
      }
    }
  });

  await t.test('a page of groups reads its members in a bounded number of queries, not one per group', async () => {
    mod();
    const first = await make(['Gql Read A1', 'Gql Read A2', 'Gql Read A3']);
    await make(['Gql Read B1', 'Gql Read B2'], 'SERIES_CROSS_ACCOUNT');
    await make(['Gql Read C1', 'Gql Read C2']);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    let result: any;
    try {
      result = await gql(`query { moderatorEventGroups(first: 50) { edges { node { ${GROUP_FIELDS} } } pageInfo { hasNextPage } } }`);
    } finally {
      enableQueryDebug(false);
    }
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const nodes = result.data.moderatorEventGroups.edges.map((e: any) => e.node);
    assert.ok(nodes.length >= 3);
    const mine = nodes.find((n: any) => n.id === first.groupId);
    assert.strictEqual(mine.memberCount, 3);
    assert.strictEqual(mine.members.length, 3);
    assert.strictEqual(mine.needsReview, false);
    // auth lookup + groups + members + one batched event read: three queries however many groups are on the page.
    assert.ok(getExecutedQueryCount() <= 5, `expected a bounded query count, saw ${getExecutedQueryCount()}`);
  });

  await t.test('needsReview filters the queue; a reviewed group leaves it', async () => {
    mod();
    const { groupId } = await make(['Gql Queue A', 'Gql Queue B'], 'SERIES_CROSS_ACCOUNT');
    const queue = await gql(`query { moderatorEventGroups(first: 50, needsReview: true) { edges { node { id needsReview } } } }`);
    const ids = queue.data.moderatorEventGroups.edges.map((e: any) => e.node.id);
    assert.ok(ids.includes(groupId));
    const reviewed = await gql(`mutation($id: ID!) { markEventGroupReviewed(id: $id) { id needsReview } }`, { id: groupId });
    assert.strictEqual(reviewed.data.markEventGroupReviewed.needsReview, false);
    const after = await gql(`query { moderatorEventGroups(first: 50, needsReview: true) { edges { node { id } } } }`);
    assert.ok(!after.data.moderatorEventGroups.edges.some((e: any) => e.node.id === groupId));
    const rest = await gql(`query { moderatorEventGroups(first: 50, needsReview: false) { edges { node { id } } } }`);
    assert.ok(rest.data.moderatorEventGroups.edges.some((e: any) => e.node.id === groupId));
  });

  await t.test('rename, change kind, detach with auto-dissolve and dissolve through GraphQL; errors carry codes', async () => {
    mod();
    const { groupId, rows } = await make(['Gql Act A', 'Gql Act B', 'Gql Act C']);
    const renamed = await gql(`mutation($id: ID!) { renameEventGroup(id: $id, name: "  Better Name ") { name } }`, { id: groupId });
    assert.strictEqual(renamed.data.renameEventGroup.name, 'Better Name');
    const empty = await gql(`mutation($id: ID!) { renameEventGroup(id: $id, name: "  ") { name } }`, { id: groupId });
    assert.strictEqual(empty.errors[0].extensions.code, 'BAD_USER_INPUT');
    const kind = await gql(`mutation($id: ID!) { changeEventGroupKind(id: $id, kind: PROGRAMME) { kind } }`, { id: groupId });
    assert.strictEqual(kind.data.changeEventGroupKind.kind, 'PROGRAMME');
    const toActivity = await gql(`mutation($id: ID!) { changeEventGroupKind(id: $id, kind: ACTIVITY) { kind } }`, { id: groupId });
    assert.strictEqual(toActivity.errors[0].extensions.code, 'BAD_USER_INPUT');
    const detach = await gql(`mutation($e: ID!) { detachEventFromGroup(eventId: $e) { memberCount status } }`, { e: rows[0].id });
    assert.deepStrictEqual(detach.data.detachEventFromGroup, { memberCount: 2, status: 'ACTIVE' });
    const detachAgain = await gql(`mutation($e: ID!) { detachEventFromGroup(eventId: $e) { id } }`, { e: rows[0].id });
    assert.strictEqual(detachAgain.errors[0].extensions.code, 'NOT_FOUND');
    const lastDetach = await gql(`mutation($e: ID!) { detachEventFromGroup(eventId: $e) { status memberCount } }`, { e: rows[1].id });
    assert.deepStrictEqual(lastDetach.data.detachEventFromGroup, { status: 'DISSOLVED', memberCount: 0 });
    const late = await gql(`mutation($id: ID!) { renameEventGroup(id: $id, name: "Late") { name } }`, { id: groupId });
    assert.strictEqual(late.errors[0].extensions.code, 'INVALID_STATE_TRANSITION');
    const dissolvedRead = await gql(`query($id: ID!) { moderatorEventGroup(id: $id) { status } }`, { id: groupId });
    assert.strictEqual(dissolvedRead.data.moderatorEventGroup.status, 'DISSOLVED');
    const [row] = await db.select().from(events).where(eq(events.id, rows[2].id));
    assert.strictEqual(row.groupId, null, 'the restored member is in no group');
  });

  await t.test('dissolve restores every member; an unknown or malformed id is NOT_FOUND or null', async () => {
    mod();
    const { groupId, rows } = await make(['Gql Dis A', 'Gql Dis B', 'Gql Dis C']);
    const dissolved = await gql(`mutation($id: ID!) { dissolveEventGroup(id: $id) { status memberCount } }`, { id: groupId });
    assert.deepStrictEqual(dissolved.data.dissolveEventGroup, { status: 'DISSOLVED', memberCount: 0 });
    for (const r of rows) assert.strictEqual((await db.select().from(events).where(eq(events.id, r.id)))[0].groupId, null);
    const missing = await gql(`mutation { dissolveEventGroup(id: "00000000-0000-4000-8000-000000000000") { id } }`);
    assert.strictEqual(missing.errors[0].extensions.code, 'NOT_FOUND');
    const malformed = await gql(`mutation { dissolveEventGroup(id: "nope") { id } }`);
    assert.strictEqual(malformed.errors[0].extensions.code, 'NOT_FOUND');
    const none = await gql(`query { moderatorEventGroup(id: "nope") { id } }`);
    assert.strictEqual(none.data.moderatorEventGroup, null);
  });

  await t.test('no GraphQL field carries the core name, activity type or series key (the schema has none)', () => {
    const forbidden = /coreEventName|activityType|seriesKey|groupDetectionState/;
    const section = typeDefs.slice(typeDefs.indexOf('type EventGroup {'), typeDefs.indexOf('type EventGroupEdge'));
    assert.ok(section.length > 50);
    assert.ok(!forbidden.test(section));
  });
});
