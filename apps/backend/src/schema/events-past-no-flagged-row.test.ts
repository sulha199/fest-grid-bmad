import test from 'node:test';
import * as assert from 'node:assert';
import crypto from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray, like } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules, users, userSettings, favorites } from '@festgrid/database';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';

/**
 * Story 11.13, code review finding D1 (owner decision 2026-12-13). An event with NO flagged (`is_display`) row (vendor-only registration, or
 * every row blocked) is judged past by the dates of ALL its rows, as before the story: not past before its last row ends, past after.
 * An event with a flagged row is unchanged (judged by the flagged rows only). The default list keeps hiding the event with no flagged row.
 * `Event.isExpiredForCurrentUser` and the Archive's `isPastEvent` (`includeMyArchived`) are read; both are one definition. Fixtures live in
 * 2094, prefixed and deleted at the end (row-count ratchet). Every title is made up.
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

let mockUser: { userId: string; role: string } | null = null;
let mockNow: Date = new Date('2094-03-10T12:00:00.000Z');
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow, clientIp: { address: null, source: 'none' } }) as any });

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

const PREFIX = 'past-no-flagged ';
const createdEventIds: string[] = [];
const userId = crypto.randomUUID();

async function createEvent(name: string, rows: { start: string; end: string; stage: 'registration' | 'event'; title: string }[]): Promise<string> {
  const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false }).returning();
  createdEventIds.push(event.id);
  await db.insert(schedules).values(
    rows.map((row) => ({
      eventId: event.id,
      isMainSchedule: false,
      eventStartDate: row.start,
      eventEndDate: row.end,
      title: row.title,
      stage: row.stage,
    }))
  );
  await refreshEventDerivedFields(db, event.id);
  return event.id;
}

async function isExpired(eventId: string, at: string): Promise<boolean> {
  mockUser = { userId, role: 'user' };
  mockNow = new Date(at);
  const data = await gql<{ event: { isExpiredForCurrentUser: boolean } }>(`query($id: ID!) { event(id: $id) { isExpiredForCurrentUser } }`, { id: eventId });
  return data.event.isExpiredForCurrentUser;
}

async function listed(at: string, archived: boolean): Promise<Set<string>> {
  mockUser = { userId, role: 'user' };
  mockNow = new Date(at);
  const data = await gql<{ events: { items: { id: string }[] } }>(
    `query($archived: Boolean) { events(limit: 1000, includeMyArchived: $archived) { items { id } } }`,
    { archived }
  );
  return new Set(data.events.items.map((item) => item.id));
}

const BEFORE = '2094-03-10T12:00:00.000Z';
const DURING = '2094-03-15T12:00:00.000Z'; // between the two rows
const AFTER = '2094-03-30T12:00:00.000Z';

test('past flags for an event with no flagged row fall back to all rows (D1)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.insert(users).values({ id: userId, email: `past-no-flagged-${userId}@example.com`, role: 'user' });
  t.after(async () => {
    mockUser = null;
    await db.delete(favorites).where(eq(favorites.userId, userId));
    if (createdEventIds.length > 0) await db.delete(events).where(inArray(events.id, createdEventIds));
    await db.delete(userSettings).where(eq(userSettings.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  });

  const vendorOnly = await createEvent('vendor only', [
    { start: '2094-03-12', end: '2094-03-12', stage: 'registration', title: 'Pendaftaran tenant' },
    { start: '2094-03-20', end: '2094-03-20', stage: 'registration', title: 'Daftar booth UMKM' },
  ]);
  const allBlocked = await createEvent('all blocked', [
    { start: '2094-03-25', end: '2094-03-25', stage: 'registration', title: 'Open recruitment sponsor' },
    { start: '2094-03-26', end: '2094-03-26', stage: 'registration', title: 'Pendaftaran vendor bazaar' },
  ]);
  const flagged = await createEvent('flagged', [{ start: '2094-03-12', end: '2094-03-12', stage: 'event', title: 'Main show' }]);
  await db.insert(favorites).values([vendorOnly, allBlocked, flagged].map((eventId) => ({ userId, eventId })));

  await t.test('the fixtures are as described: no flagged row for the first two, one for the third', async () => {
    for (const id of [vendorOnly, allBlocked]) {
      assert.deepStrictEqual((await db.select().from(schedules).where(eq(schedules.eventId, id))).map((r) => r.isDisplay), [false, false]);
    }
    assert.deepStrictEqual((await db.select().from(schedules).where(eq(schedules.eventId, flagged))).map((r) => r.isDisplay), [true]);
  });

  await t.test('isExpiredForCurrentUser: not expired before and between the rows, expired after the last one', async () => {
    assert.strictEqual(await isExpired(vendorOnly, BEFORE), false, 'before');
    assert.strictEqual(await isExpired(vendorOnly, DURING), false, 'after the first row, before the last');
    assert.strictEqual(await isExpired(vendorOnly, AFTER), true, 'after the last row');
    assert.strictEqual(await isExpired(allBlocked, BEFORE), false, 'all rows blocked, before');
    assert.strictEqual(await isExpired(allBlocked, '2094-03-26T12:00:00.000Z'), false, 'all rows blocked, on the last day');
    assert.strictEqual(await isExpired(allBlocked, AFTER), true, 'all rows blocked, after');
  });

  await t.test('an event with a flagged row is unchanged: judged by the flagged rows only', async () => {
    assert.strictEqual(await isExpired(flagged, BEFORE), false);
    assert.strictEqual(await isExpired(flagged, AFTER), true);
  });

  await t.test('the Archive isPastEvent agrees: in the archive only once past; the default list never holds the event', async () => {
    for (const [at, past] of [[BEFORE, false], [DURING, false], [AFTER, true]] as const) {
      const archive = await listed(at, true);
      assert.strictEqual(archive.has(vendorOnly), past, `archive at ${at}`);
      assert.strictEqual((await listed(at, false)).has(vendorOnly), false, `default list at ${at}`);
    }
  });
});
