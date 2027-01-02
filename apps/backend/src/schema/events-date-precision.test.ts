import test from 'node:test';
import * as assert from 'node:assert';
import crypto from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules, users, userSettings } from '@festgrid/database';
import { buildEventsQueryCondition } from '@festgrid/domain/events';
import type { DatePrecision, ScheduleStage } from '@festgrid/shared-types';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';

/**
 * Story 11.33 (AC 4, 5, 10), real Postgres through `Query.events` and the Yoga harness. A month-only event ("May 2093", stored as 05-01 to
 * 05-31, precision `month`) is kept out of the day windows and kept in the open-ended and whole-month ones. `context.now` pins the instant
 * (NODE_ENV=test). Everything is made up and lives in 2093; the test deletes only the rows it created (the row-count ratchet).
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

let mockNow: Date = new Date('2093-05-12T12:00:00.000Z'); // a Tuesday
let mockUser: { userId: string; role: 'user' } | null = null;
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

const PREFIX = 'date-precision ';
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
    `query Events($query: EventQueryConditionInput, $filter: EventFilterInput, $expression: FilterNodeInput, $perDayLimit: Int, $timezone: String) {
      events(query: $query, filter: $filter, expression: $expression, perDayLimit: $perDayLimit, timezone: $timezone, limit: 1000) { items { id } }
    }`,
    variables
  );
  return data.events.items.map((item) => item.id).filter((id) => ids.includes(id));
}

const overlapsOn = (from: string, to: string | null = from) => ({ query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from, to } } });

test('Query.events keeps a month-only date out of day windows (Story 11.33)', async (t) => {
  const userId = crypto.randomUUID();
  t.after(async () => {
    mockUser = null;
    if (createdEventIds.length > 0) await db.delete(events).where(inArray(events.id, createdEventIds));
    await db.delete(userSettings).where(eq(userSettings.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  });

  const month = await createEvent('month only May', [{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
  const dayLate = await createEvent('day late May', [{ start: '2093-05-20' }]);
  const dayEarly = await createEvent('day early May', [{ start: '2093-05-05' }]);
  const dayJune = await createEvent('day June', [{ start: '2093-06-02' }]);
  const dayToday = await createEvent('day today', [{ start: '2093-05-12' }]);
  const ids = [month, dayLate, dayEarly, dayJune, dayToday];

  await t.test('excluded by TODAY, NEXT_7_DAYS, THIS_WEEK, a weekday filter, a 10-day range and a single day (each with a positive control)', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    // Positive control per filter: the same filter must LIST a day event, so an empty answer cannot pass the exclusion.
    const cases: { name: string; variables: Record<string, unknown>; mustList: string }[] = [
      { name: 'TODAY', variables: { filter: { temporalFilter: 'TODAY' } }, mustList: dayToday },
      { name: 'NEXT_7_DAYS', variables: { filter: { temporalFilter: 'NEXT_7_DAYS' } }, mustList: dayToday },
      {
        name: 'THIS_WEEK range',
        variables: { query: buildEventsQueryCondition({ filter: { dateRange: { anchor: 'THIS_WEEK', offsetAmount: 0, offsetUnit: 'DAY' } }, currentDate: mockNow }) },
        mustList: dayToday,
      },
      { name: 'weekday filter (Tuesday)', variables: { filter: { dayOfWeek: ['TUE'] } }, mustList: dayToday },
      { name: '10-day custom range', variables: overlapsOn('2093-05-10', '2093-05-19'), mustList: dayToday },
      { name: 'single day', variables: overlapsOn('2093-05-12'), mustList: dayToday },
    ];
    for (const c of cases) {
      const result = await listed(ids, c.variables);
      assert.ok(result.includes(c.mustList), `${c.name}: positive control, the filter lists the day event of the window`);
      assert.ok(!result.includes(month), `${c.name}: the month-only event is kept out`);
    }
    // The day rows still behave as before.
    assert.ok((await listed(ids, overlapsOn('2093-05-20'))).includes(dayLate), 'a single-day window on 2093-05-20 lists the day event of that day');
  });

  await t.test('excluded by the weekly calendar fetch (a week window with perDayLimit), also when the event has a day row in the week', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const week = { ...overlapsOn('2093-05-10', '2093-05-16'), perDayLimit: 5 };
    const result = await listed(ids, week);
    assert.ok(result.includes(dayToday), 'positive control: the weekly fetch lists the day event of that week');
    assert.ok(!result.includes(month), 'the month-only event is not a calendar occurrence');

    // A mixed event: a displayed day row in the week AND a displayed month row of the same month that rule 0 does not hide (its stage
    // differs from the day row's and the day row's is not `event`). Stage 1 of the fetch used to list the month row as a multi-day,
    // perDayLimit-exempt occurrence beside the day row.
    const mixed = await createEvent('mixed week', [
      { start: '2093-05-01', end: '2093-05-31', precision: 'month', stage: 'registration' },
      { start: '2093-05-12', stage: 'announcement' },
    ]);
    const mixedRows = await db.select().from(schedules).where(eq(schedules.eventId, mixed));
    const monthRow = mixedRows.find((r) => r.datePrecision === 'month');
    assert.ok(monthRow?.isDisplay, 'precondition: the month row is displayed (rule 0 does not hide it), or this test would prove nothing');
    const data = await gql<{ events: { items: { id: string; schedules: { id: string; datePrecision: string }[] }[] } }>(
      `query W($query: EventQueryConditionInput, $perDayLimit: Int) { events(query: $query, perDayLimit: $perDayLimit, limit: 1000) { items { id schedules { id datePrecision } } } }`,
      week
    );
    const occurrences = data.events.items.filter((item) => item.id === mixed);
    assert.ok(occurrences.length >= 1, 'positive control: the mixed event is listed through its day row');
    for (const occurrence of occurrences) {
      assert.ok(occurrence.schedules.every((row) => row.datePrecision === 'day'), 'no occurrence of the weekly fetch carries the month row');
    }
  });

  await t.test('included by Anytime (the default), UPCOMING, a THIS_MONTH range and a custom range covering the month', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    assert.ok((await listed(ids)).includes(month), 'Anytime (the default) lists the month event');
    assert.ok((await listed(ids, { filter: { temporalFilter: 'UPCOMING' } })).includes(month), 'UPCOMING lists the month event');
    assert.ok((await listed(ids, { query: buildEventsQueryCondition({ filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'DAY' } }, currentDate: mockNow }) })).includes(month), 'a THIS_MONTH range lists the month event');
    assert.ok((await listed(ids, overlapsOn('2093-05-01', '2093-05-31'))).includes(month), 'a custom range of exactly the month lists it');
    assert.ok((await listed(ids, overlapsOn('2093-04-15', '2093-06-15'))).includes(month), 'a custom range that covers the whole month lists it');
    assert.ok(!(await listed(ids, overlapsOn('2093-06-01', '2093-06-30'))).includes(month), 'another month: no overlap at all');
    assert.ok(!(await listed(ids, overlapsOn('2093-05-02', '2093-05-31'))).includes(month), 'a window that misses the 1st does not contain the month');
  });

  await t.test('the AI filter path reaches the same predicate (expression with a day window excludes it, a whole-month window includes it)', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const day = await listed(ids, { expression: { field: 'dateRange', value: { anchor: 'TODAY', offsetAmount: 0, offsetUnit: 'DAY' } } });
    assert.ok(day.includes(dayToday), 'positive control: the TODAY expression lists the day event of today, so the exclusion below is not vacuous');
    assert.ok(!day.includes(month));
    const wholeMonth = await listed(ids, { expression: { field: 'dateRange', value: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'DAY' } } });
    assert.ok(wholeMonth.includes(month));
  });

  await t.test('the server-side `filter.dateRange` path (not the page-style `query`) lists the whole-month event for THIS_MONTH and not for TODAY', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const thisMonth = await listed(ids, { filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'DAY' } } });
    assert.ok(thisMonth.includes(dayLate) && thisMonth.includes(month), 'THIS_MONTH lists the May day events and the May month event');
    const today = await listed(ids, { filter: { dateRange: { anchor: 'TODAY', offsetAmount: 0, offsetUnit: 'DAY' } } });
    assert.deepStrictEqual(today, [dayToday], 'TODAY lists only the day event of today');
  });

  await t.test('hide-past: excluded after the month\'s last day, included on it; hidePastEventsAfterDays extends it', async () => {
    mockUser = { userId, role: 'user' };
    await db.insert(users).values({ id: userId, email: `date-precision-${userId}@example.com`, role: 'user' });
    mockNow = new Date('2093-05-31T12:00:00.000Z');
    assert.ok((await listed(ids)).includes(month), 'on the last day it is still listed');
    mockNow = new Date('2093-06-01T12:00:00.000Z');
    assert.ok(!(await listed(ids)).includes(month), 'the day after, it is past');
    await db.insert(userSettings).values({ userId, hidePastEventsAfterDays: 2 }).onConflictDoUpdate({ target: userSettings.userId, set: { hidePastEventsAfterDays: 2 } });
    mockNow = new Date('2093-06-02T12:00:00.000Z');
    assert.ok((await listed(ids)).includes(month), 'two days of grace after the last day');
    mockNow = new Date('2093-06-03T12:00:00.000Z');
    assert.ok(!(await listed(ids)).includes(month), 'three days after the last day, with two days of grace, it is past');
    mockUser = null;
  });

  await t.test('hide-past on (a signed-in user, 2 days of grace) on 05-12: THIS_MONTH and a custom range that contain the month still list it, a window that misses the 1st does not', async () => {
    // The cutoff-lifted lower bound is 05-10 here, after the month's first day: the containment must read the requested `from`.
    mockUser = { userId, role: 'user' };
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const thisMonth = buildEventsQueryCondition({ filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'DAY' } }, currentDate: mockNow });
    assert.ok((await listed(ids, { query: thisMonth })).includes(month), 'THIS_MONTH (page-style query)');
    assert.ok((await listed(ids, { filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'DAY' } } })).includes(month), 'THIS_MONTH (server-side filter)');
    assert.ok((await listed(ids, overlapsOn('2093-05-01', '2093-05-31'))).includes(month), 'custom range 05-01 to 05-31');
    assert.ok((await listed(ids, overlapsOn('2093-04-20', '2093-06-10'))).includes(month), 'custom range wider than the month');
    assert.ok(!(await listed(ids, overlapsOn('2093-05-02', '2093-05-31'))).includes(month), 'a window that misses the 1st still does not contain the month');
    assert.ok(!(await listed(ids, overlapsOn('2093-05-10', '2093-05-19'))).includes(month), 'a 10-day window never lists it');
    // The server's own windows never carry `pastCutoff` together with a `to` (only the default-visibility condition has it, with `to: null`),
    // but `query` is client-supplied and a well-formed `pastCutoff` is honoured: this is the shape that reaches the lifted bound.
    const withCutoff = (from: string, to: string) => ({
      query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from, to, pastCutoff: { instant: mockNow.toISOString(), hidePastEventsAfterDays: 2 } } },
    });
    assert.ok((await listed(ids, withCutoff('2093-05-01', '2093-05-31'))).includes(month), 'a whole-month window that carries a pastCutoff (lifted bound 05-10)');
    assert.ok(!(await listed(ids, withCutoff('2093-05-02', '2093-05-31'))).includes(month), 'and a window that misses the 1st still excludes it');
    mockUser = null;
  });

  await t.test('ordering: a month-only event of the current month sorts after an event dated later in that month and never above today\'s', async () => {
    mockNow = new Date('2093-05-12T12:00:00.000Z');
    const today = dayToday;
    const order = await listed(ids);
    assert.deepStrictEqual(order.filter((id) => id !== dayEarly), [today, dayLate, month, dayJune]);
    const pos = (id: string) => order.indexOf(id);
    assert.ok(pos(today) < pos(month), 'never above today');
    assert.ok(pos(dayLate) < pos(month), 'after an event dated later in the same month (May 20)');
    assert.ok(pos(month) < pos(dayJune), 'before an event of the next month');
  });

  await t.test('Schedule.datePrecision is selectable and every other row stays day', async () => {
    const data = await gql<{ events: { items: { id: string; schedules: { datePrecision: string }[] }[] } }>(
      `query { events(limit: 1000) { items { id schedules { datePrecision } } } }`
    );
    const byId = new Map(data.events.items.map((item) => [item.id, item.schedules.map((s) => s.datePrecision)]));
    assert.deepStrictEqual(byId.get(month), ['month']);
    assert.deepStrictEqual(byId.get(dayLate), ['day']);
  });
});
