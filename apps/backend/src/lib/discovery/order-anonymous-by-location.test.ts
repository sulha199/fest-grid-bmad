import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, like } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { orderAnonymousByLocation } from './order-anonymous-by-location.js';

// Story 15.6 AC 7 (AD-65 rule 6, ranking example 8): the location order of the anonymous survivors, on the real test database.
const PREFIX = 'anonymous-location-15-6 ';
const NOW = new Date('2036-03-10T05:00:00Z'); // Monday 2036-03-10 in Jakarta
const JAKARTA = { latitude: -6.2, longitude: 106.8 };
const FAR = { latitude: -7.25, longitude: 112.75 }; // Surabaya, far more than 30 km away

test('orderAnonymousByLocation (Story 15.6)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const created: string[] = [];
  async function seed(name: string, start: string, at: { latitude: number; longitude: number } | null, precision?: 'month') {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    await db.insert(schedules).values({
      eventId: event.id, eventStartDate: start, isMainSchedule: true,
      latitude: at?.latitude ?? null, longitude: at?.longitude ?? null,
      ...(precision ? { datePrecision: precision, eventEndDate: '2036-03-31' } : {}),
    });
    created.push(event.id);
    return event.id;
  }
  t.after(async () => { await db.delete(events).where(inArray(events.id, created)); });

  const farOne = await seed('far, stored first', '2036-03-12', FAR);
  const nearOne = await seed('near, stored second', '2036-03-13', JAKARTA);
  const noVenue = await seed('no venue, stored third', '2036-03-11', null);
  const nextWeekNear = await seed('next week, near', '2036-03-18', JAKARTA);
  const monthOnly = await seed('month only, near', '2036-03-10', JAKARTA, 'month'); // same ISO week as the three day-precision events
  const stored = [farOne, nearOne, noVenue, nextWeekNear, monthOnly];
  const order = (ids: string[], location = JAKARTA) => orderAnonymousByLocation({ ids, location, now: NOW, timezone: 'Asia/Jakarta', list: 'ANYTIME' });

  await t.test('within a week the near events first, then the rest in stored order; a later week after; a month-only event after day-precision ones', async () => {
    const result = await order(stored);
    // Week of 2036-03-10: near, then far and no-venue in stored order, then the month-only row (also in that week, `month` precision).
    assert.strictEqual(result.indexOf(nearOne) < result.indexOf(farOne), true);
    assert.strictEqual(result.indexOf(farOne) < result.indexOf(noVenue), true, 'original position within the same week and distance class');
    assert.strictEqual(result.indexOf(noVenue) < result.indexOf(nextWeekNear), true);
    assert.strictEqual(result.length, stored.length);
    assert.deepStrictEqual(new Set(result), new Set(stored));
    // Ranking example 8 (FR147): inside its ISO week the month-only event, though near, sits after every day-precision event of that week.
    for (const dayEvent of [nearOne, farOne, noVenue]) {
      assert.strictEqual(result.indexOf(monthOnly) > result.indexOf(dayEvent), true, 'month-only after day-precision');
    }
  });

  await t.test('an id the loader does not return keeps its place after the others; nothing to order returns the ids as they are', async () => {
    const ghost = '00000000-0000-4000-8000-0000000000ff';
    const result = await order([ghost, farOne, nearOne]);
    assert.deepStrictEqual(result, [nearOne, farOne, ghost]);
    assert.deepStrictEqual(await order([]), []);
  });
});
