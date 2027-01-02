import test from 'node:test';
import * as assert from 'node:assert';
import { and, inArray, like } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { activeOnly, buildDrizzleWhere } from '@festgrid/graphql-select';
import type { QueryCondition } from '@festgrid/domain/query';
import { buildHeaderTimeCondition, buildKeywordCondition } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { buildEventFieldMap, mainSchedulesOnly } from './event-list-conditions.js';

// Story 18.2 (AC 2): a keyword that matches only a schedule that is not an event day (here a registration window) finds the event, but the
// time choices keep reading the event-day display dates (AD-58). Fictional unique values; everything created is deleted (row-count ratchet).
const P = 'hdr18zx';
const CUTOFF = { instant: '2037-01-01T00:00:00.000Z', hidePastEventsAfterDays: 3 };
// A fixed clock: Tuesday 2037-04-07 in Jakarta. The registration window ends today; the event day is tomorrow.
const NOW = new Date('2037-04-07T03:00:00Z');
const ZONE = 'Asia/Jakarta';

async function seed(t: test.TestContext): Promise<string> {
  await db.delete(events).where(like(events.eventName, `${P}%`));
  // Registered before the inserts: a failing insert must not leave rows behind. Schedules go with their events.
  t.after(async () => { await db.delete(events).where(like(events.eventName, `${P}%`)); });
  const [event] = await db.insert(events).values({ eventName: `${P} Lantern Night`, location: 'Nowhere' }).returning();
  await db.insert(schedules).values({
    eventId: event.id, eventStartDate: '2037-04-08', isMainSchedule: true, isDisplay: true, title: 'Main stage',
  });
  await db.insert(schedules).values({
    eventId: event.id, eventStartDate: '2037-04-01', eventEndDate: '2037-04-07', isMainSchedule: false, isDisplay: false,
    stage: 'registration', title: `${P}ticketsale`, performers: [`${P}host`],
  });
  return event.id;
}

async function found(id: string, condition: QueryCondition | undefined): Promise<boolean> {
  const fieldMap = buildEventFieldMap({ userId: null, pastCutoff: CUTOFF, excludesDeletedEvents: true });
  const where = condition ? buildDrizzleWhere(condition, fieldMap) : undefined;
  const rows = await db.select({ id: events.id }).from(events).leftJoin(schedules, mainSchedulesOnly).where(and(where, inArray(events.id, [id]), activeOnly(events)));
  return rows.length > 0;
}

const withTime = (keyword: string, time: 'TODAY' | 'TOMORROW' | '2037-04-08' | '2037-04-07'): QueryCondition => ({
  operator: 'and',
  conditions: [buildKeywordCondition(keyword) as QueryCondition, buildHeaderTimeCondition(time, NOW, ZONE)],
});

test('a keyword that matches only a registration schedule finds the event', async (t) => {
  const id = await seed(t);
  assert.strictEqual(await found(id, buildKeywordCondition(`${P}ticketsale`)), true);
  assert.strictEqual(await found(id, buildKeywordCondition(`${P}host`)), true);
  assert.strictEqual(await found(id, buildKeywordCondition(`${P}nomatch`)), false);
});

test('the time choices use the event-day display dates only, with or without the keyword', async (t) => {
  const id = await seed(t);
  // The registration window ends today, but it is not an event day: Today does not select the event.
  assert.strictEqual(await found(id, buildHeaderTimeCondition('TODAY', NOW, ZONE)), false);
  assert.strictEqual(await found(id, buildHeaderTimeCondition('2037-04-07', NOW, ZONE)), false);
  assert.strictEqual(await found(id, withTime(`${P}ticketsale`, 'TODAY')), false);
  // The event day is tomorrow: Tomorrow and that date select it, and the keyword on the registration schedule still finds it there.
  assert.strictEqual(await found(id, buildHeaderTimeCondition('TOMORROW', NOW, ZONE)), true);
  assert.strictEqual(await found(id, withTime(`${P}ticketsale`, 'TOMORROW')), true);
  assert.strictEqual(await found(id, withTime(`${P}ticketsale`, '2037-04-08')), true);
});
