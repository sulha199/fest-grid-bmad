import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType } from 'graphql';
import { eq, sql } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { parseEventLinkPublicId, parseOutboundLinkId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { resetLinkIdSecretLogForTests } from '../lib/outbound-links/event-link-hash.js';

// Story 12.4 (AC 7, 9, 11) -- `Event.links` as `EventLinkDescriptor` through `eventBySlug` and `events`, with the old `links { url label }` document.

const SECRET = 'test-only-fictitious-secret-0123456789';
const SUFFIX = `${Date.now()}-ol-desc`;
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
const yoga = createYoga({ schema, context: () => ({ user: null, clientIp: { address: null, source: 'none' } }) as any });

async function gql(query: string, variables: Record<string, unknown> = {}): Promise<any> {
  const response = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  return response.json();
}

test('Event.links descriptor', async (t) => {
  const links = [
    { url: 'https://www.forms.example.test/a?token=marker', label: 'Daftar di sini' },
    { url: 'http://tix.example.test/b' },
    { url: 'https://c.example.test/c', label: 'Hubungi 0812 3456 7890' },
    { url: 'https://d.example.test/d', label: 'see https://d.example.test' }
  ];
  const name = `descriptor ${SUFFIX}`;
  const [event] = await db.insert(events).values({ eventName: name, location: 'Test City', links }).returning();
  await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: '2099-06-01', eventEndDate: '2099-06-02' });
  const original = process.env.LINK_ID_HMAC_SECRET;
  process.env.LINK_ID_HMAC_SECRET = SECRET;
  t.after(async () => {
    if (original === undefined) delete process.env.LINK_ID_HMAC_SECRET;
    else process.env.LINK_ID_HMAC_SECRET = original;
    resetLinkIdSecretLogForTests();
    await db.delete(events).where(eq(events.id, event.id));
  });

  const BY_SLUG = `query($slug: String!){ eventBySlug(slug: $slug){ links { id label host url } } }`;
  const LIST = `query($name: JSON){ events(query: {field: "eventName", operator: "contains", value: $name}){ items { id links { id label host url } } } }`;

  await t.test('eventBySlug and events return id, safe label, host (no www.) and url null for every link, in order', async () => {
    const fromSlug = (await gql(BY_SLUG, { slug: event.slug })).data.eventBySlug.links;
    const fromList = (await gql(LIST, { name })).data.events.items[0].links;
    for (const result of [fromSlug, fromList]) {
      assert.strictEqual(result.length, 4);
      // Part C (C-AC2): every descriptor reads `url: null`, including a link whose stored URL is valid.
      assert.deepStrictEqual(result.map((l: any) => l.url), [null, null, null, null]);
      assert.deepStrictEqual(result.map((l: any) => l.host), ['forms.example.test', 'tix.example.test', 'c.example.test', 'd.example.test']);
      assert.deepStrictEqual(result.map((l: any) => l.label), ['Daftar di sini', null, null, null]);
      for (const link of result) {
        const parsed = parseOutboundLinkId(link.id);
        assert.strictEqual(parsed?.kind, 'event_link');
        assert.strictEqual(parseEventLinkPublicId(link.id)?.eventId, event.id);
      }
    }
    assert.deepStrictEqual(fromSlug, fromList);
  });

  await t.test('the old document links { url label } validates, needs no id or secret, and reads url null with the safe labels', async () => {
    delete process.env.LINK_ID_HMAC_SECRET;
    try {
      const result = await gql(`query($slug: String!){ eventBySlug(slug: $slug){ links { url label } } }`, { slug: event.slug });
      assert.strictEqual(result.errors, undefined);
      // Owner decision G3: the label is the safe label, so only a label holding a number or a link differs from the stored value.
      assert.deepStrictEqual(result.data.eventBySlug.links, [
        { url: null, label: 'Daftar di sini' },
        { url: null, label: null },
        { url: null, label: null },
        { url: null, label: null }
      ]);
      const urlOnly = await gql(`query($slug: String!){ eventBySlug(slug: $slug){ links { url } } }`, { slug: event.slug });
      assert.strictEqual(urlOnly.errors, undefined);
      assert.deepStrictEqual(urlOnly.data.eventBySlug.links, [{ url: null }, { url: null }, { url: null }, { url: null }]);
    } finally {
      process.env.LINK_ID_HMAC_SECRET = SECRET;
    }
  });

  await t.test('a missing or short secret fails the id field: links becomes null with an error; label, host and url still work without id', async () => {
    for (const value of [undefined, 'short']) {
      if (value === undefined) delete process.env.LINK_ID_HMAC_SECRET;
      else process.env.LINK_ID_HMAC_SECRET = value;
      try {
        const withId = await gql(BY_SLUG, { slug: event.slug });
        assert.strictEqual(withId.data.eventBySlug.links, null);
        assert.strictEqual(withId.errors[0].extensions.code, 'LINK_ID_UNAVAILABLE');
        const without = await gql(`query($slug: String!){ eventBySlug(slug: $slug){ links { label host url } } }`, { slug: event.slug });
        assert.strictEqual(without.errors, undefined);
        assert.strictEqual(without.data.eventBySlug.links.length, 4);
        // The error never carries a destination.
        assert.doesNotMatch(JSON.stringify(withId), /example\.test\/|marker/);
      } finally {
        process.env.LINK_ID_HMAC_SECRET = SECRET;
      }
    }
  });

  await t.test('a double-encoded stored value gives the same ids as the array form', async () => {
    const before = (await gql(BY_SLUG, { slug: event.slug })).data.eventBySlug.links.map((l: any) => l.id);
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify(links)}::text) where id = ${event.id}`);
    const afterLinks = (await gql(BY_SLUG, { slug: event.slug })).data.eventBySlug.links;
    assert.deepStrictEqual(afterLinks.map((l: any) => l.id), before);
    assert.deepStrictEqual(afterLinks.map((l: any) => l.url), [null, null, null, null]);
  });

  await t.test('a valid https link over 2000 bytes still reads url null, with id and host', async () => {
    const long = `https://long.example.test/${'a'.repeat(2100)}`;
    const [big] = await db.insert(events).values({ eventName: `long ${SUFFIX}`, location: 'Test City', links: [{ url: long, label: 'Panjang' }] }).returning();
    try {
      const result = await gql(BY_SLUG, { slug: big.slug });
      assert.strictEqual(result.errors, undefined);
      assert.deepStrictEqual(result.data.eventBySlug.links.map((l: any) => [l.url, l.host, l.label]), [[null, 'long.example.test', 'Panjang']]);
      assert.strictEqual(parseOutboundLinkId(result.data.eventBySlug.links[0].id)?.kind, 'event_link');
    } finally {
      await db.delete(events).where(eq(events.id, big.id));
    }
  });

  await t.test('the response never carries the path, query token or full URL, only the host (with and without the secret)', async () => {
    const bodies: string[] = [JSON.stringify(await gql(BY_SLUG, { slug: event.slug })), JSON.stringify(await gql(LIST, { name }))];
    delete process.env.LINK_ID_HMAC_SECRET;
    try {
      bodies.push(JSON.stringify(await gql(BY_SLUG, { slug: event.slug })));
      bodies.push(JSON.stringify(await gql(`query($slug: String!){ eventBySlug(slug: $slug){ links { url label host } } }`, { slug: event.slug })));
    } finally {
      process.env.LINK_ID_HMAC_SECRET = SECRET;
    }
    for (const body of bodies) {
      assert.doesNotMatch(body, /marker|token=|https?:\/\//);
      assert.doesNotMatch(body, /\/a\?|\/b"|\/c"|\/d"/);
    }
    assert.match(bodies[0], /forms\.example\.test/);
  });

  await t.test('an event with no links gives null or an empty list, not an error', async () => {
    const [bare] = await db.insert(events).values({ eventName: `bare ${SUFFIX}`, location: 'Test City' }).returning();
    try {
      const result = await gql(BY_SLUG, { slug: bare.slug });
      assert.strictEqual(result.errors, undefined);
      assert.deepStrictEqual(result.data.eventBySlug.links ?? [], []);
    } finally {
      await db.delete(events).where(eq(events.id, bare.id));
    }
  });

  await t.test('the shared EventLink type keeps url and label, and ProposedEventCorrectionData.links is still [EventLink!]', () => {
    const eventLink = schema.getType('EventLink') as GraphQLObjectType;
    assert.deepStrictEqual(Object.keys(eventLink.getFields()).sort(), ['label', 'url']);
    assert.strictEqual(String(eventLink.getFields().url.type), 'String!');
    const proposed = schema.getType('ProposedEventCorrectionData') as GraphQLObjectType;
    assert.match(String(proposed.getFields().links.type), /^\[EventLink!\]/);
    const descriptor = schema.getType('EventLinkDescriptor') as GraphQLObjectType;
    assert.deepStrictEqual(Object.keys(descriptor.getFields()).sort(), ['host', 'id', 'label', 'url']);
    // Part C (C-AC1): only `url` became nullable.
    assert.strictEqual(String(descriptor.getFields().url.type), 'String');
    assert.strictEqual(String(descriptor.getFields().id.type), 'ID!');
    assert.strictEqual(String(descriptor.getFields().label.type), 'String');
    assert.strictEqual(String(descriptor.getFields().host.type), 'String');
    assert.strictEqual(descriptor.getFields().url.deprecationReason, undefined);
    const preview = schema.getType('ReextractionPreviewLink') as GraphQLObjectType;
    assert.strictEqual(String(preview.getFields().url.type), 'String!');
    assert.strictEqual(String((schema.getType('Event') as GraphQLObjectType).getFields().links.type), '[EventLinkDescriptor!]');
  });
});
