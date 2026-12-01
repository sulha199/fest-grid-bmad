import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { users, events, schedules } from '@festgrid/database';
import { buildEventsQueryCondition } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';

// Story 11.22 (BUG-097): the viewer's zone decides "today" for the time dropdown, the next-upcoming
// sort key and the `filter`/`expression` paths. Seeded rows, real SQL, `context.now` pinned.

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({
  typeDefs: `${typeDefs}\ntype Query { health: Boolean }`,
  resolvers: resolvers as any,
});

let mockUser: any = null;
let mockNow: Date | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow ?? undefined }) as any });

async function runEvents(variables: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `
        query Events($query: EventQueryConditionInput, $filter: EventFilterInput, $timezone: String) {
          events(query: $query, filter: $filter, limit: 1000, timezone: $timezone) { items { id } }
        }`,
      variables,
    }),
  });
  return response.json() as Promise<{ data?: { events: { items: { id: string }[] } }; errors?: { message: string; extensions?: { code?: string } }[] }>;
}

async function idsOf(variables: Record<string, unknown>): Promise<string[]> {
  const result = await runEvents(variables);
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data!.events.items.map((i) => i.id);
}

test('events viewer timezone (Story 11.22)', async (t) => {
  const createdEventIds: string[] = [];
  const settingsBefore = await snapshotUserSettingsUserIds();
  const createdUserIds: string[] = [];

  async function seed(eventName: string, rows: { start: string; startTime?: string; end?: string | null; endTime?: string | null; main?: boolean }[]) {
    const [event] = await db.insert(events).values({ eventName, location: 'Test City' }).returning();
    createdEventIds.push(event.id);
    for (const r of rows) {
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: r.start,
        eventStartTime: r.startTime ?? null,
        eventEndDate: r.end ?? null,
        eventEndTime: r.endTime ?? null,
        isMainSchedule: r.main ?? true,
      });
    }
    return event;
  }

  t.after(async () => {
    mockNow = null;
    mockUser = null;
    await db.delete(events).where(inArray(events.id, createdEventIds));
    await deleteUserSettingsCreatedSince(settingsBefore);
    if (createdUserIds.length) await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  await t.test('NEXT_7_DAYS: the four window cases, through the filter path and the page-style query path (AC 11)', async () => {
    // D = 2030-08-15; now = 19:00 WIB on D (12:00Z).
    mockNow = new Date('2030-08-15T12:00:00Z');
    const timezone = 'Asia/Jakarta';
    const endedToday = await seed('11.22 n7d ended earlier today', [{ start: '2030-08-15', startTime: '04:00:00', end: '2030-08-15', endTime: '06:00:00' }]);
    const lastDay = await seed('11.22 n7d on today+6', [{ start: '2030-08-21' }]);
    const dayAfter = await seed('11.22 n7d on today+7', [{ start: '2030-08-22' }]);
    const multiDay = await seed('11.22 n7d started before today, runs into the window', [{ start: '2030-08-12', end: '2030-08-17' }]);

    for (const variables of [
      { filter: { temporalFilter: 'NEXT_7_DAYS' }, timezone },
      { query: buildEventsQueryCondition({ temporalFilter: 'NEXT_7_DAYS', currentDate: mockNow, timezone }), timezone },
    ]) {
      const ids = new Set(await idsOf(variables));
      assert.ok(!ids.has(endedToday.id), 'a schedule that ended earlier today is excluded');
      assert.ok(ids.has(lastDay.id), 'a schedule on today + 6 is included');
      assert.ok(!ids.has(dayAfter.id), 'a schedule starting on today + 7 is excluded');
      assert.ok(ids.has(multiDay.id), 'a multi-day schedule that started before today and runs into the window is included');
    }
  });

  await t.test('an invalid zone argument is refused with BAD_USER_INPUT (unhappy path)', async () => {
    for (const timezone of ['Not/AZone', '']) {
      const result = await runEvents({ timezone });
      assert.ok(result.errors, `"${timezone}" should be refused`);
      assert.strictEqual(result.errors![0].extensions?.code, 'BAD_USER_INPUT');
    }
  });

  await t.test('sort key counts "today" on the viewer\'s day: Jakarta and UTC pick different schedules', async () => {
    // D = 2030-09-15; now = D-1 20:00Z = D 03:00 WIB. UTC today = D-1, Jakarta today = D.
    mockNow = new Date('2030-09-14T20:00:00Z');
    const split = await seed('11.22 sort X (D-1 and D+5)', [
      { start: '2030-09-14', end: '2030-09-14', main: false },
      { start: '2030-09-20', main: false },
    ]);
    const between = await seed('11.22 sort Y (D+2)', [{ start: '2030-09-17' }]);

    const utcOrder = await idsOf({ timezone: 'UTC' });
    assert.ok(utcOrder.indexOf(split.id) !== -1 && utcOrder.indexOf(between.id) !== -1);
    assert.ok(utcOrder.indexOf(split.id) < utcOrder.indexOf(between.id), 'UTC: X sorts by its D-1 schedule, before Y');

    const jakartaOrder = await idsOf({ timezone: 'Asia/Jakarta' });
    assert.ok(jakartaOrder.indexOf(between.id) < jakartaOrder.indexOf(split.id), 'Jakarta: X\'s D-1 schedule has ended, X sorts by D+5, after Y');
  });

  await t.test('without an argument: a visitor falls back to Asia/Jakarta; a signed-in user to the stored zone; the argument wins over the stored zone', async () => {
    mockNow = new Date('2030-09-14T20:00:00Z');
    const [stored] = await db.insert(users).values({
      email: `viewer-tz-${Math.random()}@example.com`, name: 'Viewer TZ', role: 'user', timezone: 'UTC',
    }).returning();
    createdUserIds.push(stored.id);
    const split = await seed('11.22 fallback X (D-1 and D+5)', [
      { start: '2030-09-14', end: '2030-09-14', main: false },
      { start: '2030-09-20', main: false },
    ]);
    const between = await seed('11.22 fallback Y (D+2)', [{ start: '2030-09-17' }]);
    const xAfterY = (order: string[]) => order.indexOf(between.id) < order.indexOf(split.id);

    mockUser = null;
    assert.ok(xAfterY(await idsOf({})), 'visitor, no argument: Jakarta');

    mockUser = { userId: stored.id, role: stored.role };
    assert.ok(!xAfterY(await idsOf({})), 'signed in, stored UTC, no argument: UTC');
    assert.ok(xAfterY(await idsOf({ timezone: 'Asia/Jakarta' })), 'the argument wins over the stored zone');

    await db.update(users).set({ timezone: null }).where(eq(users.id, stored.id));
    assert.ok(xAfterY(await idsOf({})), 'signed in, no stored zone, no argument: Jakarta');
    mockUser = null;
  });

  await t.test('Me.timezone returns the caller\'s own stored zone', async () => {
    const [me] = await db.insert(users).values({
      email: `viewer-tz-me-${Math.random()}@example.com`, name: 'Viewer TZ Me', role: 'user', timezone: 'Asia/Makassar',
    }).returning();
    createdUserIds.push(me.id);
    mockUser = { userId: me.id, role: me.role };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ me { id timezone } }' }),
    });
    const result = await response.json() as { data: { me: { id: string; timezone: string | null } } };
    mockUser = null;
    assert.strictEqual(result.data.me.id, me.id);
    assert.strictEqual(result.data.me.timezone, 'Asia/Makassar');
  });
});
