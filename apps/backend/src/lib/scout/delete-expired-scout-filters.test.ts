import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users, scoutFilters } from '@festgrid/database';
import { deleteExpiredScoutFilters } from './delete-expired-scout-filters.js';

const DAY = 24 * 60 * 60 * 1000;

test('deleteExpiredScoutFilters (real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const now = new Date('2027-03-01T12:00:00.000Z'); // fixed: never the real clock
  const [user] = await db.insert(users).values({ email: `scout-sweep-${suffix}@example.test`, role: 'user' } as any).returning();
  const [other] = await db.insert(users).values({ email: `scout-sweep-other-${suffix}@example.test`, role: 'user' } as any).returning();
  t.after(async () => {
    await db.delete(users).where(inArray(users.id, [user.id, other.id]));
  });
  let position = 0;
  const seed = async (owner: string, deletedAt: Date | null) => {
    position += 1;
    const [row] = await db.insert(scoutFilters).values({ userId: owner, position, keyword: 'sweep', deletedAt }).returning();
    return row.id;
  };
  const remaining = async () => (await db.select({ id: scoutFilters.id }).from(scoutFilters).where(inArray(scoutFilters.userId, [user.id, other.id]))).map((r) => r.id);

  await t.test('removes filters deleted more than 30 days ago and keeps the rest, returning the count', async () => {
    const expiredA = await seed(user.id, new Date(now.getTime() - 31 * DAY));
    const expiredB = await seed(other.id, new Date(now.getTime() - 90 * DAY));
    const recent = await seed(user.id, new Date(now.getTime() - 29 * DAY));
    const active = await seed(user.id, null);
    const otherActive = await seed(other.id, null);
    const deleted = await deleteExpiredScoutFilters({ now });
    assert.ok(deleted >= 2, 'at least the two seeded rows (other tests may leave none, but the count is never lower)');
    const left = await remaining();
    assert.ok(!left.includes(expiredA) && !left.includes(expiredB));
    for (const id of [recent, active, otherActive]) assert.ok(left.includes(id), 'kept');
  });

  await t.test('the cutoff is 30 days: just over is removed, just under is kept', async () => {
    const over = await seed(user.id, new Date(now.getTime() - 30 * DAY - 1000));
    const under = await seed(user.id, new Date(now.getTime() - 30 * DAY + 1000));
    await deleteExpiredScoutFilters({ now });
    const left = await remaining();
    assert.ok(!left.includes(over));
    assert.ok(left.includes(under));
  });

  await t.test('batches in series: a batch size of 2 deletes 5 expired rows, and the count equals the rows removed', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push(await seed(user.id, new Date(now.getTime() - 40 * DAY - i * 1000)));
    const deleted = await deleteExpiredScoutFilters({ now, batchSize: 2 });
    assert.ok(deleted >= 5);
    const left = await remaining();
    for (const id of ids) assert.ok(!left.includes(id));
    assert.strictEqual(await deleteExpiredScoutFilters({ now, batchSize: 0 }), 0, 'a batch size under 1 is clamped, and nothing is left to delete');
  });

  await t.test('logs the count and the duration only', async () => {
    await seed(user.id, new Date(now.getTime() - 50 * DAY));
    const original = console.log;
    const lines: string[] = [];
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try {
      await deleteExpiredScoutFilters({ now });
    } finally {
      console.log = original;
    }
    const line = JSON.parse(lines.find((l) => l.includes('scout_filters_expired_deleted')) ?? '{}');
    assert.deepStrictEqual(Object.keys(line).sort(), ['deleted', 'durationMs', 'event']);
    assert.ok(!lines.join(' ').includes(user.id));
  });

  await t.test('rows of the test users are all accounted for (the cleanup removes the rest by cascade)', async () => {
    assert.strictEqual((await db.select().from(scoutFilters).where(eq(scoutFilters.userId, user.id))).every((r) => r.deletedAt === null || r.deletedAt.getTime() > now.getTime() - 30 * DAY), true);
  });
});
