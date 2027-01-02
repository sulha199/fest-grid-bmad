import test from 'node:test';
import * as assert from 'node:assert';
import { sql } from 'drizzle-orm';
import { discoveryBuckets } from '@festgrid/database';
import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { ANONYMOUS_BUILD_LEASE_SECONDS, claimAnonymousBuild, readAnonymousDailyRunAt, readAnonymousPrevious, readAnonymousRow, writeAnonymousBucket } from './anonymous-bucket-store.js';

// Story 15.6 AC 4, 5, 10, 11: the claim, the write and the read of the one anonymous row, on the real test database. The row is global state:
// every test starts from no row and the file deletes it at the end (row-count ratchet).
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000a2';
const C = '00000000-0000-4000-8000-0000000000a3';
const deleteRow = () => db.execute(sql`DELETE FROM discovery_buckets WHERE user_id IS NULL`);
const rowCount = async () => Number(((await db.execute(sql`SELECT count(*)::int AS n FROM discovery_buckets WHERE user_id IS NULL`)) as unknown as { n: number }[])[0].n);
const ageLease = () => db.execute(sql`UPDATE discovery_buckets SET updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);

test('anonymous bucket store (Story 15.6)', async (t) => {
  await deleteRow();
  t.after(deleteRow);

  await t.test('no row: nothing to read, empty previous lists', async () => {
    assert.strictEqual(await readAnonymousRow('ANYTIME'), null);
    assert.deepStrictEqual(await readAnonymousPrevious(), { lists: { anytime: [], today: [], next7: [] }, forDay: null, dayAdded: [] });
  });

  await t.test('the claim of a missing row inserts an empty placeholder (inserted: true); a second claim is not claimed (lease)', async () => {
    assert.deepStrictEqual(await claimAnonymousBuild({ today: '2036-03-10' }), { claimed: true, inserted: true });
    assert.strictEqual(await rowCount(), 1);
    const placeholder = await readAnonymousRow('ANYTIME');
    assert.deepStrictEqual(placeholder?.ids, []);
    assert.strictEqual(placeholder?.forDay, '1970-01-01');
    assert.deepStrictEqual(await claimAnonymousBuild({ today: '2036-03-10' }), { claimed: false, inserted: false });
    // The lease runs out: the next read claims again (the UPDATE branch, inserted: false). No stuck day.
    await ageLease();
    assert.ok(ANONYMOUS_BUILD_LEASE_SECONDS < 3600);
    assert.deepStrictEqual(await claimAnonymousBuild({ today: '2036-03-10' }), { claimed: true, inserted: false });
    assert.strictEqual(await rowCount(), 1, 'a claim never adds a second row');
  });

  await t.test('write: strings and dates round trip, built_by and daily_run_at, empty list stored as {}', async () => {
    const generatedAt = new Date('2036-03-10T05:00:00.123Z');
    assert.strictEqual(await writeAnonymousBucket({ lists: { anytime: [A, B, C], today: [], next7: [C, A] }, forDay: '2036-03-10', generatedAt, builtBy: 'INLINE' }), true);
    const row = await readAnonymousRow('ANYTIME');
    assert.deepStrictEqual(row, { ids: [A, B, C], forDay: '2036-03-10', algoVersion: DISCOVERY_ALGO_VERSION, generatedAt, soonIds: [] });
    assert.deepStrictEqual((await readAnonymousPrevious()).dayAdded, [0, 0, 0]);
    assert.deepStrictEqual((await readAnonymousRow('TODAY'))?.ids, []);
    assert.deepStrictEqual((await readAnonymousRow('NEXT_7_DAYS'))?.ids, [C, A]);
    const [meta] = (await db.select({ builtBy: discoveryBuckets.builtBy, dailyRunAt: discoveryBuckets.dailyRunAt, userId: discoveryBuckets.userId }).from(discoveryBuckets).where(sql`user_id IS NULL`));
    assert.deepStrictEqual(meta, { builtBy: 'INLINE', dailyRunAt: null, userId: null });
  });

  await t.test('soon ids, the new-ids count of the day and the area round trip', async () => {
    await writeAnonymousBucket({ lists: { anytime: [A, B], today: [], next7: [C] }, soonIds: [B, C], dayAdded: [2, 0, 1], forDay: '2036-03-10', generatedAt: new Date('2036-03-10T05:00:00.500Z'), builtBy: 'INLINE' });
    assert.deepStrictEqual((await readAnonymousRow('ANYTIME'))?.soonIds, [B, C]);
    assert.deepStrictEqual(await readAnonymousPrevious(), { lists: { anytime: [A, B], today: [], next7: [C] }, forDay: '2036-03-10', dayAdded: [2, 0, 1] });
    const [meta] = await db.select({ areaKey: discoveryBuckets.areaKey }).from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(meta.areaKey, 'all');
    await writeAnonymousBucket({ lists: { anytime: [A, B, C], today: [], next7: [C, A] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T05:00:00.600Z'), builtBy: 'INLINE' });
  });

  await t.test('a fresh row for the day is not claimed; another day or another algo_version is (after the lease)', async () => {
    await ageLease();
    assert.deepStrictEqual(await claimAnonymousBuild({ today: '2036-03-10' }), { claimed: false, inserted: false }, 'a row for today with the current version');
    assert.strictEqual((await claimAnonymousBuild({ today: '2036-03-11' })).claimed, true, 'a row for an earlier day');
    await ageLease();
    await db.execute(sql`UPDATE discovery_buckets SET algo_version = ${DISCOVERY_ALGO_VERSION + 1}, updated_at = now() - interval '1 hour' WHERE user_id IS NULL`);
    assert.strictEqual((await claimAnonymousBuild({ today: '2036-03-10' })).claimed, true, 'another algo_version');
  });

  await t.test('a write wins only over an older generated_at; daily_run_at only when passed; the row is never doubled', async () => {
    const newer = new Date('2036-03-10T06:00:00.000Z');
    await writeAnonymousBucket({ lists: { anytime: [B], today: [B], next7: [B] }, forDay: '2036-03-10', generatedAt: newer, builtBy: 'DAILY', dailyRunAt: newer });
    const older = await writeAnonymousBucket({ lists: { anytime: [C], today: [C], next7: [C] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T05:30:00.000Z'), builtBy: 'INLINE' });
    assert.strictEqual(older, false, 'an older write is skipped');
    assert.deepStrictEqual((await readAnonymousRow('ANYTIME'))?.ids, [B]);
    // A later INLINE write does not clear or move daily_run_at.
    await writeAnonymousBucket({ lists: { anytime: [A], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T07:00:00.000Z'), builtBy: 'INLINE' });
    const [meta] = await db.select({ dailyRunAt: discoveryBuckets.dailyRunAt, builtBy: discoveryBuckets.builtBy }).from(discoveryBuckets).where(sql`user_id IS NULL`);
    assert.strictEqual(meta.dailyRunAt?.toISOString(), newer.toISOString());
    assert.strictEqual(meta.builtBy, 'INLINE');
    assert.strictEqual(await rowCount(), 1);
  });

  await t.test('two writes started together leave one row', async () => {
    await deleteRow();
    const base = { lists: { anytime: [A], today: [], next7: [] }, forDay: '2036-03-10', builtBy: 'INLINE' as const };
    // Two statements in flight only (four or more on the one connection are unsafe).
    await Promise.all([
      writeAnonymousBucket({ ...base, generatedAt: new Date('2036-03-10T05:00:00.000Z') }),
      writeAnonymousBucket({ ...base, generatedAt: new Date('2036-03-10T05:00:01.000Z') }),
    ]);
    assert.strictEqual(await rowCount(), 1);
  });

  await t.test('readAnonymousDailyRunAt (Story 15.11): null with no row, null for a row never built by the daily run, the time (to the millisecond) after a daily write', async () => {
    await deleteRow();
    assert.strictEqual(await readAnonymousDailyRunAt(), null);
    const generatedAt = new Date('2036-03-10T05:00:00.000Z');
    await writeAnonymousBucket({ lists: { anytime: [A], today: [], next7: [] }, forDay: '2036-03-10', generatedAt, builtBy: 'INLINE' });
    assert.strictEqual(await readAnonymousDailyRunAt(), null);
    const dailyRunAt = new Date('2036-03-10T05:01:02.345Z');
    await writeAnonymousBucket({ lists: { anytime: [A], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date('2036-03-10T05:01:02.345Z'), builtBy: 'DAILY', dailyRunAt });
    assert.strictEqual((await readAnonymousDailyRunAt())?.toISOString(), dailyRunAt.toISOString());
  });
});
