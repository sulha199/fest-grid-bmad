import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users, featureInterests } from '@festgrid/database';
import { COMING_SOON_FEATURES } from '@festgrid/shared-types';
import { setFeatureInterestRow, listFeatureInterestIds } from './feature-interest-store.js';
import { assertSettableFeatureId } from './assert-settable-feature-id.js';

const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function makeUser(label: string) {
  const [user] = await db.insert(users).values({ email: `fi-store-${label}-${suffix}@example.test`, role: 'user' } as any).returning();
  return user;
}

async function rowsOf(userId: string) {
  return db.select().from(featureInterests).where(eq(featureInterests.userId, userId));
}

test('feature interest store (real database)', async (t) => {
  const created: string[] = [];
  t.after(async () => {
    if (created.length > 0) await db.delete(users).where(inArray(users.id, created));
  });
  const userA = await makeUser('a');
  const userB = await makeUser('b');
  created.push(userA.id, userB.id);

  await t.test('true twice gives CREATED then UNCHANGED', async () => {
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: true }), 'CREATED');
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: true }), 'UNCHANGED');
    assert.strictEqual((await rowsOf(userA.id)).length, 1);
  });

  await t.test('false deletes the row for real, then gives UNCHANGED', async () => {
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: false }), 'REMOVED');
    assert.strictEqual((await rowsOf(userA.id)).length, 0);
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: false }), 'UNCHANGED');
  });

  await t.test('false with no row ever stored gives UNCHANGED', async () => {
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userB.id, featureId: 'scout_extra_filter', interested: false }), 'UNCHANGED');
  });

  await t.test('two users with the same feature id do not touch each other', async () => {
    await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: true });
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userB.id, featureId: 'scout_extra_filter', interested: true }), 'CREATED');
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userB.id, featureId: 'scout_extra_filter', interested: false }), 'REMOVED');
    assert.strictEqual((await rowsOf(userA.id)).length, 1, 'the other user keeps the entry');
    assert.strictEqual((await rowsOf(userB.id)).length, 0);
    await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_extra_filter', interested: false });
  });

  await t.test('works inside a transaction', async () => {
    const result = await db.transaction(async (tx) => {
      const first = await setFeatureInterestRow(tx, { userId: userA.id, featureId: 'scout_extra_filter', interested: true });
      const second = await setFeatureInterestRow(tx, { userId: userA.id, featureId: 'scout_extra_filter', interested: false });
      return [first, second];
    });
    assert.deepStrictEqual(result, ['CREATED', 'REMOVED']);
    assert.strictEqual((await rowsOf(userA.id)).length, 0);
  });

  await t.test('listFeatureInterestIds is ordered, known-only, own-only and holds the bell id', async () => {
    const base = Date.now() - 100000;
    await db.insert(featureInterests).values([
      { userId: userA.id, featureId: 'scout_filter_notification', createdAt: new Date(base + 1000) },
      { userId: userA.id, featureId: 'unknown_old_feature', createdAt: new Date(base) },
      { userId: userA.id, featureId: 'scout_extra_filter', createdAt: new Date(base + 2000) },
      { userId: userB.id, featureId: 'scout_extra_filter', createdAt: new Date(base) },
    ]);
    assert.deepStrictEqual(await listFeatureInterestIds(db, userA.id), ['scout_filter_notification', 'scout_extra_filter']);
    assert.deepStrictEqual(await listFeatureInterestIds(db, userB.id), ['scout_extra_filter']);
    assert.strictEqual((await rowsOf(userA.id)).length, 3, 'the unknown stored id is skipped, not deleted');
  });

  await t.test('equal created_at is ordered by feature_id', async () => {
    await db.delete(featureInterests).where(eq(featureInterests.userId, userA.id));
    const same = new Date(Date.now() - 50000);
    await db.insert(featureInterests).values([
      { userId: userA.id, featureId: 'scout_filter_notification', createdAt: same },
      { userId: userA.id, featureId: 'scout_extra_filter', createdAt: same },
    ]);
    assert.deepStrictEqual(await listFeatureInterestIds(db, userA.id), ['scout_extra_filter', 'scout_filter_notification']);
  });

  await t.test('the store itself does not refuse the bell id (the bell sync of Story 16.11 writes it)', async () => {
    await db.delete(featureInterests).where(eq(featureInterests.userId, userA.id));
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_filter_notification', interested: true }), 'CREATED');
    assert.strictEqual(await setFeatureInterestRow(db, { userId: userA.id, featureId: 'scout_filter_notification', interested: false }), 'REMOVED');
  });
});

test('assertSettableFeatureId', async (t) => {
  await t.test('accepts every settable id of the closed list except the bell id', () => {
    for (const id of COMING_SOON_FEATURES) {
      if (id === 'scout_filter_notification') continue;
      assert.strictEqual(assertSettableFeatureId(id), id);
    }
  });
  await t.test('refuses unknown ids and the bell id with BAD_USER_INPUT and never repeats the string', () => {
    for (const bad of ['', 'x'.repeat(65), 'toString', '__proto__', 'unknown_feature', 'scout_filter_notification']) {
      assert.throws(
        () => assertSettableFeatureId(bad),
        (error: any) => error.extensions?.code === 'BAD_USER_INPUT' && (bad === '' || !error.message.includes(bad)),
      );
    }
  });
});
