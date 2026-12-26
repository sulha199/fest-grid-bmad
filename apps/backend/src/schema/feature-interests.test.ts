import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import { resolvers } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { and, eq, inArray } from 'drizzle-orm';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { users, featureInterests } from '@festgrid/database';
import { COMING_SOON_FEATURES } from '@festgrid/shared-types';

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs, resolvers: resolvers as any });

let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });

async function gql(query: string, variables?: Record<string, unknown>) {
  const res = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json() as Promise<any>;
}

const SET = `mutation($featureId: String!, $interested: Boolean!) { setFeatureInterest(featureId: $featureId, interested: $interested) { featureId interested change } }`;
const LIST = `{ myFeatureInterests }`;

test('feature interests resolvers (yoga + real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const ids: string[] = [];
  const mk = async (label: string) => {
    const [u] = await db.insert(users).values({ email: `fi-gql-${label}-${suffix}@example.test`, role: 'user' } as any).returning();
    ids.push(u.id);
    return u;
  };
  t.after(async () => {
    mockUser = null;
    enableQueryDebug(false);
    if (ids.length > 0) await db.delete(users).where(inArray(users.id, ids));
  });
  const userA = await mk('a');
  const userB = await mk('b');
  const countRows = async (userId: string) => (await db.select().from(featureInterests).where(eq(featureInterests.userId, userId))).length;
  const asUser = (u: any) => { mockUser = { userId: u.id, role: 'user' }; };

  await t.test('signed out: UNAUTHENTICATED for both fields, nothing written', async () => {
    mockUser = null;
    const set = await gql(SET, { featureId: 'scout_extra_filter', interested: true });
    assert.strictEqual(set.errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    const list = await gql(LIST);
    assert.strictEqual(list.errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    assert.strictEqual(await countRows(userA.id), 0);
  });

  await t.test('refused ids give BAD_USER_INPUT, write nothing and do not echo the string', async () => {
    asUser(userA);
    for (const bad of ['', 'x'.repeat(65), 'toString', '__proto__', 'unknown_feature']) {
      const r = await gql(SET, { featureId: bad, interested: true });
      assert.strictEqual(r.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT', bad);
      if (bad) assert.ok(!r.errors[0].message.includes(bad));
    }
    assert.strictEqual(await countRows(userA.id), 0);
  });

  await t.test('the bell id is refused for true and false and removes nothing', async () => {
    await db.insert(featureInterests).values({ userId: userA.id, featureId: 'scout_filter_notification' });
    asUser(userA);
    for (const interested of [true, false]) {
      const r = await gql(SET, { featureId: 'scout_filter_notification', interested });
      assert.strictEqual(r.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');
      assert.ok(!r.errors[0].message.includes('scout_filter_notification'));
    }
    assert.strictEqual(await countRows(userA.id), 1, 'the bell entry is still there');
    await db.delete(featureInterests).where(eq(featureInterests.userId, userA.id));
  });

  await t.test('CREATED, UNCHANGED, REMOVED, UNCHANGED with interested equal to the argument', async () => {
    asUser(userA);
    const expected: Array<[boolean, string]> = [[true, 'CREATED'], [true, 'UNCHANGED'], [false, 'REMOVED'], [false, 'UNCHANGED']];
    for (const [interested, change] of expected) {
      const r = await gql(SET, { featureId: 'scout_extra_filter', interested });
      assert.deepStrictEqual(r.data.setFeatureInterest, { featureId: 'scout_extra_filter', interested, change });
    }
    assert.strictEqual(await countRows(userA.id), 0);
  });

  await t.test('every settable id of the closed list can be turned on', async () => {
    asUser(userA);
    for (const id of COMING_SOON_FEATURES.filter((f) => f !== 'scout_filter_notification')) {
      const r = await gql(SET, { featureId: id, interested: true });
      assert.strictEqual(r.data.setFeatureInterest.change, 'CREATED');
    }
    await db.delete(featureInterests).where(eq(featureInterests.userId, userA.id));
  });

  await t.test('two users each see only their own list; the other user is untouched', async () => {
    asUser(userA);
    await gql(SET, { featureId: 'scout_extra_filter', interested: true });
    asUser(userB);
    await gql(SET, { featureId: 'scout_extra_filter', interested: true });
    await db.insert(featureInterests).values({ userId: userB.id, featureId: 'scout_filter_notification' });
    asUser(userA);
    assert.deepStrictEqual((await gql(LIST)).data.myFeatureInterests, ['scout_extra_filter']);
    asUser(userB);
    assert.deepStrictEqual((await gql(LIST)).data.myFeatureInterests.sort(), ['scout_extra_filter', 'scout_filter_notification']);
    // A removal by A does not touch B.
    asUser(userA);
    await gql(SET, { featureId: 'scout_extra_filter', interested: false });
    const rowB = await db.select().from(featureInterests).where(and(eq(featureInterests.userId, userB.id), eq(featureInterests.featureId, 'scout_extra_filter')));
    assert.strictEqual(rowB.length, 1);
  });

  await t.test('myFeatureInterests skips a stored id this version does not know', async () => {
    await db.insert(featureInterests).values({ userId: userA.id, featureId: 'unknown_old_feature' });
    asUser(userA);
    assert.deepStrictEqual((await gql(LIST)).data.myFeatureInterests, []);
    await db.delete(featureInterests).where(eq(featureInterests.userId, userA.id));
  });

  await t.test('the schema holds no argument that names a user', async () => {
    const r = await gql(`{ __schema { mutationType { fields { name args { name } } } queryType { fields { name args { name } } } } }`);
    const mutation = r.data.__schema.mutationType.fields.find((f: any) => f.name === 'setFeatureInterest');
    assert.deepStrictEqual(mutation.args.map((a: any) => a.name).sort(), ['featureId', 'interested']);
    const query = r.data.__schema.queryType.fields.find((f: any) => f.name === 'myFeatureInterests');
    assert.deepStrictEqual(query.args, []);
  });

  await t.test('each field runs one statement besides the auth lookup', async () => {
    asUser(userA);
    for (const [label, run] of [
      ['set true', () => gql(SET, { featureId: 'scout_extra_filter', interested: true })],
      ['set false', () => gql(SET, { featureId: 'scout_extra_filter', interested: false })],
      ['list', () => gql(LIST)],
    ] as const) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      try {
        const r = await run();
        assert.ok(!r.errors, `${label}: ${JSON.stringify(r.errors)}`);
        assert.strictEqual(getExecutedQueryCount(), 1, `${label}: statements`);
      } finally {
        enableQueryDebug(false);
      }
    }
  });

  await t.test('two simultaneous true calls give one CREATED and one UNCHANGED', async () => {
    asUser(userA);
    const [x, y] = await Promise.all([
      gql(SET, { featureId: 'scout_extra_filter', interested: true }),
      gql(SET, { featureId: 'scout_extra_filter', interested: true }),
    ]);
    assert.ok(!x.errors && !y.errors);
    assert.deepStrictEqual([x.data.setFeatureInterest.change, y.data.setFeatureInterest.change].sort(), ['CREATED', 'UNCHANGED']);
    assert.strictEqual(await countRows(userA.id), 1);
  });
});
