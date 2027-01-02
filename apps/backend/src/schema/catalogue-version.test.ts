import test, { mock } from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount, setSqlCaptureSink } from '../db/client.js';
import { EVENT_SEARCH_RULES_VERSION } from '../lib/events/catalogue-version.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';

// Story 16.3 (AC 3, AD-71 rule 7): `EventConnection.catalogueVersion` on the real test database, through the Yoga harness.
// Not asked = no extra statement; asked = exactly one more, issued before the statement that reads `events`; a failed read gives null and
// the list; `Query.discovery` and the `history` branch give null. Fixtures use fictional names on far-future dates and are deleted.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const NOW = new Date('2037-03-10T05:00:00Z');
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: NOW, clientIp: { address: null, source: 'none' } }) as any });

async function run(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return (await response.json()) as any;
}

const PREFIX = 'catalogue-version-16-3 ';
const WINDOW = { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2037-03-12', to: '2037-03-13' } };
const LIST = (extra: string) => `query($q: EventQueryConditionInput) { events(query: $q, limit: 5) { items { id } hasMore ${extra} } }`;
const WINDOWED = (extra: string) => `query($q: EventQueryConditionInput) { events(query: $q, limit: 5, perDayLimit: 3) { items { id } ${extra} } }`;
const VERSION_PATTERN = new RegExp(`^${EVENT_SEARCH_RULES_VERSION}:\\d+$`);

test('Query.events catalogueVersion (Story 16.3)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdEvents: string[] = [];
  const createdUsers: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const [event] = await db.insert(events).values({ eventName: `${PREFIX}alpha`, location: 'Test City' }).returning();
  createdEvents.push(event.id);
  await db.insert(schedules).values({ eventId: event.id, eventStartDate: '2037-03-12', isMainSchedule: true });
  const [me] = await db.insert(users).values({ email: `catalogue-version-${Math.random()}@example.com`, name: 'Catalogue', role: 'user' }).returning();
  createdUsers.push(me.id);

  t.after(async () => {
    mockUser = null;
    mock.restoreAll();
    enableQueryDebug(false);
    setSqlCaptureSink(null);
    await db.delete(events).where(inArray(events.id, createdEvents));
    // A list read with no signed-in user builds the shared anonymous bucket inline; it is a test side effect (row-count ratchet).
    await db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUsers));
  });

  async function countStatements(query: string) {
    resetExecutedQueryCount();
    enableQueryDebug(true);
    const result = await run(query, { q: WINDOW });
    enableQueryDebug(false);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    return { count: getExecutedQueryCount(), result };
  }

  await t.test('a list that does not ask runs no extra statement; asking adds exactly one (flat path)', async () => {
    // Warm-up: the first call of the file can carry one-off statements (the anonymous bucket built inline), which must not count.
    await countStatements(LIST(''));
    const without = await countStatements(LIST(''));
    const withVersion = await countStatements(LIST('catalogueVersion'));
    assert.strictEqual(withVersion.count, without.count + 1);
    assert.match(withVersion.result.data.events.catalogueVersion, VERSION_PATTERN);
    assert.ok(withVersion.result.data.events.items.some((i: { id: string }) => i.id === event.id));
  });

  await t.test('windowed path (perDayLimit): one extra statement, the value is on the connection', async () => {
    await countStatements(WINDOWED(''));
    const without = await countStatements(WINDOWED(''));
    const withVersion = await countStatements(WINDOWED('catalogueVersion'));
    assert.strictEqual(withVersion.count, without.count + 1);
    assert.match(withVersion.result.data.events.catalogueVersion, VERSION_PATTERN);
  });

  await t.test('the early empty return of the windowed path carries the version too', async () => {
    const result = await run(WINDOWED('catalogueVersion'), { q: { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2037-06-01', to: '2037-06-02' } } });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.deepStrictEqual(result.data.events.items, []);
    assert.match(result.data.events.catalogueVersion, VERSION_PATTERN);
  });

  await t.test('the version statement is issued before the first statement that reads events', async () => {
    const statements: string[] = [];
    setSqlCaptureSink((sqlText) => { statements.push(sqlText); });
    const result = await run(LIST('catalogueVersion'), { q: WINDOW });
    setSqlCaptureSink(null);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const versionAt = statements.findIndex((s) => s.includes('event_catalogue_changes'));
    const searchAt = statements.findIndex((s) => /from "events"|from events/i.test(s));
    assert.ok(versionAt >= 0 && searchAt >= 0, `statements seen: ${statements.length}`);
    assert.ok(versionAt < searchAt, 'the version is read before the search');
    assert.strictEqual(statements.filter((s) => s.includes('event_catalogue_changes')).length, 1);
  });

  await t.test('an invalid request that asks for the version spends no version statement', async () => {
    // `includeSoftDeleted` without a moderator throws in `requireModerator`, after the argument checks: the read must come after it.
    const statements: string[] = [];
    setSqlCaptureSink((sqlText) => { statements.push(sqlText); });
    const result = await run('query { events(includeSoftDeleted: true, limit: 5) { items { id } catalogueVersion } }');
    setSqlCaptureSink(null);
    assert.ok(result.errors && result.errors.length > 0, 'the request is refused');
    assert.strictEqual(statements.filter((s) => s.includes('event_catalogue_changes')).length, 0);
  });

  await t.test('the version changes when an event is written and stays when nothing is', async () => {
    const first = (await run(LIST('catalogueVersion'), { q: WINDOW })).data.events.catalogueVersion;
    const again = (await run(LIST('catalogueVersion'), { q: WINDOW })).data.events.catalogueVersion;
    assert.strictEqual(again, first);
    await db.update(events).set({ eventName: `${PREFIX}alpha renamed` }).where(eq(events.id, event.id));
    const after = (await run(LIST('catalogueVersion'), { q: WINDOW })).data.events.catalogueVersion;
    assert.notStrictEqual(after, first);
  });

  await t.test('a failed read gives null (one log line) and the list is still returned', async () => {
    const original = db.execute.bind(db);
    mock.method(db, 'execute', (...args: Parameters<typeof db.execute>) => {
      if (JSON.stringify(args[0]).includes('event_catalogue_changes')) return Promise.reject(new Error('boom: version read'));
      return original(...args);
    });
    const logged: string[] = [];
    mock.method(console, 'error', (...a: unknown[]) => { logged.push(a.map(String).join(' ')); });
    const result = await run(LIST('catalogueVersion'), { q: WINDOW });
    mock.restoreAll();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.events.catalogueVersion, null);
    assert.ok(result.data.events.items.some((i: { id: string }) => i.id === event.id), 'the list is returned');
    assert.strictEqual(logged.filter((l) => l.includes('[catalogue-version]')).length, 1);
    assert.ok(!logged.join(' ').includes('boom'), 'the log line carries the error name only, no message text');
  });

  await t.test('the history branch of Query.events gives null', async () => {
    mockUser = { userId: me.id, role: 'user' };
    const result = await run('query { events(history: true, limit: 5) { items { id } catalogueVersion } }');
    mockUser = null;
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.events.catalogueVersion, null);
  });

  await t.test('Query.discovery gives null', async () => {
    const result = await run('query { discovery(input: { list: ANYTIME }, limit: 5) { items { id } catalogueVersion } }');
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.discovery.catalogueVersion, null);
  });
});
