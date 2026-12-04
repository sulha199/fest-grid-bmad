import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLEnumType, GraphQLInputObjectType } from 'graphql';
import { eq, inArray } from 'drizzle-orm';
import { events, outboundLinkBlocks, outboundLinkBlockKindEnum, registrationOptions, users } from '@festgrid/database';
import { toEventLinkPublicId, toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { deriveEventLinkHash } from '../lib/outbound-links/event-link-hash.js';

// Story 12.4 (AC 6, owner decision B1) -- the blocklist and kill-switch operations, through Yoga with real roles.

const SECRET = 'test-only-fictitious-secret-0123456789';
const SUFFIX = `${Date.now()}-ol-blocks`;
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });

async function gql(query: string, variables: Record<string, unknown> = {}): Promise<any> {
  const response = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  return response.json();
}

const ADD = `mutation($input: AddOutboundLinkBlockInput!){ addOutboundLinkBlock(input: $input){ id kind host targetId reason createdByUserId deletedAt } }`;
const DELETE = `mutation($id: ID!, $action: SoftDeleteAction!){ deleteOutboundLinkBlock(id: $id, action: $action){ id deletedAt } }`;
const LIST = `query($d: Boolean){ outboundLinkBlocks(includeDeleted: $d){ id kind host targetId reason deletedAt } }`;

test('outbound link block operations', async (t) => {
  const [moderator] = await db.insert(users).values({ email: `ol-mod-${SUFFIX}@example.com`, name: 'Mod', role: 'moderator' }).returning();
  const [plain] = await db.insert(users).values({ email: `ol-user-${SUFFIX}@example.com`, name: 'User', role: 'user' }).returning();
  const [event] = await db
    .insert(events)
    .values({ eventName: `blocks ${SUFFIX}`, location: 'Test City', links: [{ url: 'https://form.example.test/kill' }] })
    .returning();
  const [option] = await db.insert(registrationOptions).values({ eventId: event.id, type: 'LINK', url: 'https://forms.example.test/o', source: 'CAPTION' }).returning();
  const optionId = toRegistrationOptionPublicId(option.id);
  const linkId = toEventLinkPublicId(event.id, deriveEventLinkHash(SECRET, event.id, 'https://form.example.test/kill'));
  const originalSecret = process.env.LINK_ID_HMAC_SECRET;
  process.env.LINK_ID_HMAC_SECRET = SECRET;

  t.after(async () => {
    if (originalSecret === undefined) delete process.env.LINK_ID_HMAC_SECRET;
    else process.env.LINK_ID_HMAC_SECRET = originalSecret;
    await db.delete(outboundLinkBlocks).where(inArray(outboundLinkBlocks.createdByUserId, [moderator.id, plain.id]));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(users).where(inArray(users.id, [moderator.id, plain.id]));
  });

  const asModerator = () => (mockUser = { userId: moderator.id, role: 'moderator' });

  await t.test('anonymous gets UNAUTHENTICATED and a plain user FORBIDDEN on all three operations', async () => {
    const calls: Array<[string, Record<string, unknown>]> = [
      [ADD, { input: { kind: 'HOST', host: 'x.example.test', reason: 'r' } }],
      [DELETE, { id: '11111111-1111-4111-8111-111111111111', action: 'DELETE' }],
      [LIST, {}]
    ];
    for (const [who, user, code] of [
      ['anonymous', null, 'UNAUTHENTICATED'],
      ['plain user', { userId: plain.id, role: 'user' }, 'FORBIDDEN']
    ] as const) {
      mockUser = user;
      for (const [query, variables] of calls) {
        const result = await gql(query, variables);
        assert.strictEqual(result.errors?.[0]?.extensions?.code, code, `${who}: ${query.slice(0, 30)}`);
      }
    }
  });

  await t.test('add HOST normalises the host; the creator is the caller; the same host twice gives one row, also after a soft delete', async () => {
    asModerator();
    const first = (await gql(ADD, { input: { kind: 'HOST', host: 'https://WWW.Blocked-One.example.test:8443/path', reason: ' first ' } })).data.addOutboundLinkBlock;
    assert.strictEqual(first.host, 'blocked-one.example.test');
    assert.strictEqual(first.targetId, null);
    assert.strictEqual(first.reason, 'first');
    assert.strictEqual(first.createdByUserId, moderator.id);
    const again = (await gql(ADD, { input: { kind: 'HOST', host: 'blocked-one.example.test', reason: 'second' } })).data.addOutboundLinkBlock;
    assert.strictEqual(again.id, first.id);
    assert.strictEqual(again.reason, 'first');
    await gql(DELETE, { id: first.id, action: 'DELETE' });
    const restored = (await gql(ADD, { input: { kind: 'HOST', host: 'blocked-one.example.test', reason: 'third' } })).data.addOutboundLinkBlock;
    assert.strictEqual(restored.id, first.id);
    assert.strictEqual(restored.reason, 'third');
    assert.strictEqual(restored.deletedAt, null);
    const rows = await db.select().from(outboundLinkBlocks).where(eq(outboundLinkBlocks.host, 'blocked-one.example.test'));
    assert.strictEqual(rows.length, 1);
  });

  await t.test('add LINK for an option and for an event link; the same LINK twice gives one row, also after a soft delete', async () => {
    asModerator();
    for (const targetId of [optionId, linkId]) {
      const first = (await gql(ADD, { input: { kind: 'LINK', targetId, reason: 'kill' } })).data.addOutboundLinkBlock;
      assert.strictEqual(first.targetId, targetId);
      assert.strictEqual(first.host, null);
      const again = (await gql(ADD, { input: { kind: 'LINK', targetId, reason: 'kill again' } })).data.addOutboundLinkBlock;
      assert.strictEqual(again.id, first.id);
      await gql(DELETE, { id: first.id, action: 'DELETE' });
      const restored = (await gql(ADD, { input: { kind: 'LINK', targetId, reason: 'back' } })).data.addOutboundLinkBlock;
      assert.strictEqual(restored.id, first.id);
      assert.strictEqual(restored.deletedAt, null);
      assert.strictEqual((await db.select().from(outboundLinkBlocks).where(eq(outboundLinkBlocks.targetId, targetId))).length, 1);
    }
  });

  await t.test('exactly one of host and targetId is accepted, matching the kind', async () => {
    asModerator();
    const bad: Array<Record<string, unknown>> = [
      { kind: 'HOST', reason: 'r' },
      { kind: 'HOST', host: 'a.example.test', targetId: optionId, reason: 'r' },
      { kind: 'LINK', reason: 'r' },
      { kind: 'LINK', host: 'a.example.test', targetId: optionId, reason: 'r' },
      { kind: 'LINK', host: 'a.example.test', reason: 'r' },
      { kind: 'HOST', host: 'localhost', reason: 'r' },
      // AC 15 (finding 1 of the part A review): a wildcard can never match, so it is refused rather than stored as a no-op block.
      { kind: 'HOST', host: '*', reason: 'r' },
      { kind: 'HOST', host: '*.example.test', reason: 'r' },
      { kind: 'HOST', host: 'a.example.test', reason: '   ' },
      { kind: 'HOST', host: 'a.example.test', reason: 'x'.repeat(201) },
      { kind: 'LINK', targetId: 'https://example.test/x', reason: 'r' },
      { kind: 'LINK', targetId: event.id, reason: 'r' }
    ];
    for (const input of bad) {
      const result = await gql(ADD, { input });
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_REQUEST', JSON.stringify(input));
    }
  });

  await t.test('an unknown target is NOT_FOUND (option, event link with a tampered hash, unknown event)', async () => {
    asModerator();
    const hash = deriveEventLinkHash(SECRET, event.id, 'https://form.example.test/kill');
    const unknown: string[] = [
      'ro_11111111-1111-4111-8111-111111111111',
      toEventLinkPublicId(event.id, hash.slice(0, 21) + (hash.endsWith('A') ? 'B' : 'A')),
      toEventLinkPublicId('11111111-1111-4111-8111-111111111111', hash)
    ];
    for (const targetId of unknown) {
      const result = await gql(ADD, { input: { kind: 'LINK', targetId, reason: 'r' } });
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'NOT_FOUND', targetId);
    }
  });

  await t.test('an el_ target is refused with BAD_REQUEST when the secret is missing; an ro_ target still works', async () => {
    asModerator();
    delete process.env.LINK_ID_HMAC_SECRET;
    try {
      assert.strictEqual((await gql(ADD, { input: { kind: 'LINK', targetId: linkId, reason: 'r' } })).errors?.[0]?.extensions?.code, 'BAD_REQUEST');
      assert.ok((await gql(ADD, { input: { kind: 'LINK', targetId: optionId, reason: 'r' } })).data.addOutboundLinkBlock.id);
    } finally {
      process.env.LINK_ID_HMAC_SECRET = SECRET;
    }
  });

  await t.test('DELETE then DELETE, and RESTORE on an active entry, give INVALID_STATE_TRANSITION; an unknown or malformed id is NOT_FOUND', async () => {
    asModerator();
    const { id } = (await gql(ADD, { input: { kind: 'HOST', host: 'transition.example.test', reason: 'r' } })).data.addOutboundLinkBlock;
    assert.strictEqual((await gql(DELETE, { id, action: 'RESTORE' })).errors?.[0]?.extensions?.code, 'INVALID_STATE_TRANSITION');
    assert.ok((await gql(DELETE, { id, action: 'DELETE' })).data.deleteOutboundLinkBlock.deletedAt);
    assert.strictEqual((await gql(DELETE, { id, action: 'DELETE' })).errors?.[0]?.extensions?.code, 'INVALID_STATE_TRANSITION');
    assert.strictEqual((await gql(DELETE, { id, action: 'RESTORE' })).data.deleteOutboundLinkBlock.deletedAt, null);
    for (const unknownId of ['11111111-1111-4111-8111-111111111111', 'not-a-uuid']) {
      assert.strictEqual((await gql(DELETE, { id: unknownId, action: 'DELETE' })).errors?.[0]?.extensions?.code, 'NOT_FOUND');
    }
  });

  await t.test('the list is newest first, hides deleted entries unless asked, and is capped by the lister', async () => {
    asModerator();
    const a = (await gql(ADD, { input: { kind: 'HOST', host: 'list-a.example.test', reason: 'r' } })).data.addOutboundLinkBlock;
    const b = (await gql(ADD, { input: { kind: 'HOST', host: 'list-b.example.test', reason: 'r' } })).data.addOutboundLinkBlock;
    // Order relative to each other only: `a` is made older than anything, `b` keeps its newer insert time (no absolute future date).
    await db.update(outboundLinkBlocks).set({ createdAt: new Date('2000-01-01T00:00:00Z') }).where(eq(outboundLinkBlocks.id, a.id));
    await gql(DELETE, { id: a.id, action: 'DELETE' });
    const active = (await gql(LIST)).data.outboundLinkBlocks.map((r: any) => r.id);
    assert.ok(active.includes(b.id));
    assert.ok(!active.includes(a.id));
    const all = (await gql(LIST, { d: true })).data.outboundLinkBlocks.map((r: any) => r.id);
    assert.ok(all.indexOf(b.id) < all.indexOf(a.id));
    assert.ok(all.includes(a.id));
  });

  await t.test('the input type has no user field and the kind enums line up with Postgres', () => {
    const input = schema.getType('AddOutboundLinkBlockInput') as GraphQLInputObjectType;
    assert.deepStrictEqual(Object.keys(input.getFields()).sort(), ['host', 'kind', 'reason', 'targetId']);
    const kind = schema.getType('OutboundLinkBlockKind') as GraphQLEnumType;
    assert.deepStrictEqual(kind.getValues().map((v) => v.name), [...outboundLinkBlockKindEnum.enumValues]);
  });
});
