import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { users, scoutFilters, featureInterests } from '@festgrid/database';
import { db } from '../../db/client.js';
import { lockUserRow } from '../subscriptions/subscription-cap.js';
import { assertSettableFeatureId } from '../feature-interests/assert-settable-feature-id.js';
import { syncScoutNotificationInterest, SCOUT_NOTIFICATION_FEATURE_ID } from './sync-notification-interest.js';

// Story 16.11 (A4): the sync, on a real database. Called the way production calls it: inside a transaction that holds the user lock.
test('syncScoutNotificationInterest (real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const ids: string[] = [];
  const mk = async (label: string) => {
    const [u] = await db.insert(users).values({ email: `scout-sync-${label}-${suffix}@example.test` } as any).returning();
    ids.push(u.id);
    return u.id;
  };
  t.after(async () => {
    if (ids.length > 0) await db.delete(users).where(inArray(users.id, ids));
  });
  const sync = (userId: string) => db.transaction(async (tx) => {
    await lockUserRow(tx, userId);
    return syncScoutNotificationInterest(tx, userId);
  });
  const entries = async (userId: string) => (await db.select().from(featureInterests).where(and(eq(featureInterests.userId, userId), eq(featureInterests.featureId, SCOUT_NOTIFICATION_FEATURE_ID)))).length;
  const addFilter = async (userId: string, bell: boolean, deleted = false) => {
    const [row] = await db.insert(scoutFilters).values({ userId, position: 1 + Math.floor(Math.random() * 1e6), keyword: 'sync', notificationRequested: bell, deletedAt: deleted ? new Date() : null } as any).returning();
    return row;
  };

  await t.test('the feature id is the one assertSettableFeatureId refuses', () => {
    assert.strictEqual(SCOUT_NOTIFICATION_FEATURE_ID, 'scout_filter_notification');
    assert.throws(() => assertSettableFeatureId(SCOUT_NOTIFICATION_FEATURE_ID), /cannot be set here/);
  });

  await t.test('no active bell: no entry and UNCHANGED, also with filters that have the bell off', async () => {
    const user = await mk('none');
    assert.strictEqual(await sync(user), 'UNCHANGED');
    await addFilter(user, false);
    assert.strictEqual(await sync(user), 'UNCHANGED');
    assert.strictEqual(await entries(user), 0);
  });

  await t.test('one active bell: CREATED once, then UNCHANGED with one row', async () => {
    const user = await mk('one');
    await addFilter(user, true);
    assert.strictEqual(await sync(user), 'CREATED');
    assert.strictEqual(await sync(user), 'UNCHANGED');
    assert.strictEqual(await entries(user), 1);
  });

  await t.test('a deleted filter\'s bell does not count, and an entry with no active bell is REMOVED', async () => {
    const user = await mk('deleted');
    await addFilter(user, true, true);
    assert.strictEqual(await sync(user), 'UNCHANGED');
    assert.strictEqual(await entries(user), 0);
    const active = await addFilter(user, true);
    assert.strictEqual(await sync(user), 'CREATED');
    await db.update(scoutFilters).set({ notificationRequested: false }).where(eq(scoutFilters.id, active.id));
    assert.strictEqual(await sync(user), 'REMOVED');
    assert.strictEqual(await entries(user), 0);
    assert.strictEqual(await sync(user), 'UNCHANGED');
  });

  await t.test('another user\'s bells and entry are never read or touched', async () => {
    const [a, b] = [await mk('iso-a'), await mk('iso-b')];
    await addFilter(a, true);
    assert.strictEqual(await sync(b), 'UNCHANGED');
    assert.strictEqual(await entries(b), 0);
    assert.strictEqual(await sync(a), 'CREATED');
    assert.strictEqual(await sync(b), 'UNCHANGED');
    assert.strictEqual(await entries(a), 1);
  });

  await t.test('an unexpected result shape throws and never removes a valid entry', async () => {
    const user = await mk('shape');
    await addFilter(user, true);
    assert.strictEqual(await sync(user), 'CREATED');
    for (const shape of [[], undefined, [{}], [{ interested: 'true' }], [{ interested: null }], { rows: [] }]) {
      await assert.rejects(
        db.transaction(async (tx) => {
          await lockUserRow(tx, user);
          const fake = { execute: async () => shape } as unknown as typeof tx;
          return syncScoutNotificationInterest(fake, user);
        }),
        /returned no boolean row/,
      );
    }
    assert.strictEqual(await entries(user), 1, 'the entry is still there');
  });
});
