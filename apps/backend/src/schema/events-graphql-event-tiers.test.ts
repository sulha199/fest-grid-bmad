import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { GraphQLEnumType, GraphQLObjectType } from 'graphql';
import { createSchema, createYoga } from 'graphql-yoga';
import { inArray, like } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import { EVENT_TIER_AUDIENCES, EVENT_TIER_KINDS, resolveTodayISO, type EventTier } from '@festgrid/domain';

/**
 * Story 12.6 Part B (AC 15, owner gate 2026-12-24): `Event.eventTiers` and `Event.fromPrice`, on real Postgres. Tiers come from the stored jsonb
 * (an array, or a jsonb string, BUG-063); `fromPrice` is the display rule (every audience except VENDOR and SPONSOR, ended tiers skipped, free
 * never sets it); `coreEventName` is never a field; the two fields add no query per row.
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const sdl = `${typeDefs}\n type Query { health: Boolean }`;
const schema = createSchema({ typeDefs: sdl, resolvers: resolvers as any });
const yoga = createYoga({ schema, context: () => ({ user: null, now: new Date(), clientIp: { address: null, source: 'none' } }) as any });

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const result = await response.json();
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data as T;
}

const PREFIX = 'graphql-event-tiers ';
const FAR_PAST = '2001-01-01';
const FAR_FUTURE = '2099-12-31';

const TIERS: EventTier[] = [
  { label: 'Umum', kind: 'VARIANT', audience: 'PUBLIC', price: 150000, lowConfidence: false },
  { label: 'Pelajar', kind: 'VARIANT', audience: 'STUDENT', price: 90000, conditions: 'Bawa kartu pelajar', startDate: '2090-01-01', endDate: FAR_FUTURE, lowConfidence: true },
  { label: 'Early bird', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 40000, endDate: FAR_PAST, lowConfidence: false },
  { label: 'Anak', kind: 'VARIANT', audience: 'CHILD', price: 0, lowConfidence: false },
  { label: 'Booth vendor', kind: 'VARIANT', audience: 'VENDOR', price: 10000, lowConfidence: false },
  { label: 'Paket sponsor', kind: 'OTHER', audience: 'SPONSOR', lowConfidence: false },
];

test('the schema enums equal the domain lists, and no internal matching input is a field', () => {
  const built = schema;
  const kinds = built.getType('EventTierKind') as GraphQLEnumType;
  const audiences = built.getType('EventTierAudience') as GraphQLEnumType;
  assert.deepStrictEqual(kinds.getValues().map((v) => v.name), [...EVENT_TIER_KINDS]);
  assert.deepStrictEqual(audiences.getValues().map((v) => v.name), [...EVENT_TIER_AUDIENCES]);
  const tierFields = Object.keys((built.getType('EventTier') as GraphQLObjectType).getFields());
  assert.deepStrictEqual(tierFields, ['label', 'kind', 'audience', 'conditions', 'price', 'startDate', 'endDate', 'lowConfidence']);
  const eventFields = Object.keys((built.getType('Event') as GraphQLObjectType).getFields());
  for (const name of ['coreEventName', 'core_event_name', 'activityType', 'registrationAudience', 'participationMode']) {
    assert.ok(!eventFields.includes(name), `Event must not expose ${name}`);
    assert.ok(!tierFields.includes(name), `EventTier must not expose ${name}`);
  }
  assert.ok(eventFields.includes('eventTiers') && eventFields.includes('fromPrice'));
});

test('Event.eventTiers and Event.fromPrice (Story 12.6 Part B)', async (t) => {
  const createdIds: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  t.after(async () => {
    if (createdIds.length > 0) await db.delete(events).where(inArray(events.id, createdIds));
  });

  async function createEvent(name: string, eventTiers: unknown, timezone?: { zone: string; status: 'RESOLVED' | 'NEEDS_CLARIFICATION' }) {
    const [event] = await db
      .insert(events)
      .values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false, types: ['PERFORMANCE'], eventTiers: eventTiers as EventTier[] })
      .returning();
    createdIds.push(event.id);
    await db.insert(schedules).values({
      eventId: event.id,
      isMainSchedule: true,
      eventStartDate: '2099-06-01',
      ...(timezone ? { timezone: timezone.zone, timezoneStatus: timezone.status } : {}),
    });
    return event;
  }

  type Row = { eventTiers: EventTier[]; fromPrice: number | null };
  const detail = (slug: string) =>
    gql<{ eventBySlug: Row }>(
      `query($slug: String!) { eventBySlug(slug: $slug) { eventTiers { label kind audience conditions price startDate endDate lowConfidence } fromPrice } }`,
      { slug },
    ).then((d) => d.eventBySlug);

  await t.test('a stored array: every tier is served (VENDOR and SPONSOR included); fromPrice skips them, the ended tier and the free one', async () => {
    const e = await createEvent('array', TIERS);
    const row = await detail(e.slug);
    assert.deepStrictEqual(row.eventTiers.map((tier) => tier.label), TIERS.map((tier) => tier.label));
    const student = row.eventTiers.find((tier) => tier.label === 'Pelajar');
    assert.deepStrictEqual(student, { label: 'Pelajar', kind: 'VARIANT', audience: 'STUDENT', conditions: 'Bawa kartu pelajar', price: 90000, startDate: '2090-01-01', endDate: FAR_FUTURE, lowConfidence: true });
    assert.strictEqual(row.eventTiers.find((tier) => tier.label === 'Paket sponsor')?.price, null);
    // 40000 ended, 10000 is VENDOR, 0 is free: the lowest counted is the student tier (90000), under the public 150000.
    assert.strictEqual(row.fromPrice, 90000);
  });

  await t.test('a jsonb STRING holding the array reads the same (BUG-063)', async () => {
    const e = await createEvent('string', JSON.stringify(TIERS));
    const row = await detail(e.slug);
    assert.strictEqual(row.eventTiers.length, TIERS.length);
    assert.strictEqual(row.fromPrice, 90000);
  });

  await t.test('unhappy paths: null, garbage and unusable items give an empty list and a null price', async () => {
    for (const [name, stored] of [['null', null], ['garbage', 'not json'], ['object', { label: 'x' }], ['bad items', [1, null, { label: '' }]]] as const) {
      const e = await createEvent(name, stored);
      const row = await detail(e.slug);
      assert.deepStrictEqual(row.eventTiers, [], name);
      assert.strictEqual(row.fromPrice, null, name);
    }
    const onlyExcluded = await createEvent('only vendor', [{ label: 'Booth', kind: 'VARIANT', audience: 'VENDOR', price: 5000, lowConfidence: false }]);
    assert.strictEqual((await detail(onlyExcluded.slug)).fromPrice, null);
  });

  await t.test('fromPrice alone selects what it needs, and eventTiers alone works too', async () => {
    const e = await createEvent('alone', TIERS);
    const priceOnly = await gql<{ eventBySlug: { fromPrice: number } }>(`query($slug: String!) { eventBySlug(slug: $slug) { fromPrice } }`, { slug: e.slug });
    assert.strictEqual(priceOnly.eventBySlug.fromPrice, 90000);
    const tiersOnly = await gql<{ eventBySlug: { eventTiers: Array<{ label: string }> } }>(`query($slug: String!) { eventBySlug(slug: $slug) { eventTiers { label } } }`, { slug: e.slug });
    assert.strictEqual(tiersOnly.eventBySlug.eventTiers.length, TIERS.length);
  });

  await t.test('a tier that ends today in the event timezone still counts, one that ended yesterday does not', async () => {
    // The clock is read inside the resolver, so the test brackets the call and retries if the day changed in between (midnight).
    const zone = 'Pacific/Kiritimati';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = resolveTodayISO(new Date(), zone);
      const yesterday = new Date(`${before}T00:00:00.000Z`);
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      const yesterdayISO = yesterday.toISOString().slice(0, 10);
      const e = await createEvent(`today ${attempt}`, [
        { label: 'Hari ini', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 20000, endDate: before, lowConfidence: false },
        { label: 'Kemarin', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 10000, endDate: yesterdayISO, lowConfidence: false },
        { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
      ], { zone, status: 'RESOLVED' });
      const row = await detail(e.slug);
      if (resolveTodayISO(new Date(), zone) !== before) continue;
      assert.strictEqual(row.fromPrice, 20000);
      return;
    }
    assert.fail('the day changed on every attempt');
  });

  await t.test('an unresolved timezone is not trusted: the default zone is used', async () => {
    const todayJakarta = resolveTodayISO(new Date(), 'Asia/Jakarta');
    const e = await createEvent('unresolved zone', [
      { label: 'Hari ini', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 20000, endDate: todayJakarta, lowConfidence: false },
      { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    ], { zone: 'Pacific/Kiritimati', status: 'NEEDS_CLARIFICATION' });
    const row = await detail(e.slug);
    if (resolveTodayISO(new Date(), 'Asia/Jakarta') === todayJakarta) assert.strictEqual(row.fromPrice, 20000);
  });

  await t.test('no extra query per row: the two fields add no SELECT to the list, the event and the detail reads', async () => {
    const e1 = await createEvent('list 1', TIERS);
    await createEvent('list 2', TIERS);
    async function countSelects(run: () => Promise<unknown>): Promise<number> {
      const original = db.select.bind(db);
      let selects = 0;
      (db as unknown as { select: unknown }).select = ((...args: unknown[]) => {
        selects += 1;
        return (original as (...a: unknown[]) => unknown)(...args);
      }) as typeof db.select;
      try {
        await run();
      } finally {
        (db as unknown as { select: unknown }).select = original;
      }
      return selects;
    }
    const cases: Array<{ name: string; query: (fields: string) => string; variables: Record<string, unknown> }> = [
      { name: 'events', query: (f) => `query { events(limit: 50) { items { id ${f} } } }`, variables: {} },
      { name: 'event', query: (f) => `query($id: ID!) { event(id: $id) { id ${f} } }`, variables: { id: e1.id } },
      { name: 'eventBySlug', query: (f) => `query($slug: String!) { eventBySlug(slug: $slug) { id ${f} } }`, variables: { slug: e1.slug } },
    ];
    for (const c of cases) {
      const without = await countSelects(() => gql(c.query(''), c.variables));
      const withBoth = await countSelects(() => gql(c.query('eventTiers { label } fromPrice'), c.variables));
      assert.strictEqual(withBoth, without, `${c.name}: eventTiers and fromPrice are read in the parent row select`);
    }
  });
});
