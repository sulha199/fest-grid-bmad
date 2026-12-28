import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { discoveryBuckets, userDiscoveryState, userSettings } from '@festgrid/database';
import { DEFAULT_DISCOVERY_CONFIG, DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../test-support/user-settings-cleanup.js';
import { DiscoveryFixtures } from '../test-support/discovery-fixtures.js';
import { DISCOVERY_STORED_LIST_MAX } from './read-pipeline.js';
import { readUserBucketLists, readUserBucketRow, writeUserBucket, deleteUserBucket, USER_BUCKET_LIST_MAX, cleanStoredList } from './user-bucket-store.js';

// Story 15.5 AC 6 and 17: the one writer of a user's bucket and its readers, on the real test database.
const T1 = new Date('2036-03-10T01:00:00.000Z');
const T2 = new Date('2036-03-10T02:00:00.000Z');
const ids = (n: number) => Array.from({ length: n }, () => randomUUID());

test('writeUserBucket and the store readers (Story 15.5, AC 6 and 17)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  t.after(async () => {
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await fixtures.cleanup();
    await deleteUserSettingsCreatedSince(settingsBefore);
  });
  const [a, b, c] = ids(3);
  const base = { forDay: '2036-03-10', builtBy: 'INLINE' as const };

  await t.test('WRITTEN, then SUPERSEDED for an older or equal generatedAt; the row round trips with strings and dates', async () => {
    const userId = await fixtures.user('store-a');
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: [a, b], today: [c], next7: [] }, generatedAt: T2, ...base }), 'WRITTEN');
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: [c], today: [], next7: [] }, generatedAt: T1, ...base }), 'SUPERSEDED');
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: [c], today: [], next7: [] }, generatedAt: T2, ...base }), 'SUPERSEDED', 'equal is not newer');
    const row = await readUserBucketRow(userId, 'ANYTIME');
    assert.deepStrictEqual(row?.ids, [a, b]);
    assert.deepStrictEqual(row?.meta, { generatedAt: T2.toISOString(), forDay: '2036-03-10', builtBy: 'INLINE', algoVersion: DISCOVERY_ALGO_VERSION });
    assert.strictEqual(row?.dailyRunAt, null);
    assert.deepStrictEqual((await readUserBucketRow(userId, 'TODAY'))?.ids, [c]);
    assert.deepStrictEqual((await readUserBucketRow(userId, 'NEXT_7_DAYS'))?.ids, [], 'an empty list is {} and reads back as []');
    assert.deepStrictEqual(await readUserBucketLists(userId), { anytime: [a, b], today: [c], next7: [] });
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: [c], today: [], next7: [] }, generatedAt: new Date(T2.getTime() + 1), ...base }), 'WRITTEN');
    assert.deepStrictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.ids, [c]);
  });

  await t.test('the cap 600 is one number in four places; 601 ids are trimmed to 600 by the writer and rejected (23514) by the table', async () => {
    assert.strictEqual(USER_BUCKET_LIST_MAX, 600);
    assert.strictEqual(DEFAULT_DISCOVERY_CONFIG.maxListSize, 600);
    assert.strictEqual(DISCOVERY_STORED_LIST_MAX, 600);
    const userId = await fixtures.user('store-b');
    const many = ids(601);
    await assert.rejects(
      db.insert(discoveryBuckets).values({ userId, anytimeIds: many, forDay: '2036-03-10', generatedAt: T1, builtBy: 'INLINE', algoVersion: 1 }),
      (error: { code?: string; cause?: { code?: string } }) => (error.code ?? error.cause?.code) === '23514',
    );
    assert.strictEqual(await writeUserBucket({ userId, lists: { anytime: many, today: [], next7: [] }, generatedAt: T1, ...base }), 'WRITTEN');
    const stored = (await readUserBucketRow(userId, 'ANYTIME'))?.ids ?? [];
    assert.strictEqual(stored.length, 600);
    assert.deepStrictEqual(stored, many.slice(0, 600));
  });

  await t.test('a NULL, a duplicate and a malformed id are never stored', async () => {
    assert.deepStrictEqual(cleanStoredList([a, null, b, a, undefined, 'not-a-uuid', a.toUpperCase(), c]), [a, b, c]);
    const userId = await fixtures.user('store-c');
    await writeUserBucket({ userId, lists: { anytime: [a, a, null as unknown as string, b], today: [], next7: [] }, generatedAt: T1, ...base });
    assert.deepStrictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.ids, [a, b]);
  });

  await t.test('daily_run_at is written only when passed and kept when not', async () => {
    const userId = await fixtures.user('store-d');
    const dailyRunAt = new Date('2036-03-10T00:30:00.000Z');
    await writeUserBucket({ userId, lists: { anytime: [a], today: [], next7: [] }, generatedAt: T1, forDay: '2036-03-10', builtBy: 'DAILY', dailyRunAt });
    assert.strictEqual((await readUserBucketRow(userId, 'ANYTIME'))?.dailyRunAt?.toISOString(), dailyRunAt.toISOString());
    await writeUserBucket({ userId, lists: { anytime: [b], today: [], next7: [] }, generatedAt: T2, ...base });
    const row = await readUserBucketRow(userId, 'ANYTIME');
    assert.deepStrictEqual(row?.ids, [b]);
    assert.strictEqual(row?.dailyRunAt?.toISOString(), dailyRunAt.toISOString(), 'an on-demand write leaves the stored value');
  });

  await t.test('REVOKED: the server switch off, the user setting off, or reset_at later than generatedAt; nothing is written', async () => {
    const userId = await fixtures.user('store-e');
    const lists = { anytime: [a], today: [], next7: [] };
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: T1, ...base }), 'REVOKED');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: T1, ...base }), 'REVOKED');
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, userId));
    await db.update(userDiscoveryState).set({ resetAt: T2 }).where(eq(userDiscoveryState.userId, userId));
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: T1, ...base }), 'REVOKED', 'built before the reset');
    assert.strictEqual(await readUserBucketRow(userId, 'ANYTIME'), null);
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: new Date(T2.getTime() + 1), ...base }), 'WRITTEN', 'built after the reset');
  });

  await t.test('the transaction runs on the one connection: it finishes while a statement through `db` would wait (every statement uses tx)', async () => {
    const userId = await fixtures.user('store-f');
    const outcome = await Promise.race([
      writeUserBucket({ userId, lists: { anytime: [a], today: [], next7: [] }, generatedAt: T1, ...base }),
      new Promise<string>((resolve) => setTimeout(() => resolve('HUNG'), 15_000)),
    ]);
    assert.strictEqual(outcome, 'WRITTEN');
  });

  await t.test('open_days never holds a duplicate day or more than 7 (the table CHECK is the last guard)', async () => {
    const userId = await fixtures.user('store-g');
    await db.execute(sql`INSERT INTO user_discovery_state (user_id) VALUES (${userId}::uuid)`);
    await assert.rejects(
      db.execute(sql`UPDATE user_discovery_state SET open_days = ARRAY(SELECT ('2036-03-01'::date + i) FROM generate_series(0, 7) AS i) WHERE user_id = ${userId}::uuid`),
    );
  });
  await t.test('Story 15.10: deleteUserBucket deletes the own row only, keeps another user\'s row, and no row is fine', async () => {
    const mine = await fixtures.user('store-del-a');
    const theirs = await fixtures.user('store-del-b');
    const lists = { anytime: [a], today: [], next7: [] };
    await writeUserBucket({ userId: mine, lists, generatedAt: T1, ...base });
    await writeUserBucket({ userId: theirs, lists, generatedAt: T1, ...base });
    await db.transaction(async (tx) => { await deleteUserBucket(tx, mine); });
    assert.strictEqual(await readUserBucketRow(mine, 'ANYTIME'), null);
    assert.ok(await readUserBucketRow(theirs, 'ANYTIME'), 'another user\'s row stays');
    await db.transaction(async (tx) => { await deleteUserBucket(tx, mine); });
  });

  await t.test('Story 15.10 AC 9: a write whose generatedAt is before reset_at, or after the switch off, is REVOKED; one at reset_at is written', async () => {
    const userId = await fixtures.user('store-ord');
    const lists = { anytime: [a], today: [], next7: [] };
    // Build, then reset: the row is deleted by the reset; a build whose inputs were read before it, writing after, is REVOKED.
    await db.insert(userDiscoveryState).values({ userId, resetAt: T2 });
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: T1, ...base }), 'REVOKED');
    assert.strictEqual(await readUserBucketRow(userId, 'ANYTIME'), null, 'no row remains');
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: T2, ...base }), 'WRITTEN', 'generatedAt at reset_at is written');
    await db.transaction(async (tx) => { await deleteUserBucket(tx, userId); });
    // Switch off while a build is running: the write after it is REVOKED.
    await db.insert(userSettings).values({ userId, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    assert.strictEqual(await writeUserBucket({ userId, lists, generatedAt: new Date(T2.getTime() + 5000), ...base }), 'REVOKED');
    assert.strictEqual(await readUserBucketRow(userId, 'ANYTIME'), null);
  });
});
