import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { posts, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly, readPostUrls } from './event-groups-poc-db.js';

// Epic 13 local POC: the read-only connection and the URL lookup, with fictional rows in the local database.
assertLocalDatabase();

test('reads post URLs inside a read-only transaction and cannot write', async () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `acc-e13-${suffix}`, platform: 'instagram', username: `e13_${suffix}`, displayName: 'Fixture' })
    .returning({ id: socialMediaAccountProfiles.id });
  const url = `https://example.test/p/e13-${suffix}`;
  const [post] = await db
    .insert(posts)
    .values({ accountId: account.id, platform: 'instagram', postUrl: url, publishedAt: new Date('2090-05-01T00:00:00Z') })
    .returning({ id: posts.id });
  try {
    const urls = await openReadOnly(process.env.DATABASE_URL!, (executor) => readPostUrls(executor, [post.id, post.id, crypto.randomUUID()]));
    assert.deepStrictEqual([...urls], [[post.id, url]]);
    await assert.rejects(openReadOnly(process.env.DATABASE_URL!, async (executor) => {
      await executor.delete(posts).where(eq(posts.id, post.id));
    }));
    assert.strictEqual((await db.select({ id: posts.id }).from(posts).where(eq(posts.id, post.id))).length, 1);
  } finally {
    await db.delete(posts).where(inArray(posts.id, [post.id]));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  }
});
