import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { userDiscoveryState, userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../test-support/user-settings-cleanup.js';
import { DiscoveryFixtures } from '../test-support/discovery-fixtures.js';
import { recordDiscoveryRead } from './record-discovery-read.js';
import { isPersonalizationOnFor } from './personalization-access.js';

// Story 15.5 AC 10 and 17: `open_days` once a day, first calls only, with personalization on; an error never fails the list.
const base = { timezone: 'Asia/Jakarta', callKind: 'first' as const, returnedIds: [] as string[] };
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
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    await recordDiscoveryRead({ userId, now: day(10), ...base });
    assert.strictEqual(await state(userId), undefined);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId, personalizationEnabled: false });
    assert.strictEqual(await isPersonalizationOnFor(userId), false);
    await recordDiscoveryRead({ userId, now: day(10), ...base });
    assert.strictEqual(await state(userId), undefined);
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
});
