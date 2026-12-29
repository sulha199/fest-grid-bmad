import test from 'node:test';
import * as assert from 'node:assert';
import crypto from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules, users, calendarAdditions, corrections } from '@festgrid/database';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { snapshotUserBudgetKeys, deleteUserBudgetRowsCreatedSince } from '../lib/test-support/user-budget-cleanup.js';

/**
 * Story 11.33 (AC 6, AC 11): the calendar refuses a month-only row, and a correction that states a date turns a month row into a day row.
 * Real Postgres through the Yoga harness; fictional May 2093 fixtures; everything created here is deleted at the end (row-count ratchet).
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

let mockUser: { userId: string; role: 'user' } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: new Date('2093-05-12T12:00:00.000Z') }) as any });

async function run(query: string, variables: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()) as { data?: any; errors?: { message: string; extensions?: { code?: string } }[] };
}

test('month-only schedules: calendar refusals and the correction path (Story 11.33)', async (t) => {
  const userId = crypto.randomUUID();
  const settingsBefore = await snapshotUserSettingsUserIds();
  const userBudgetBefore = await snapshotUserBudgetKeys(); // Story 17.3: submitCorrection spends a per-user slot
  const eventIds: string[] = [];
  await db.insert(users).values({ id: userId, email: `date-precision-writers-${userId}@example.com`, role: 'user' });
  mockUser = { userId, role: 'user' };

  t.after(async () => {
    mockUser = null;
    await db.delete(corrections).where(eq(corrections.submittedByUserId, userId));
    await db.delete(calendarAdditions).where(eq(calendarAdditions.userId, userId));
    if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await deleteUserBudgetRowsCreatedSince(userBudgetBefore);
    await db.delete(users).where(eq(users.id, userId));
  });

  async function seed(rows: { start: string; end: string | null; precision: 'day' | 'month' }[]) {
    const [event] = await db.insert(events).values({ eventName: `date-precision writers ${crypto.randomUUID()}`, location: 'Test City', hasPrivateContact: false }).returning();
    eventIds.push(event.id);
    const inserted = await db
      .insert(schedules)
      .values(rows.map((r) => ({ eventId: event.id, isMainSchedule: false, eventStartDate: r.start, eventEndDate: r.end, datePrecision: r.precision })))
      .returning();
    await refreshEventDerivedFields(db, event.id);
    return { eventId: event.id, rows: inserted };
  }

  const toggle = `mutation($eventId: ID!, $scheduleId: ID!) { toggleCalendarAddition(eventId: $eventId, scheduleId: $scheduleId) { isAddedToCalendar } }`;
  const setMany = `mutation($eventId: ID!, $changes: [CalendarAdditionChangeInput!]!) { setCalendarAdditions(eventId: $eventId, changes: $changes) { scheduleId isAddedToCalendar } }`;
  const additionsOf = async () => db.select().from(calendarAdditions).where(eq(calendarAdditions.userId, userId));

  await t.test('toggleCalendarAddition refuses a month row with BAD_REQUEST before any write; a day row still toggles', async () => {
    const { eventId, rows } = await seed([
      { start: '2093-05-01', end: '2093-05-31', precision: 'month' },
      { start: '2093-06-10', end: null, precision: 'day' },
    ]);
    const refused = await run(toggle, { eventId, scheduleId: rows[0].id });
    assert.strictEqual(refused.errors?.[0].extensions?.code, 'BAD_REQUEST');
    assert.match(refused.errors![0].message, /month-only/);
    assert.deepStrictEqual(await additionsOf(), [], 'nothing was written');
    const ok = await run(toggle, { eventId, scheduleId: rows[1].id });
    assert.strictEqual(ok.data.toggleCalendarAddition.isAddedToCalendar, true);
  });

  await t.test('setCalendarAdditions refuses the whole call when one listed id is a month row; nothing is written', async () => {
    await db.delete(calendarAdditions).where(eq(calendarAdditions.userId, userId));
    const { eventId, rows } = await seed([
      { start: '2093-05-01', end: '2093-05-31', precision: 'month' },
      { start: '2093-06-10', end: null, precision: 'day' },
    ]);
    const refused = await run(setMany, { eventId, changes: [{ scheduleId: rows[1].id, isAddedToCalendar: true }, { scheduleId: rows[0].id, isAddedToCalendar: true }] });
    assert.strictEqual(refused.errors?.[0].extensions?.code, 'BAD_REQUEST');
    assert.deepStrictEqual(await additionsOf(), [], 'the day row listed beside the month row was not written either');
    const ok = await run(setMany, { eventId, changes: [{ scheduleId: rows[1].id, isAddedToCalendar: true }] });
    assert.deepStrictEqual(ok.data.setCalendarAdditions, [{ scheduleId: rows[1].id, isAddedToCalendar: true }]);
  });

  await t.test('submitCorrection that states a date turns a month row into a day row (unhappy path of the month rule)', async () => {
    const { eventId, rows } = await seed([{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
    const result = await run(
      `mutation($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id status } }`,
      {
        eventId,
        proposedData: {
          eventName: 'Date precision correction',
          types: ['FESTIVAL'],
          categories: ['MUSIC'],
          location: 'Test City',
          schedules: [{ id: rows[0].id, isMainSchedule: true, eventStartDate: '2093-05-20' }],
        },
      }
    );
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const [after] = await db.select().from(schedules).where(eq(schedules.id, rows[0].id));
    assert.strictEqual(after.datePrecision, 'day');
    assert.strictEqual(after.eventStartDate, '2093-05-20');
    const [fresh] = await db.select().from(schedules).where(eq(schedules.eventId, eventId));
    assert.strictEqual(fresh.datePrecision, 'day');
  });

  await t.test('submitCorrection that leaves both dates as stored (a title and location edit) keeps a month row `month`; a changed end date makes it `day`', async () => {
    const { eventId, rows } = await seed([{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
    const mutation = `mutation($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id status validationErrors { field message } } }`;
    const proposed = (schedule: Record<string, unknown>) => ({
      eventName: 'Date precision correction 3',
      types: ['FESTIVAL'],
      categories: ['MUSIC'],
      location: 'Test City',
      schedules: [{ id: rows[0].id, isMainSchedule: true, ...schedule }],
    });
    const titleOnly = await run(mutation, {
      eventId,
      proposedData: proposed({ eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', title: 'New title', location: 'New venue, Test City' }),
    });
    assert.ok(!titleOnly.errors, JSON.stringify(titleOnly.errors));
    assert.strictEqual(titleOnly.data.submitCorrection.status, 'applied', JSON.stringify(titleOnly.data.submitCorrection.validationErrors));
    const [kept] = await db.select().from(schedules).where(eq(schedules.id, rows[0].id));
    assert.strictEqual(kept.datePrecision, 'month', 'the form sent the dates back unchanged');
    assert.strictEqual(kept.title, 'New title', 'the other fields were still written');

    const endChanged = await run(mutation, {
      eventId,
      proposedData: proposed({ eventStartDate: '2093-05-01', eventEndDate: '2093-05-20' }),
    });
    assert.ok(!endChanged.errors, JSON.stringify(endChanged.errors));
    assert.strictEqual(endChanged.data.submitCorrection.status, 'applied', JSON.stringify(endChanged.data.submitCorrection.validationErrors));
    const [changed] = await db.select().from(schedules).where(eq(schedules.id, rows[0].id));
    assert.strictEqual(changed.datePrecision, 'day', 'a typed end date states a day');
  });

  await t.test('submitCorrection that sends a time with the month row\'s own first and last day turns it into a `day` row; a month row never keeps a time', async () => {
    const mutation = `mutation($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id status validationErrors { field message } } }`;
    for (const typed of [{ eventStartTime: '18:00' }, { eventEndTime: '22:00' }]) {
      const { eventId, rows } = await seed([{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
      const result = await run(mutation, {
        eventId,
        proposedData: {
          eventName: 'Date precision correction 4',
          types: ['FESTIVAL'],
          categories: ['MUSIC'],
          location: 'Test City',
          schedules: [{ id: rows[0].id, isMainSchedule: true, eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', ...typed }],
        },
      });
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.submitCorrection.status, 'applied', JSON.stringify(result.data.submitCorrection.validationErrors));
      const [after] = await db.select().from(schedules).where(eq(schedules.id, rows[0].id));
      assert.strictEqual(after.datePrecision, 'day', `a typed time (${Object.keys(typed)[0]}) states a day`);
      assert.ok(after.eventStartTime !== null || after.eventEndTime !== null, 'the typed time was stored (so the row had to become day)');
    }
  });

  await t.test('submitCorrection that sends the stored times back (none) keeps a month row `month` with null times', async () => {
    const { eventId, rows } = await seed([{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
    const result = await run(
      `mutation($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id status validationErrors { field message } } }`,
      {
        eventId,
        proposedData: {
          eventName: 'Date precision correction 5',
          types: ['FESTIVAL'],
          categories: ['MUSIC'],
          location: 'Test City',
          schedules: [{ id: rows[0].id, isMainSchedule: true, eventStartDate: '2093-05-01', eventEndDate: '2093-05-31', title: 'Only a title' }],
        },
      }
    );
    assert.strictEqual(result.data.submitCorrection.status, 'applied', JSON.stringify(result.data.submitCorrection.validationErrors));
    const [after] = await db.select().from(schedules).where(eq(schedules.id, rows[0].id));
    assert.strictEqual(after.datePrecision, 'month');
    assert.strictEqual(after.eventStartTime, null);
    assert.strictEqual(after.eventEndTime, null);
  });

  await t.test('submitCorrection adds a new row as day', async () => {
    const { eventId } = await seed([{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
    const result = await run(
      `mutation($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id } }`,
      {
        eventId,
        proposedData: {
          eventName: 'Date precision correction 2',
          types: ['FESTIVAL'],
          categories: ['MUSIC'],
          location: 'Test City',
          schedules: [{ isMainSchedule: true, eventStartDate: '2093-07-04' }],
        },
      }
    );
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const added = (await db.select().from(schedules).where(eq(schedules.eventId, eventId))).find((r) => r.eventStartDate === '2093-07-04');
    assert.strictEqual(added?.datePrecision, 'day');
  });
});
