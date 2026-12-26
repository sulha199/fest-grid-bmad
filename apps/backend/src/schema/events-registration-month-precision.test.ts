import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { inArray } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import type { DatePrecision, ScheduleStage } from '@festgrid/shared-types';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';

/**
 * Story 11.34 (AC 8), real Postgres through `Query.events`. A `registration` month row ("registration opens in May 2093", stored 05-01 to
 * 05-31, precision `month`) displays only its END (a dummy date, AD-58 Rule 3), so the month containment test used to read the window
 * [05-31, 05-31] and a window of the month's last days listed it. The containment now reads the stored first and last day. Everything is
 * made up and lives in 2093; the test deletes only the rows it created (the row-count ratchet).
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

let mockNow: Date = new Date('2093-05-12T12:00:00.000Z');
const yoga = createYoga({ schema, context: () => ({ user: null, now: mockNow, clientIp: { address: null, source: 'none' } }) as any });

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

const PREFIX = 'registration-month ';
const createdEventIds: string[] = [];

async function createEvent(name: string, rows: { start: string; end?: string | null; precision?: DatePrecision; stage?: ScheduleStage }[]): Promise<string> {
  const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false }).returning();
  createdEventIds.push(event.id);
  await db.insert(schedules).values(
    rows.map((row) => ({
      eventId: event.id,
      isMainSchedule: false,
      eventStartDate: row.start,
      eventEndDate: row.end ?? null,
      datePrecision: row.precision ?? ('day' as const),
      ...(row.stage ? { stage: row.stage } : {}),
    }))
  );
  await refreshEventDerivedFields(db, event.id);
  return event.id;
}

async function listed(ids: string[], variables: Record<string, unknown> = {}): Promise<string[]> {
  const data = await gql<{ events: { items: { id: string }[] } }>(
    `query Events($query: EventQueryConditionInput, $filter: EventFilterInput) { events(query: $query, filter: $filter, limit: 1000) { items { id } } }`,
    variables
  );
  return data.events.items.map((item) => item.id).filter((id) => ids.includes(id));
}

const overlapsOn = (from: string, to: string | null = from) => ({ query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from, to } } });

test('Query.events: a registration-stage month row is contained by its stored whole month, not by its display end (Story 11.34)', async (t) => {
  t.after(async () => {
    if (createdEventIds.length > 0) await db.delete(events).where(inArray(events.id, createdEventIds));
  });

  const registrationMonth = await createEvent('registration May', [{ start: '2093-05-01', end: '2093-05-31', precision: 'month', stage: 'registration' }]);
  const eventMonth = await createEvent('event May', [{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
  const dayLate = await createEvent('day late May', [{ start: '2093-05-28' }]);
  const dayToday = await createEvent('day last of May', [{ start: '2093-05-31' }]);
  const ids = [registrationMonth, eventMonth, dayLate, dayToday];

  await t.test('precondition: the registration month row is the displayed row and shows only its end', async () => {
    const rows = await db.select().from(schedules).where(inArray(schedules.eventId, [registrationMonth]));
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].isDisplay, true, 'the row counts for the list');
    assert.strictEqual(rows[0].displayStartDate, '2093-05-31', 'the display start is the stored END (a dummy date), not the first day: the bug this story closes');
    assert.strictEqual(rows[0].displayEndDate, null);
  });

  await t.test('excluded by a window of May 25 to 31, by TODAY on May 31 and by a 10-day range (positive controls list the day events)', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const lastDays = await listed(ids, overlapsOn('2093-05-25', '2093-05-31'));
    assert.ok(lastDays.includes(dayLate) && lastDays.includes(dayToday), 'positive control: the window lists the day events inside it');
    assert.ok(!lastDays.includes(registrationMonth), 'the registration month row is kept out of the last days of its month');
    assert.ok(!lastDays.includes(eventMonth), 'the event-stage month row stays out as in Story 11.33');

    mockNow = new Date('2093-05-31T12:00:00.000Z');
    const today = await listed(ids, { filter: { temporalFilter: 'TODAY' } });
    assert.ok(today.includes(dayToday), 'positive control: TODAY on May 31 lists the day event of that day');
    assert.ok(!today.includes(registrationMonth));
    assert.ok(!today.includes(eventMonth));

    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const tenDays = await listed(ids, overlapsOn('2093-05-22', '2093-05-31'));
    assert.ok(tenDays.includes(dayLate), 'positive control: the 10-day range lists a day event');
    assert.ok(!tenDays.includes(registrationMonth));
    assert.ok(!tenDays.includes(eventMonth));
  });

  await t.test('included by a window that contains all of May, by UPCOMING and by the default visibility (Anytime)', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    for (const [name, variables] of [
      ['custom range covering the month', overlapsOn('2093-04-15', '2093-06-15')],
      ['range of exactly the month', overlapsOn('2093-05-01', '2093-05-31')],
      ['UPCOMING', { filter: { temporalFilter: 'UPCOMING' } }],
      ['default visibility (Anytime)', {}],
    ] as const) {
      const result = await listed(ids, variables as Record<string, unknown>);
      assert.ok(result.includes(registrationMonth), `${name}: the registration month row is listed`);
      assert.ok(result.includes(eventMonth), `${name}: the event-stage month row is listed (pinned again)`);
    }
    assert.ok(!(await listed(ids, overlapsOn('2093-05-02', '2093-05-31'))).includes(registrationMonth), 'a window that misses the 1st does not contain the month');
  });
});
