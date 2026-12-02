import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType } from 'graphql';
import { eq, inArray, sql } from 'drizzle-orm';
import { events, users } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';

// Story 12.4 (AC 10, owner decision G4) -- `Query.eventLinksForCorrection`: any signed-in user, the raw stored links, no existence oracle.

const SUFFIX = `${Date.now()}-ol-corr`;
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });
const QUERY = `query($id: ID!){ eventLinksForCorrection(eventId: $id){ url label } }`;

async function gql(eventId: string): Promise<any> {
  const response = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { id: eventId } })
  });
  return response.json();
}

test('Query.eventLinksForCorrection', async (t) => {
  const stored = [{ url: 'https://www.form.example.test/raw?token=marker', label: 'Hubungi 0812 3456 7890' }, { url: 'http://b.example.test/' }];
  const [user] = await db.insert(users).values({ email: `ol-corr-${SUFFIX}@example.com`, name: 'U', role: 'user' }).returning();
  const [event] = await db.insert(events).values({ eventName: `corr ${SUFFIX}`, location: 'Test City', links: stored }).returning();
  const [deleted] = await db.insert(events).values({ eventName: `corr deleted ${SUFFIX}`, location: 'Test City', links: stored, deletedAt: new Date('2099-01-01T00:00:00Z') }).returning();
  const [merged] = await db.insert(events).values({ eventName: `corr merged ${SUFFIX}`, location: 'Test City', links: stored, mergedIntoEventId: event.id }).returning();
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, [event.id, deleted.id, merged.id]));
    await db.delete(users).where(eq(users.id, user.id));
  });

  await t.test('anonymous gets UNAUTHENTICATED', async () => {
    mockUser = null;
    assert.strictEqual((await gql(event.id)).errors[0].extensions.code, 'UNAUTHENTICATED');
  });

  await t.test('a signed-in user gets the raw URL and raw label in order', async () => {
    mockUser = { userId: user.id, role: 'user' };
    assert.deepStrictEqual((await gql(event.id)).data.eventLinksForCorrection, [
      { url: stored[0].url, label: stored[0].label },
      { url: stored[1].url, label: null }
    ]);
  });

  await t.test('a double-encoded row works', async () => {
    mockUser = { userId: user.id, role: 'user' };
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify(stored)}::text) where id = ${event.id}`);
    assert.strictEqual((await gql(event.id)).data.eventLinksForCorrection.length, 2);
  });

  await t.test('a malformed id, an unknown, a deleted and a merged event all give []', async () => {
    mockUser = { userId: user.id, role: 'user' };
    for (const id of ['not-a-uuid', '', '11111111-1111-4111-8111-111111111111', deleted.id, merged.id]) {
      assert.deepStrictEqual((await gql(id)).data.eventLinksForCorrection, [], id);
    }
  });

  await t.test('the field has exactly one argument, eventId, and takes no user id', () => {
    const field = (schema.getQueryType() as GraphQLObjectType).getFields().eventLinksForCorrection;
    assert.deepStrictEqual(field.args.map((a) => a.name), ['eventId']);
    assert.strictEqual(String(field.type), '[EventLink!]!');
  });
});
