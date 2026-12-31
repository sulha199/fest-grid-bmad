import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { GraphQLEnumType, GraphQLObjectType } from 'graphql';
import { createSchema, createYoga } from 'graphql-yoga';
import { inArray, like } from 'drizzle-orm';
import { resolvers, toServedEventTiers, resolveFromPriceToday } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import { EVENT_TIER_AUDIENCES, EVENT_TIER_KINDS, resolveTodayISO, type EventTier } from '@festgrid/domain';
import { readResolverSources } from '../lib/test-support/resolver-source.js';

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
// `now` is pinned per test (the resolver reads it through `resolveRequestNow`, honoured under NODE_ENV=test; testing.md, Time in Tests).
let contextNow = new Date('2026-06-15T12:00:00.000Z');
const yoga = createYoga({ schema, context: () => ({ user: null, now: contextNow, clientIp: { address: null, source: 'none' } }) as any });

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

  type ExtraSchedule = { zone: string; isMain?: boolean; stage?: 'event' | 'registration'; isDisplay?: boolean; start: string };
  async function createEvent(name: string, eventTiers: unknown, timezone?: { zone: string; status: 'RESOLVED' | 'NEEDS_CLARIFICATION'; stage?: 'event' | 'registration' }, extra: ExtraSchedule[] = []) {
    const [event] = await db
      .insert(events)
      .values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false, types: ['PERFORMANCE'], eventTiers: eventTiers as EventTier[] })
      .returning();
    createdIds.push(event.id);
    await db.insert(schedules).values({
      eventId: event.id,
      isMainSchedule: true,
      eventStartDate: '2099-06-01',
      ...(timezone ? { timezone: timezone.zone, timezoneStatus: timezone.status, stage: timezone.stage ?? 'event' } : {}),
    });
    for (const other of extra) {
      await db.insert(schedules).values({
        eventId: event.id,
        isMainSchedule: other.isMain ?? false,
        stage: other.stage ?? 'event',
        isDisplay: other.isDisplay ?? true,
        eventStartDate: other.start,
        timezone: other.zone,
        timezoneStatus: 'RESOLVED',
      });
    }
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
    const zone = 'Pacific/Kiritimati';
    contextNow = new Date('2026-06-15T12:00:00.000Z');
    const today = resolveTodayISO(contextNow, zone);
    const yesterday = new Date(`${today}T00:00:00.000Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const e = await createEvent('today', [
      { label: 'Hari ini', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 20000, endDate: today, lowConfidence: false },
      { label: 'Kemarin', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 10000, endDate: yesterday.toISOString().slice(0, 10), lowConfidence: false },
      { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    ], { zone, status: 'RESOLVED' });
    assert.strictEqual((await detail(e.slug)).fromPrice, 20000);
  });

  await t.test('an unresolved timezone is not trusted: the default zone is used', async () => {
    contextNow = new Date('2026-06-15T12:00:00.000Z');
    const todayJakarta = resolveTodayISO(contextNow, 'Asia/Jakarta');
    const e = await createEvent('unresolved zone', [
      { label: 'Hari ini', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 20000, endDate: todayJakarta, lowConfidence: false },
      { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    ], { zone: 'Pacific/Kiritimati', status: 'NEEDS_CLARIFICATION' });
    assert.strictEqual((await detail(e.slug)).fromPrice, 20000);
  });

  await t.test('the timezone comes from the first usable zone: an empty zone is skipped, and the event stage beats an auxiliary one', async () => {
    // Pacific/Kiritimati (UTC+14) is always a calendar day ahead of Pacific/Pago_Pago (UTC-11): a tier that ended on the Pago day is over in Kiritimati.
    contextNow = new Date('2026-06-15T12:00:00.000Z');
    const pagoToday = resolveTodayISO(contextNow, 'Pacific/Pago_Pago');
    const tiers = [
      { label: 'Berakhir di Pago', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 10000, endDate: pagoToday, lowConfidence: false },
      { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    ];
    // (a) the main schedule has an empty zone; the next one is Kiritimati. (b) the main schedule is a registration stage in Pago Pago, the event stage is Kiritimati.
    const empty = await createEvent('zone empty', tiers, { zone: '', status: 'RESOLVED' }, [{ zone: 'Pacific/Kiritimati', start: '2099-06-02' }]);
    const aux = await createEvent('zone aux', tiers, { zone: 'Pacific/Pago_Pago', status: 'RESOLVED', stage: 'registration' }, [{ zone: 'Pacific/Kiritimati', start: '2099-06-03' }]);
    assert.strictEqual((await detail(empty.slug)).fromPrice, 50000, 'an empty zone is skipped for the next usable one');
    assert.strictEqual((await detail(aux.slug)).fromPrice, 50000, 'the event stage beats a registration-stage main schedule');
  });

  await t.test('an aliased fromPrice still selects its dependencies (the alias is not the field)', async () => {
    const e = await createEvent('alias', TIERS);
    const data = await gql<{ eventBySlug: { cheapest: number } }>(`query($slug: String!) { eventBySlug(slug: $slug) { cheapest: fromPrice } }`, { slug: e.slug });
    assert.strictEqual(data.eventBySlug.cheapest, 90000);
  });

  await t.test('values come through the flat list, the windowed list and event(id), not only eventBySlug', async () => {
    const e = await createEvent('values', TIERS);
    const wanted = (items: Array<{ id: string; eventTiers: unknown[]; fromPrice: number | null }>) => items.find((item) => item.id === e.id);
    const flat = await gql<{ events: { items: Array<{ id: string; eventTiers: unknown[]; fromPrice: number | null }> } }>(
      `query { events(limit: 500) { items { id eventTiers { label } fromPrice } } }`,
    );
    const flatRow = wanted(flat.events.items);
    assert.ok(flatRow, 'the created event is in the flat list');
    assert.strictEqual(flatRow.eventTiers.length, TIERS.length);
    assert.strictEqual(flatRow.fromPrice, 90000);
    const windowed = await gql<{ events: { items: Array<{ id: string; eventTiers: unknown[]; fromPrice: number | null }> } }>(
      `query { events(limit: 500, perDayLimit: 500) { items { id eventTiers { label } fromPrice } } }`,
    );
    const windowedRow = wanted(windowed.events.items);
    assert.ok(windowedRow, 'the created event is in the windowed list');
    assert.strictEqual(windowedRow.eventTiers.length, TIERS.length);
    assert.strictEqual(windowedRow.fromPrice, 90000);
    const single = await gql<{ event: { eventTiers: unknown[]; fromPrice: number | null } }>(
      `query($id: ID!) { event(id: $id) { eventTiers { label } fromPrice } }`,
      { id: e.id },
    );
    assert.strictEqual(single.event.eventTiers.length, TIERS.length);
    assert.strictEqual(single.event.fromPrice, 90000);
  });

  await t.test('a price GraphQL Int cannot carry does not null the list: it is served as no price and never sets fromPrice', async () => {
    const e = await createEvent('bad prices', [
      { label: 'Pecahan', kind: 'VARIANT', audience: 'PUBLIC', price: 12.5, lowConfidence: false },
      { label: 'Raksasa', kind: 'VARIANT', audience: 'PUBLIC', price: 3000000000, lowConfidence: false },
      { label: 'Biasa', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    ]);
    const row = await detail(e.slug);
    assert.deepStrictEqual(row.eventTiers.map((tier) => [tier.label, tier.price]), [['Pecahan', null], ['Raksasa', null], ['Biasa', 50000]]);
    assert.strictEqual(row.fromPrice, 50000);
  });

  await t.test('toServedEventTiers drops a price outside the Int range and keeps the rest', () => {
    const served = toServedEventTiers([
      { label: 'a', kind: 'VARIANT', audience: 'PUBLIC', price: 2147483647 },
      { label: 'b', kind: 'VARIANT', audience: 'PUBLIC', price: 2147483648 },
      { label: 'c', kind: 'VARIANT', audience: 'PUBLIC', price: 0.5 },
    ]);
    assert.deepStrictEqual(served.map((tier) => tier.price), [2147483647, undefined, undefined]);
  });

  await t.test('resolveFromPriceToday: an empty, invalid or missing stored zone uses the default zone, not the UTC date', () => {
    // 20:00 UTC on 1 June is already 2 June in Jakarta (UTC+7) and still 1 June in UTC.
    const now = new Date('2026-06-01T20:00:00.000Z');
    for (const zone of ['', 'Not/AZone', null, undefined, 42]) assert.strictEqual(resolveFromPriceToday(now, zone), '2026-06-02', String(zone));
    assert.strictEqual(resolveFromPriceToday(now, 'UTC'), '2026-06-01');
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

test('every events select in the resolvers carries the fromPrice dependencies (Report.event, restoreEvent, undoEventMerge and the batched path included)', () => {
  const source = readResolverSources();
  const calls = [...source.matchAll(/buildOptimizedDrizzleSelect\(\s*events\b/g)];
  assert.ok(calls.length >= 6, `expected the events selects to be found, got ${calls.length}`);
  for (const call of calls) {
    const start = (call.index ?? 0) + call[0].length;
    // The arguments of THIS call: from its opening parenthesis to the matching closing one (a later call cannot satisfy it).
    let depth = 1;
    let end = start;
    for (; end < source.length && depth > 0; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')') depth -= 1;
    }
    const args = source.slice(start, end);
    assert.ok(/EVENT_SELECT_OPTIONS|dependencies:\s*EVENT_FIELD_DEPENDENCIES/.test(args), `an events select without the field dependencies at offset ${call.index}: eventTiers and fromPrice would silently be empty there`);
  }
});
