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
    // The table is shared with other tests, so the count is a lower bound; what matters is this user's own rows.
    assert.ok(result.deleted >= 3, `at least the 3 own expired rows, got ${result.deleted}`);
    const kept = (await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).map((row) => row.eventId).sort();
    assert.deepStrictEqual(kept, [eventIds[3], eventIds[4]].sort());
    const logged = lines.join('\n');
    assert.match(logged, new RegExp(`"deleted":${result.deleted}[,}]`));
    for (const id of [user.id, ...eventIds]) assert.ok(!logged.includes(id), 'the log line holds the count only');

    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    const later = await deleteExpiredEventViews({ now: new Date(NOW.getTime() + 200 * DAY) });
    assert.ok(later.deleted >= 2, 'runs with the switch off');
    assert.strictEqual((await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).length, 0, 'the two kept rows are expired 200 days later');
  });

  await t.test('a run with nothing of its own expired deletes none of this user\'s rows', async () => {
    await db.insert(eventViews).values({ userId: user.id, eventId: eventIds[0], lastViewedAt: new Date(NOW.getTime() - DAY) });
    const result = await deleteExpiredEventViews({ now: NOW });
    assert.ok(Number.isInteger(result.deleted) && result.deleted >= 0);
    assert.strictEqual((await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).length, 1, 'a row inside the 90 days stays');
  });

  await t.test('a batch size of 0 or less (or a fraction) still ends and deletes everything expired', async () => {
    for (const batchSize of [0, -3, 0.5]) {
      await db.delete(eventViews).where(eq(eventViews.userId, user.id));
      await db.insert(eventViews).values([
        { userId: user.id, eventId: eventIds[1], lastViewedAt: new Date(NOW.getTime() - 100 * DAY) },
        { userId: user.id, eventId: eventIds[2], lastViewedAt: new Date(NOW.getTime() - 101 * DAY) },
      ]);
      const result = await deleteExpiredEventViews({ now: NOW, batchSize });
      assert.ok(result.deleted >= 2, `batchSize ${batchSize}: got ${result.deleted}`);
      assert.strictEqual((await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).length, 0, `batchSize ${batchSize}`);
    }
  });

  await t.test('a row at exactly now minus 90 days stays (the delete is strict <), one millisecond older goes', async () => {
    await db.delete(eventViews).where(eq(eventViews.userId, user.id));
    await db.insert(eventViews).values([
      { userId: user.id, eventId: eventIds[1], lastViewedAt: new Date(NOW.getTime() - 90 * DAY) },
      { userId: user.id, eventId: eventIds[2], lastViewedAt: new Date(NOW.getTime() - 90 * DAY - 1) },
    ]);
    await deleteExpiredEventViews({ now: NOW });
    const kept = (await db.select().from(eventViews).where(eq(eventViews.userId, user.id))).map((row) => row.eventId);
    assert.deepStrictEqual(kept, [eventIds[1]]);
  });
});
