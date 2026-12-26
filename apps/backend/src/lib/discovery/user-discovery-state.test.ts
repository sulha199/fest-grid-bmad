import test from 'node:test';
import * as assert from 'node:assert';
import { eq, sql } from 'drizzle-orm';
import { userDiscoveryState } from '@festgrid/database';
import { db } from '../../db/client.js';
import { DiscoveryFixtures } from '../test-support/discovery-fixtures.js';
import { claimOnDemandBuild, lockUserDiscoveryState, ON_DEMAND_DAILY_CAP } from './user-discovery-state.js';

// Story 15.5 AC 5 and 17: the on-demand claim (one atomic statement), the state lock. Real test database; `now` is passed in, the 30 minutes
// and the day are moved by SQL or by the argument, never by sleeping (testing.md "Time in Tests").
const T0 = new Date('2036-03-10T05:00:00.000Z'); // 12:00 in Jakarta
const minutes = (base: Date, n: number) => new Date(base.getTime() + n * 60_000);

test('claimOnDemandBuild (Story 15.5, AC 5)', async (t) => {
  const fixtures = new DiscoveryFixtures();
  t.after(() => fixtures.cleanup());
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];

  await t.test('the first claim inserts the row at count 1; a second within 30 minutes is refused; after 30 minutes it passes', async () => {
    const userId = await fixtures.user('claim-a');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: T0, exemption: 'NONE' }), true);
    const row = await state(userId);
    assert.strictEqual(row.onDemandCount, 1);
    assert.strictEqual(row.onDemandDay, '2036-03-10');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(T0, 29), exemption: 'NONE' }), false);
    assert.strictEqual((await state(userId)).onDemandCount, 1, 'a refused claim changes nothing');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(T0, 30), exemption: 'NONE' }), true);
    assert.strictEqual((await state(userId)).onDemandCount, 2);
  });

  await t.test('exemption ALLOWED: a later inputs_changed_at or a day change skips the 30 minutes; NONE does not; the cap is never skipped', async () => {
    const userId = await fixtures.user('claim-b');
    await claimOnDemandBuild({ userId, now: T0, exemption: 'NONE' });
    const soon = minutes(T0, 5);
    assert.strictEqual(await claimOnDemandBuild({ userId, now: soon, exemption: 'ALLOWED' }), false, 'no reason to skip');
    await db.update(userDiscoveryState).set({ inputsChangedAt: minutes(T0, 2) }).where(eq(userDiscoveryState.userId, userId));
    assert.strictEqual(await claimOnDemandBuild({ userId, now: soon, exemption: 'NONE' }), false, 'NONE never skips');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: soon, exemption: 'ALLOWED' }), true, 'inputs changed after the last claim');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(soon, 1), exemption: 'ALLOWED' }), false, 'the mark is older than the new claim');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(soon, 2), exemption: 'ALLOWED', dayChanged: true }), true, 'a day change skips');
    // The count is now 3; push it to the cap.
    await db.update(userDiscoveryState).set({ onDemandCount: ON_DEMAND_DAILY_CAP }).where(eq(userDiscoveryState.userId, userId));
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(soon, 60), exemption: 'ALLOWED', dayChanged: true }), false, 'the cap holds with the exemption and a day change');
    assert.strictEqual((await state(userId)).onDemandCount, ON_DEMAND_DAILY_CAP);
  });

  await t.test('the sixth claim of a Jakarta day passes, the seventh is refused; a new Jakarta day restarts the count at 1 in the same statement', async () => {
    const userId = await fixtures.user('claim-c');
    for (let i = 0; i < ON_DEMAND_DAILY_CAP; i++) assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(T0, i * 31), exemption: 'NONE' }), true, `claim ${i + 1}`);
    assert.strictEqual(await claimOnDemandBuild({ userId, now: minutes(T0, 6 * 31), exemption: 'NONE' }), false, 'seventh');
    // 18:00Z is 01:00 the next day in Jakarta: a new budget day, count restarts at 1 (never yesterday's count carried forward).
    const nextDay = new Date('2036-03-10T18:00:00.000Z');
    assert.strictEqual(await claimOnDemandBuild({ userId, now: nextDay, exemption: 'NONE' }), true);
    const row = await state(userId);
    assert.strictEqual(row.onDemandCount, 1);
    assert.strictEqual(row.onDemandDay, '2036-03-11');
  });

  await t.test('the budget day is Asia/Jakarta: 16:30Z and 17:30Z fall on different Jakarta days whatever zone the request names', async () => {
    const userId = await fixtures.user('claim-d');
    await claimOnDemandBuild({ userId, now: new Date('2036-03-10T16:30:00.000Z'), exemption: 'NONE' });
    assert.strictEqual((await state(userId)).onDemandDay, '2036-03-10');
    await claimOnDemandBuild({ userId, now: new Date('2036-03-10T17:30:00.000Z'), exemption: 'NONE' });
    assert.strictEqual((await state(userId)).onDemandDay, '2036-03-11');
  });

  await t.test('two claims started together allow exactly one', async () => {
    const userId = await fixtures.user('claim-e');
    // The API's `db` is one connection, so the two statements queue on it; the statement is atomic either way.
    const results = await Promise.all([
      claimOnDemandBuild({ userId, now: T0, exemption: 'NONE' }),
      claimOnDemandBuild({ userId, now: T0, exemption: 'NONE' }),
    ]);
    assert.deepStrictEqual(results.filter(Boolean).length, 1);
    assert.strictEqual((await state(userId)).onDemandCount, 1);
  });
});

test('lockUserDiscoveryState inserts a missing row, returns it and locks it for the transaction (Story 15.5, AC 6)', async (t) => {
  const fixtures = new DiscoveryFixtures();
  t.after(() => fixtures.cleanup());
  const userId = await fixtures.user('lock');
  const row = await db.transaction(async (tx) => {
    const first = await lockUserDiscoveryState(tx, userId);
    const again = await lockUserDiscoveryState(tx, userId);
    assert.deepStrictEqual(again, first);
    const [{ n }] = (await tx.execute(sql`SELECT count(*)::int AS n FROM user_discovery_state WHERE user_id = ${userId}::uuid`)) as unknown as { n: number }[];
    assert.strictEqual(n, 1);
    return first;
  });
  assert.strictEqual(row.userId, userId);
  assert.strictEqual(row.resetAt, null);
  assert.strictEqual(row.onDemandCount, 0);
  assert.deepStrictEqual(row.discoveredIds, []);
});
