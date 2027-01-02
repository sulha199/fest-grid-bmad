import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { users, discoveryBuckets } from '@festgrid/database';
import { db } from '../../db/client.js';
import { readOwnBucket } from './read-own-bucket.js';
import { setAnonymousBucketQueryForTest } from './read-anonymous-bucket.js';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';

// Story 15.4 AC 11: the two stored-ids readers share one small interface, `{ ids, generatedAt, source } | null`.
test('read-own-bucket returns the list asked for with generated_at, or null with no row', async (t) => {
  const [user] = await db.insert(users).values({ email: `bucket-reader-${Math.random()}@example.com`, name: 'Reader', role: 'user' }).returning();
  const [empty] = await db.insert(users).values({ email: `bucket-reader-b-${Math.random()}@example.com`, name: 'Empty', role: 'user' }).returning();
  t.after(async () => {
    await db.delete(discoveryBuckets).where(eq(discoveryBuckets.userId, user.id));
    await db.delete(users).where(inArray(users.id, [user.id, empty.id]));
  });
  setAnonymousBucketQueryForTest(async () => null);
  t.after(() => setAnonymousBucketQueryForTest(null));
  const generatedAt = new Date('2036-03-10T01:00:00.000Z');
  // Story 15.5: the reader takes the request context; `allowBuild: false` keeps these cases read-only, as in Story 15.4.
  const context = { now: new Date('2036-03-10T05:00:00.000Z'), timezone: 'Asia/Jakarta', location: null, allowBuild: false };
  const [a, b, c] = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000c'];
  await db.insert(discoveryBuckets).values({ userId: user.id, anytimeIds: [a, b, c], todayIds: [b], next7Ids: [c, a], forDay: '2036-03-10', generatedAt, builtBy: 'ON_DEMAND', algoVersion: DISCOVERY_ALGO_VERSION });

  assert.deepStrictEqual(await readOwnBucket(user.id, 'ANYTIME', context), { ids: [a, b, c], generatedAt, source: 'OWN', stale: false });
  assert.deepStrictEqual((await readOwnBucket(user.id, 'TODAY', context))?.ids, [b]);
  assert.deepStrictEqual((await readOwnBucket(user.id, 'NEXT_7_DAYS', context))?.ids, [c, a]);
  assert.strictEqual(await readOwnBucket(empty.id, 'ANYTIME', context), null);
  // The stub is a seam only: the real anonymous reader (claim, build, rows) is asserted in read-anonymous-bucket.test.ts, not here.
});
