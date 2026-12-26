import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import { resolvers } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import { inArray, like } from 'drizzle-orm';

/**
 * Story 16.2 (AD-70 rule 1, AC 1): `Query.events`' default order is date, then start time, then event id. Real-Postgres Yoga harness as
 * `events-default-order-tiebreak.test.ts`. The request's `now` is pinned (`context.now`, test builds only) and the zone is `UTC`, so
 * "today" is 2033-03-10 whatever day the suite runs; every fixture lives on far-future dates under a unique name prefix.
 * Note: the `HH:MM` and `HH:MM:SS` fixtures go into a Postgres `time` column, which stores both the same, so they prove the database order
 * only; the text-shape equality (`09:00` against `09:00:00`) is proven by the domain unit tests (`normalizeSortTime`).
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const files = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'));
const typeDefs = files.map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');

const schema = createSchema({
  typeDefs: `
    ${typeDefs}
    type Query {
      health: Boolean
    }
  `,
  resolvers: resolvers as any,
});

const NOW = new Date('2033-03-10T12:00:00Z');
const yoga = createYoga({
  schema,
  context: () => ({ user: null, now: NOW, clientIp: { address: null, source: 'none' } }) as any,
});

const DISCOVERY_QUERY = `
  query D($input: DiscoveryInput!, $limit: Int, $timezone: String) {
    discovery(input: $input, limit: $limit, timezone: $timezone) {
      items { id eventName }
    }
  }
`;

const EVENTS_QUERY = `
  query Events($query: EventQueryConditionInput, $offset: Int, $limit: Int, $timezone: String) {
    events(query: $query, offset: $offset, limit: $limit, timezone: $timezone) {
      items { id eventName }
      hasMore
    }
  }
`;

async function queryEvents(variables: Record<string, unknown>): Promise<{ items: { id: string; eventName: string }[]; hasMore: boolean }> {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: EVENTS_QUERY, variables: { timezone: 'UTC', ...variables } }),
  });
  const result = await response.json();
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data.events;
}

const PREFIX = 'default-order-start-time ';
const WINDOW = { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2033-03-01', to: '2033-03-31' } };

type Row = { date: string; end?: string; time?: string | null; main?: boolean; precision?: 'day' | 'month' };

test('Query.events default order: date, then start time, then id', async (t) => {
  const createdEventIds: string[] = [];
  const nameToId = new Map<string, string>();

  // A previously interrupted run may have left rows behind; this suite's counts are exact.
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  async function createEvent(name: string, rows: Row[]) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    createdEventIds.push(event.id);
    nameToId.set(name, event.id);
    for (const [index, row] of rows.entries()) {
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: row.date,
        eventEndDate: row.end ?? null,
        eventStartTime: row.time ?? null,
        isMainSchedule: row.main ?? index === 0,
        datePrecision: row.precision ?? 'day',
      });
    }
  }

  // Today is 2033-03-10 (pinned `now`, zone UTC).
  await createEvent('running', [{ date: '2033-03-08', end: '2033-03-12', time: '10:00:00' }]); // still running: stands under its START date
  await createEvent('today', [{ date: '2033-03-10', time: '09:00:00' }]);
  await createEvent('a-0900', [{ date: '2033-03-12', time: '09:00:00' }]);
  await createEvent('b-0930', [{ date: '2033-03-12', time: '09:30' }]); // HH:MM text
  await createEvent('c-untimed', [{ date: '2033-03-12' }]); // no time: after the timed events of its day
  await createEvent('d-1830-short', [{ date: '2033-03-13', time: '18:30' }]);
  await createEvent('e-1830-long', [{ date: '2033-03-13', time: '18:30:00' }]); // HH:MM:SS: the same time as the one above
  // The main schedule is past and timed (08:00); the NEXT schedule has no time: the event sorts as an untimed event of the next day,
  // never at the main schedule's time.
  await createEvent('f-next-untimed', [{ date: '2033-03-05', time: '08:00:00', main: true }, { date: '2033-03-13', main: false }]);
  await createEvent('h-2000-late-month', [{ date: '2033-03-30', time: '20:00:00' }]);
  await createEvent('i-untimed-last-day', [{ date: '2033-03-31' }]);
  await createEvent('g-month', [{ date: '2033-03-01', end: '2033-03-31', precision: 'month' }]); // after the dated rows of its month

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, createdEventIds));
  });

  const mine = (items: { id: string }[]) => items.filter((item) => createdEventIds.includes(item.id)).map((item) => item.id);

  await t.test('the events come by date, then start time, then id', async () => {
    const { items } = await queryEvents({ query: WINDOW, limit: 100 });
    const tiePair = ['d-1830-short', 'e-1830-long'].map((n) => nameToId.get(n) as string).sort();
    const named = (n: string) => nameToId.get(n) as string;
    const expected = [
      named('running'),
      named('today'),
      named('a-0900'),
      named('b-0930'),
      named('c-untimed'),
      ...tiePair, // HH:MM and HH:MM:SS are one time: the event id breaks the tie
      named('f-next-untimed'),
      named('h-2000-late-month'),
      named('i-untimed-last-day'),
      named('g-month'),
    ];
    assert.deepStrictEqual(mine(items), expected);
  });

  // AC 1 names Discovery: the date-order read (`personalized: false`) shares the one order fragment. The 7-day window of the pinned
  // "today" (2033-03-10) holds the first eight fixtures; the later ones fall outside it.
  await t.test('Query.discovery in the date order lists the same events by date, then start time, then id', async () => {
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: DISCOVERY_QUERY, variables: { input: { list: 'NEXT_7_DAYS', personalized: false }, limit: 50, timezone: 'UTC' } }),
    });
    const result = await response.json();
    assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
    const named = (n: string) => nameToId.get(n) as string;
    const tiePair = ['d-1830-short', 'e-1830-long'].map(named).sort();
    assert.deepStrictEqual(mine(result.data.discovery.items), [
      named('running'), named('today'), named('a-0900'), named('b-0930'), named('c-untimed'), ...tiePair, named('f-next-untimed'),
    ]);
  });

  await t.test('paging with a small limit walks the same sequence', async () => {
    const whole = mine((await queryEvents({ query: WINDOW, limit: 100 })).items);
    for (const pageSize of [1, 3, 4]) {
      const seen: string[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const page = await queryEvents({ query: WINDOW, limit: pageSize, offset });
        seen.push(...mine(page.items));
        if (!page.hasMore) break;
      }
      assert.deepStrictEqual(seen, whole, `page size ${pageSize}`);
    }
  });
});
