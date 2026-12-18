import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray, like } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';
import { readHighlightEntriesForEvents } from '../lib/events/read-highlight-items.js';

/**
 * Story 11.13 (AC 17): the additive GraphQL fields `Schedule.stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy` and
 * `Event.highlight`, `Event.highlightItems`, on real Postgres. `highlightItems` comes from ONE batched read for the page, only when requested.
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
const yoga = createYoga({ schema, context: () => ({ user: null, now: new Date('2094-01-01T00:00:00.000Z'), clientIp: { address: null, source: 'none' } }) as any });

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

const PREFIX = 'graphql-display-fields ';

test('GraphQL display and highlight fields (Story 11.13)', async (t) => {
  const createdIds: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  t.after(async () => {
    if (createdIds.length > 0) await db.delete(events).where(inArray(events.id, createdIds));
  });

  async function createEvent(name: string, performers: string[], start = '2094-02-10') {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false, types: ['PERFORMANCE'] }).returning();
    createdIds.push(event.id);
    await db.insert(schedules).values([
      { eventId: event.id, isMainSchedule: false, eventStartDate: '2094-01-05', eventEndDate: '2094-01-20', stage: 'registration', title: 'Pendaftaran' },
      { eventId: event.id, isMainSchedule: false, eventStartDate: start, stage: 'event', title: 'Konser', performers },
    ]);
    await refreshEventDerivedFields(db, event.id);
    return event;
  }

  await t.test('the schedule fields read back as stored: stage enum, flags, display dates, dummy flag', async () => {
    const e = await createEvent('fields', ['Band A', 'Band B']);
    const data = await gql<{ event: { highlight: string | null; highlightItems: string[]; schedules: Array<{ stage: string; isDisplay: boolean; displayStartDate: string | null; displayEndDate: string | null; displayIsDummy: boolean; isMainSchedule: boolean; eventStartDate: string }> } }>(
      `query($id: ID!) { event(id: $id) { highlight highlightItems schedules { stage isDisplay displayStartDate displayEndDate displayIsDummy isMainSchedule eventStartDate } } }`,
      { id: e.id }
    );
    const byStage = new Map(data.event.schedules.map((s) => [s.stage, s]));
    assert.deepStrictEqual(
      [byStage.get('event')?.isDisplay, byStage.get('event')?.displayStartDate, byStage.get('event')?.displayIsDummy, byStage.get('event')?.isMainSchedule],
      [true, '2094-02-10', false, true]
    );
    assert.deepStrictEqual(
      [byStage.get('registration')?.isDisplay, byStage.get('registration')?.displayStartDate, byStage.get('registration')?.displayIsDummy],
      [false, null, false]
    );
    assert.strictEqual(data.event.highlight, 'Penampil (2): Band A, Band B');
    assert.deepStrictEqual(data.event.highlightItems, ['Penampil (2): Band A, Band B']);
  });

  await t.test('eventBySlug returns the same fields; a list that does not request highlightItems issues no highlight read', async () => {
    const e = await createEvent('slug', ['Band C']);
    const bySlug = await gql<{ eventBySlug: { highlight: string; highlightItems: string[] } }>(
      `query($slug: String!) { eventBySlug(slug: $slug) { highlight highlightItems } }`,
      { slug: e.slug }
    );
    assert.strictEqual(bySlug.eventBySlug.highlight, 'Penampil: Band C');
    assert.deepStrictEqual(bySlug.eventBySlug.highlightItems, ['Penampil: Band C']);

    const list = await gql<{ events: { items: Array<{ id: string; highlight: string | null }> } }>(`query { events(limit: 1000) { items { id highlight } } }`);
    assert.strictEqual(list.events.items.find((i) => i.id === e.id)?.highlight, 'Penampil: Band C');
    const withItems = await gql<{ events: { items: Array<{ id: string; highlightItems: string[] }> } }>(`query { events(limit: 1000) { items { id highlightItems } } }`);
    assert.deepStrictEqual(withItems.events.items.find((i) => i.id === e.id)?.highlightItems, ['Penampil: Band C']);
  });

  await t.test('no N+1: the detail list of a page of ten events costs two queries, and none when empty', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) ids.push((await createEvent(`page ${i}`, [`Band ${i}`])).id);
    const original = db.select.bind(db);
    let selects = 0;
    (db as unknown as { select: unknown }).select = ((...args: unknown[]) => {
      selects += 1;
      return (original as (...a: unknown[]) => unknown)(...args);
    }) as typeof db.select;
    try {
      const map = await readHighlightEntriesForEvents(ids);
      assert.strictEqual(map.size, 10);
      assert.strictEqual(selects, 2);
      selects = 0;
      assert.strictEqual((await readHighlightEntriesForEvents([])).size, 0);
      assert.strictEqual(selects, 0);
    } finally {
      (db as unknown as { select: unknown }).select = original;
    }
  });

  await t.test('the real resolvers (events, event, eventBySlug) issue the batched highlight read only when highlightItems is selected', async () => {
    const e = await createEvent('query-count', ['Band Q']);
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
    const cases: Array<{ name: string; query: (field: string) => string; variables: Record<string, unknown> }> = [
      { name: 'events', query: (f) => `query { events(limit: 5) { items { id highlight ${f} } } }`, variables: {} },
      { name: 'event', query: (f) => `query($id: ID!) { event(id: $id) { id highlight ${f} } }`, variables: { id: e.id } },
      { name: 'eventBySlug', query: (f) => `query($slug: String!) { eventBySlug(slug: $slug) { id highlight ${f} } }`, variables: { slug: e.slug } },
    ];
    for (const c of cases) {
      const without = await countSelects(() => gql(c.query(''), c.variables));
      const withItems = await countSelects(() => gql(c.query('highlightItems'), c.variables));
      // The batched read is exactly two SELECTs (the events' facts, the schedules): nothing without the field, never one per row.
      assert.strictEqual(withItems - without, 2, `${c.name}: highlightItems adds exactly the two batched reads`);
      // Story 11.25 (Task 12): highlightEntries is served by the same read, alone or together with highlightItems.
      const withEntries = await countSelects(() => gql(c.query('highlightEntries { kind text }'), c.variables));
      assert.strictEqual(withEntries - without, 2, `${c.name}: highlightEntries adds exactly the two batched reads`);
      const withBoth = await countSelects(() => gql(c.query('highlightItems highlightEntries { kind text }'), c.variables));
      assert.strictEqual(withBoth - without, 2, `${c.name}: both fields share one batched read`);
    }
  });

  await t.test('highlightEntries carries the kind of each item and its texts equal highlightItems (Story 11.25, decision HA)', async () => {
    const e = await createEvent('entries', ['Band E']);
    const data = await gql<{ event: { highlightItems: string[]; highlightEntries: Array<{ kind: string; text: string }> } }>(
      `query($id: ID!) { event(id: $id) { highlightItems highlightEntries { kind text } } }`,
      { id: e.id }
    );
    assert.deepStrictEqual(data.event.highlightEntries, [{ kind: 'PERFORMERS', text: 'Penampil: Band E' }]);
    assert.deepStrictEqual(data.event.highlightEntries.map((x) => x.text), data.event.highlightItems);
    const alone = await gql<{ eventBySlug: { highlightEntries: Array<{ kind: string; text: string }> } }>(
      `query($slug: String!) { eventBySlug(slug: $slug) { highlightEntries { kind text } } }`,
      { slug: e.slug }
    );
    assert.deepStrictEqual(alone.eventBySlug.highlightEntries, [{ kind: 'PERFORMERS', text: 'Penampil: Band E' }]);
  });

  await t.test('an event without schedules has an empty detail list, never null', async () => {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}empty`, location: 'Test City', hasPrivateContact: false }).returning();
    createdIds.push(event.id);
    const data = await gql<{ event: { highlight: string | null; highlightItems: string[] } }>(`query($id: ID!) { event(id: $id) { highlight highlightItems } }`, { id: event.id });
    assert.strictEqual(data.event.highlight, null);
    assert.deepStrictEqual(data.event.highlightItems, []);
    const entries = await gql<{ event: { highlightEntries: unknown[] } }>(`query($id: ID!) { event(id: $id) { highlightEntries { kind text } } }`, { id: event.id });
    assert.deepStrictEqual(entries.event.highlightEntries, []);
    assert.strictEqual((await db.select({ id: events.id }).from(events).where(eq(events.id, event.id))).length, 1);
  });
});
