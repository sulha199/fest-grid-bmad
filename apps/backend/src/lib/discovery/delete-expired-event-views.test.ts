import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray, like } from 'drizzle-orm';
import { users, events, eventViews } from '@festgrid/database';
import { db } from '../../db/client.js';
import { deleteExpiredEventViews } from './delete-expired-event-views.js';

// Story 15.3 (AD-67 rule 6, AD-68 rule 9): the 90-day delete, on the real test database with a pinned `now` (testing.md "Time in Tests").

const NOW = new Date('2001-03-10T05:00:00Z');
const DAY = 24 * 3600 * 1000;
const PREFIX = 'views-sweep-15-3 ';

test('deleteExpiredEventViews (Story 15.3)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const eventIds: string[] = [];
  for (let i = 0; i < 5; i++) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${i}`, location: 'Test City' }).returning();
    eventIds.push(event.id);
  }
  const [user] = await db.insert(users).values({ email: `views-sweep-${Math.random()}@example.com`, name: 'Sweep', role: 'user' }).returning();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;

  t.after(async () => {
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    await db.delete(eventViews).where(eq(eventViews.userId, user.id));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(users).where(eq(users.id, user.id));
  });

  await t.test('deletes rows older than 90 days across several batches and keeps the rest, with the server switch off or unset', async () => {
    const olderThan = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * DAY - extraMs);
    await db.insert(eventViews).values([
      { userId: user.id, eventId: eventIds[0], lastViewedAt: olderThan(90, 3600 * 1000) },
      { userId: user.id, eventId: eventIds[1], lastViewedAt: olderThan(200) },
      { userId: user.id, eventId: eventIds[2], lastViewedAt: olderThan(95) },
      { userId: user.id, eventId: eventIds[3], lastViewedAt: olderThan(89, 23 * 3600 * 1000) },
      { userId: user.id, eventId: eventIds[4], lastViewedAt: olderThan(1) },
    ]);
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    let result;
    try {
      // A batch of 2 forces three statements for 3 expired rows (a full batch, then a short one).
      result = await deleteExpiredEventViews({ now: NOW, batchSize: 2 });
    } finally {
      console.log = original;
    }
    assert.deepStrictEqual(result, { deleted: 3 });
    const kept = (await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).map((row) => row.eventId).sort();
    assert.deepStrictEqual(kept, [eventIds[3], eventIds[4]].sort());
    const logged = lines.join('\n');
    assert.match(logged, /"deleted":3/);
    for (const id of [user.id, ...eventIds]) assert.ok(!logged.includes(id), 'the log line holds the count only');

    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.deepStrictEqual(await deleteExpiredEventViews({ now: new Date(NOW.getTime() + 200 * DAY) }), { deleted: 2 }, 'runs with the switch off');
  });

  await t.test('an empty table is a no-op', async () => {
    assert.deepStrictEqual(await deleteExpiredEventViews({ now: NOW }), { deleted: 0 });
  });
});
