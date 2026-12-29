import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { userDiscoveryState, userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../test-support/user-settings-cleanup.js';
import { DiscoveryFixtures } from '../test-support/discovery-fixtures.js';
import { recordDiscoveryRead } from './record-discovery-read.js';
import { randomUUID } from 'node:crypto';
import { isPersonalizationOnFor } from './personalization-access.js';

// Story 15.5 AC 10 and 17: `open_days` once a day, first calls only, with personalization on; an error never fails the list.
const base = { timezone: 'Asia/Jakarta', callKind: 'first' as const, returnedIds: [] as string[], personalizationOn: true };
const day = (n: number) => new Date(`2036-03-${String(n).padStart(2, '0')}T05:00:00.000Z`);

test('recordDiscoveryRead and isPersonalizationOnFor (Story 15.5)', async (t) => {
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
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];

  await t.test('a first call writes the viewer day and last_opened_at once; a repeat the same day writes nothing', async () => {
    const userId = await fixtures.user('rec-a');
    await recordDiscoveryRead({ userId, now: day(10), ...base });
    const first = await state(userId);
    assert.deepStrictEqual(first.openDays, ['2036-03-10']);
    assert.strictEqual(first.lastOpenedAt?.toISOString(), day(10).toISOString());
    await recordDiscoveryRead({ userId, now: new Date(day(10).getTime() + 3_600_000), ...base });
    const again = await state(userId);
    assert.strictEqual(again.updatedAt.toISOString(), first.updatedAt.toISOString(), 'nothing written');
    assert.strictEqual(again.lastOpenedAt?.toISOString(), day(10).toISOString());
  });

  await t.test('the day is the viewer\'s (request timezone); days are distinct, ascending and only the last 7 are kept', async () => {
    const userId = await fixtures.user('rec-b');
    // 18:00Z on the 10th is already the 11th in Jakarta, still the 10th in UTC.
    await recordDiscoveryRead({ userId, now: new Date('2036-03-10T18:00:00.000Z'), ...base });
    assert.deepStrictEqual((await state(userId)).openDays, ['2036-03-11']);
    for (const n of [12, 13, 14, 15, 16, 17, 18, 19, 20]) await recordDiscoveryRead({ userId, now: day(n), ...base });
    const days = (await state(userId)).openDays;
    assert.deepStrictEqual(days, ['2036-03-14', '2036-03-15', '2036-03-16', '2036-03-17', '2036-03-18', '2036-03-19', '2036-03-20']);
    assert.ok(days.length <= 7 && new Set(days).size === days.length);
    await recordDiscoveryRead({ userId, now: day(18), ...base }); // an older day that is still held: no write, no duplicate
    assert.deepStrictEqual((await state(userId)).openDays, days);
  });

  await t.test('a day older than the held span (the viewer\'s zone moved backwards) never makes more than 7 days; the newest 7 stay', async () => {
    const userId = await fixtures.user('rec-back');
    for (const n of [14, 15, 16, 17, 18, 19, 20]) await recordDiscoveryRead({ userId, now: day(n), ...base });
    const held = (await state(userId)).openDays;
    assert.strictEqual(held.length, 7);
    const lines: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      await recordDiscoveryRead({ userId, now: day(5), ...base }); // older than everything held: the table CHECK (at most 7) must not trip
      await recordDiscoveryRead({ userId, now: day(13), ...base }); // one day before the span
    } finally {
      console.error = originalError;
    }
    assert.deepStrictEqual(lines, [], 'no failed-record log line');
    assert.deepStrictEqual((await state(userId)).openDays, held);
    await recordDiscoveryRead({ userId, now: day(22), ...base }); // a newer day pushes the days out of its 7-day window
    assert.deepStrictEqual((await state(userId)).openDays, ['2036-03-16', '2036-03-17', '2036-03-18', '2036-03-19', '2036-03-20', '2036-03-22']);
  });

  await t.test('ids and continuation calls write nothing; switch off or the user setting off write nothing', async () => {
    const userId = await fixtures.user('rec-c');
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids' });
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'continuation' });
    assert.strictEqual(await state(userId), undefined);
    // Story 15.9: the access answer is passed in (`personalizationOn`); with it false there is no statement, whatever the call kind.
    await recordDiscoveryRead({ userId, now: day(10), ...base, personalizationOn: false, returnedIds: [randomUUID()] });
    assert.strictEqual(await state(userId), undefined);
    await db.insert(userSettings).values({ userId, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    assert.strictEqual(await isPersonalizationOnFor(userId), false);
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, userId));
    assert.strictEqual(await isPersonalizationOnFor(userId), true);
  });

  await t.test('a failing write is logged by error name and never thrown', async () => {
    const lines: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      // Not a UUID: the statement fails inside the function.
      await recordDiscoveryRead({ userId: 'not-a-uuid', now: day(10), ...base });
    } finally {
      console.error = originalError;
    }
    const line = lines.find((l) => l.includes('discovery_record_read_failed'));
    assert.ok(line);
    assert.ok(!line.includes('not-a-uuid'));
  });

  // Story 15.9 AC 9 and 10: the discovered record.
  const ids = (n: number) => Array.from({ length: n }, () => randomUUID());

  await t.test('every call kind adds its cards in shown order, distinct; a repeated id moves to the newest end', async () => {
    const userId = await fixtures.user('rec-d1');
    const [a, b, c, d] = ids(4);
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'first', returnedIds: [a, b, c] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [a, b, c]);
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: [a, d] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [b, c, a, d]);
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'continuation', returnedIds: [b] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [c, a, d, b]);
    const before = await state(userId);
    assert.deepStrictEqual(before.openDays, ['2036-03-10'], 'only the first call wrote the day');
  });

  await t.test('2,100 ids over several calls leave exactly the newest 2,000, distinct, oldest first, with no CHECK error', async () => {
    const userId = await fixtures.user('rec-d2');
    const all = ids(2100);
    for (let i = 0; i < all.length; i += 50) {
      await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: all.slice(i, i + 50) });
    }
    const held = (await state(userId)).discoveredIds;
    assert.deepStrictEqual(held, all.slice(100));
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: [all[100]] });
    const after = (await state(userId)).discoveredIds;
    assert.strictEqual(after.length, 2000);
    assert.strictEqual(after[1999], all[100]);
    assert.strictEqual(new Set(after).size, 2000);
  });

  await t.test('no card writes nothing; the discovered write leaves the buckets, inputs_changed_at and the budget alone', async () => {
    const userId = await fixtures.user('rec-d3');
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: [] });
    assert.strictEqual(await state(userId), undefined);
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'first' });
    const first = await state(userId);
    await recordDiscoveryRead({ userId, now: day(11), ...base, callKind: 'ids', returnedIds: ids(3) });
    const after = await state(userId);
    assert.strictEqual(after.discoveredIds.length, 3);
    assert.deepStrictEqual(after.openDays, first.openDays);
    assert.strictEqual(after.lastOpenedAt?.toISOString(), first.lastOpenedAt?.toISOString());
    assert.strictEqual(after.inputsChangedAt?.toISOString(), first.inputsChangedAt?.toISOString());
    assert.strictEqual(after.lastOnDemandBuildAt?.toISOString(), first.lastOnDemandBuildAt?.toISOString());
    assert.strictEqual(after.onDemandCount, first.onDemandCount);
    assert.strictEqual(after.updatedAt.toISOString(), day(11).toISOString());
  });

  await t.test('a failing open-days part does not skip the discovered part', async () => {
    // The first statement of a first call is the open-days upsert: make that one statement throw, let the next one through.
    const userId = await fixtures.user('rec-d4');
    const [a] = ids(1);
    const originalError = console.error;
    const lines: string[] = [];
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    const mutableDb = db as unknown as { execute: (...args: unknown[]) => Promise<unknown> };
    const realExecute = mutableDb.execute;
    let calls = 0;
    mutableDb.execute = (...args: unknown[]) => {
      calls += 1;
      if (calls === 1) return Promise.reject(new TypeError('forced'));
      return realExecute.apply(db, args);
    };
    try {
      await recordDiscoveryRead({ userId, now: day(10), ...base, returnedIds: [a] });
    } finally {
      mutableDb.execute = realExecute;
      console.error = originalError;
    }
    assert.ok(lines.some((l) => l.includes('"part":"OPEN_DAYS"')));
    assert.deepStrictEqual((await state(userId))?.discoveredIds, [a]);
  });

  await t.test('and the reverse: a failing discovered part does not skip the open-days part (review round 3)', async () => {
    // The second statement of a first call is the discovered upsert: make that one throw; the open-days upsert before it must already be written.
    const userId = await fixtures.user('rec-d5');
    const [a] = ids(1);
    const originalError = console.error;
    const lines: string[] = [];
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    const mutableDb = db as unknown as { execute: (...args: unknown[]) => Promise<unknown> };
    const realExecute = mutableDb.execute;
    let calls = 0;
    mutableDb.execute = (...args: unknown[]) => {
      calls += 1;
      if (calls === 2) return Promise.reject(new TypeError('forced'));
      return realExecute.apply(db, args);
    };
    try {
      await recordDiscoveryRead({ userId, now: day(10), ...base, returnedIds: [a] });
    } finally {
      mutableDb.execute = realExecute;
      console.error = originalError;
    }
    assert.strictEqual(calls, 2, 'two statements: open days, then discovered');
    assert.ok(lines.some((l) => l.includes('"part":"DISCOVERED"')));
    assert.ok(!lines.some((l) => l.includes('"part":"OPEN_DAYS"')));
    const row = await state(userId);
    assert.deepStrictEqual(row?.openDays, ['2036-03-10']);
    assert.deepStrictEqual(row?.discoveredIds, []);
  });

  await t.test('one call with more than 2,000 ids (some repeated inside the call) keeps the newest 2,000 distinct, oldest first, no CHECK error (review round 3)', async () => {
    const userId = await fixtures.user('rec-d6');
    const all = ids(2100);
    // A repeat of an early id inside the same call: it counts at its first place in the de-duplicated input, so the newest-2,000 cut is on distinct ids.
    const returned = [...all, all[0]];
    const lines: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    try {
      await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: returned });
    } finally {
      console.error = originalError;
    }
    assert.deepStrictEqual(lines, [], 'no failed-record log line');
    const held = (await state(userId)).discoveredIds;
    assert.strictEqual(held.length, 2000);
    assert.strictEqual(new Set(held).size, 2000);
    assert.deepStrictEqual(held, all.slice(100), 'the newest 2,000 of the distinct input, in shown order');
  });
  await t.test('Story 15.10 AC 6: the discovered write compares reset_at in the same statement (read before the reset writes nothing; at or after it writes)', async () => {
    const userId = await fixtures.user('rec-reset');
    const [x, y] = ids(2);
    // A reset at T plus 1 s left the record empty; a read that began at T and ends later must not refill it.
    await db.insert(userDiscoveryState).values({ userId, resetAt: new Date(day(10).getTime() + 1000), discoveredIds: [] });
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: [x] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [], 'a read before reset_at writes nothing');
    await recordDiscoveryRead({ userId, now: new Date(day(10).getTime() + 1000), ...base, callKind: 'ids', returnedIds: [x] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [x], 'a read at reset_at writes');
    await recordDiscoveryRead({ userId, now: new Date(day(10).getTime() + 2000), ...base, callKind: 'ids', returnedIds: [y] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [x, y], 'a read after reset_at writes');
    // The open-days part is not guarded: a first call before reset_at still records the day.
    await recordDiscoveryRead({ userId, now: day(9), ...base, callKind: 'first', returnedIds: [] });
    assert.ok((await state(userId)).openDays.includes('2036-03-09'));
  });

  await t.test('Story 15.10 AC 6: a user with no reset_at (and no row) writes as before', async () => {
    const userId = await fixtures.user('rec-noreset');
    const [x] = ids(1);
    await recordDiscoveryRead({ userId, now: day(10), ...base, callKind: 'ids', returnedIds: [x] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [x]);
    await recordDiscoveryRead({ userId, now: day(11), ...base, callKind: 'ids', returnedIds: [x] });
    assert.deepStrictEqual((await state(userId)).discoveredIds, [x]);
  });
});
