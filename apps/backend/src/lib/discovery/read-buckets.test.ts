import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { users, discoveryBuckets } from '@festgrid/database';
import { db } from '../../db/client.js';
import { readOwnBucket } from './read-own-bucket.js';
import { readAnonymousBucket, setAnonymousBucketQueryForTest } from './read-anonymous-bucket.js';

// Story 15.4 AC 11: the two stored-ids readers share one small interface, `{ ids, generatedAt, source } | null`.
test('read-own-bucket returns the list asked for with generated_at, or null with no row; read-anonymous-bucket (stubbed to find no row here; the real reader is tested in read-anonymous-bucket.test.ts) returns null', async (t) => {
  const [user] = await db.insert(users).values({ email: `bucket-reader-${Math.random()}@example.com`, name: 'Reader', role: 'user' }).returning();
  const [empty] = await db.insert(users).values({ email: `bucket-reader-b-${Math.random()}@example.com`, name: 'Empty', role: 'user' }).returning();
  t.after(async () => {
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, user.id));
    await db.delete(users).where(inArray(users.id, [user.id, empty.id]));
  });
  setAnonymousBucketQueryForTest(async () => null);
  t.after(() => setAnonymousBucketQueryForTest(null));
  const generatedAt = new Date('2036-03-10T01:00:00.000Z');
  const [a, b, c] = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000c'];
  await db.insert(discoveryBuckets).values({ userId: user.id, anytimeIds: [a, b, c], todayIds: [b], next7Ids: [c, a], forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND', algoVersion: 1 });

  assert.deepStrictEqual(await readOwnBucket(user.id, 'ANYTIME'), { ids: [a, b, c], generatedAt, source: 'OWN' });
  assert.deepStrictEqual((await readOwnBucket(user.id, 'TODAY'))?.ids, [b]);
  assert.deepStrictEqual((await readOwnBucket(user.id, 'NEXT_7_DAYS'))?.ids, [c, a]);
  assert.strictEqual(await readOwnBucket(empty.id, 'ANYTIME'), null);
  assert.strictEqual(await readAnonymousBucket('ANYTIME', { now: generatedAt }), null);
  assert.strictEqual(await readAnonymousBucket('TODAY', { now: generatedAt }), null);
});
