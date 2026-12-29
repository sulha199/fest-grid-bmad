import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users, scoutFilters } from '@festgrid/database';
import { deleteExpiredScoutFilters } from './delete-expired-scout-filters.js';

const DAY = 24 * 60 * 60 * 1000;

test('deleteExpiredScoutFilters (real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  // Fixed, and in the PAST: the sweep deletes every soft-deleted filter older than its cutoff, in every user's rows. With `now` in 2020 the
  // cutoff is in 2020 too, so no row of another test (deleted in the real present) is ever eligible, and the count is exactly this file's own.
  const now = new Date('2020-03-01T12:00:00.000Z');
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
    const before = await remaining();
    const deleted = await deleteExpiredScoutFilters({ now });
    assert.strictEqual(deleted, 2, 'the count equals the rows removed: exactly the two expired rows of this test');
    const left = await remaining();
    assert.strictEqual(before.length - left.length, 2, 'exactly two of this test\'s rows are gone');
    assert.ok(!left.includes(expiredA) && !left.includes(expiredB));
    for (const id of [recent, active, otherActive]) assert.ok(left.includes(id), 'kept');
  });

  await t.test('the cutoff is 30 days: just over is removed, just under is kept', async () => {
    const over = await seed(user.id, new Date(now.getTime() - 30 * DAY - 1000));
    const under = await seed(user.id, new Date(now.getTime() - 30 * DAY + 1000));
    const before = await remaining();
    const deleted = await deleteExpiredScoutFilters({ now });
    const left = await remaining();
    assert.strictEqual(deleted, 1, 'only the row just over the cutoff');
    assert.strictEqual(before.length - left.length, deleted);
    assert.ok(!left.includes(over));
    assert.ok(left.includes(under));
  });

  await t.test('batches in series: a batch size of 2 deletes 5 expired rows, and the count equals the rows removed', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push(await seed(user.id, new Date(now.getTime() - 40 * DAY - i * 1000)));
    const before = await remaining();
    const deleted = await deleteExpiredScoutFilters({ now, batchSize: 2 });
    const left = await remaining();
    assert.strictEqual(deleted, 5, 'three batches (2, 2, 1): the count is exactly the five seeded rows');
    assert.strictEqual(before.length - left.length, 5);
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
    assert.strictEqual(line.deleted, 1);
    assert.deepStrictEqual(Object.keys(line).sort(), ['deleted', 'durationMs', 'event']);
    assert.ok(!lines.join(' ').includes(user.id));
  });

  await t.test('a row deleted after `now` is kept (the retention is 30 days, not 0)', async () => {
    const justNow = await seed(user.id, new Date(now.getTime() + 1000));
    await deleteExpiredScoutFilters({ now });
    assert.ok((await remaining()).includes(justNow));
  });
});
