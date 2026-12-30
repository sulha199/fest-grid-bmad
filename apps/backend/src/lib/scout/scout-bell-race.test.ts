import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@festgrid/database';
import { users, scoutFilters, featureInterests } from '@festgrid/database';
import type { FeatureInterestChange } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import { changeScoutFilterDeletion, ScoutFilterNotFoundError, setScoutFilterNotification } from './scout-filter-store.js';
import { SCOUT_NOTIFICATION_FEATURE_ID } from './sync-notification-interest.js';

// Story 16.11 (A7, AD-73 rule 7): two changes of one user at the same moment, on a real database with several connections (the app's `db`
// is `max: 1`, so a second client is passed as `database`). The lock on the user row is what makes the entry and the bells agree.
const ROUNDS = 6;

test('Scout bell: simultaneous changes of one user keep the entry equal to the bells (real database, several connections)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const ids: string[] = [];
  const originalCap = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  process.env.MAX_SCOUT_FILTERS_FREE_USER = '10';
  const raceClient = postgres(process.env.DATABASE_URL as string, { max: 12, prepare: false, idle_timeout: 5 });
  const raceDb = drizzle(raceClient, { schema }) as unknown as typeof db;
  t.after(async () => {
    if (originalCap === undefined) delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    else process.env.MAX_SCOUT_FILTERS_FREE_USER = originalCap;
    await raceClient.end({ timeout: 5 });
    if (ids.length > 0) await db.delete(users).where(inArray(users.id, ids));
  });
  let counter = 0;
  const mkUser = async () => {
    const [u] = await db.insert(users).values({ email: `scout-race-${counter++}-${suffix}@example.test` } as any).returning();
    ids.push(u.id);
    return u.id;
  };
  const mkFilter = async (userId: string, bell: boolean, deleted = false) => {
    const [row] = await db.insert(scoutFilters).values({ userId, position: ++counter, keyword: 'race', notificationRequested: bell, deletedAt: deleted ? new Date() : null } as any).returning();
    return row.id;
  };
  const entryCount = async (userId: string) => (await db.select().from(featureInterests).where(and(eq(featureInterests.userId, userId), eq(featureInterests.featureId, SCOUT_NOTIFICATION_FEATURE_ID)))).length;
  const assertEntryMatchesBells = async (userId: string, label: string) => {
    const rows = await db.select().from(scoutFilters).where(eq(scoutFilters.userId, userId));
    assert.strictEqual(await entryCount(userId), rows.some((r) => r.deletedAt === null && r.notificationRequested) ? 1 : 0, label);
  };
  const bellOf = (userId: string, id: string, requested: boolean) => setScoutFilterNotification({ userId, id, requested, database: raceDb });
  const changeOf = (userId: string, id: string, action: 'DELETE' | 'RESTORE') => changeScoutFilterDeletion({ userId, id, action, database: raceDb });
  /** `interestChange` of a fulfilled result, or `'NOT_FOUND'` for the one refusal the pair allows. */
  const outcome = (r: PromiseSettledResult<{ interestChange: FeatureInterestChange }>): string => {
    if (r.status === 'fulfilled') return r.value.interestChange;
    assert.ok(r.reason instanceof ScoutFilterNotFoundError, `unexpected failure: ${String(r.reason)}`);
    return 'NOT_FOUND';
  };

  await t.test('two bell-ons of two filters: exactly one CREATED, one UNCHANGED, one row', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const [f1, f2] = [await mkFilter(user, false), await mkFilter(user, false)];
      const results = await Promise.allSettled([bellOf(user, f1, true), bellOf(user, f2, true)]);
      assert.deepStrictEqual(results.map(outcome).sort(), ['CREATED', 'UNCHANGED'], `round ${i}`);
      assert.strictEqual(await entryCount(user), 1);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('two bell-offs of the last two bells: one UNCHANGED, one REMOVED, no row', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const [f1, f2] = [await mkFilter(user, false), await mkFilter(user, false)];
      await setScoutFilterNotification({ userId: user, id: f1, requested: true });
      await setScoutFilterNotification({ userId: user, id: f2, requested: true });
      assert.strictEqual(await entryCount(user), 1);
      const results = await Promise.allSettled([bellOf(user, f1, false), bellOf(user, f2, false)]);
      assert.deepStrictEqual(results.map(outcome).sort(), ['REMOVED', 'UNCHANGED'], `round ${i}`);
      assert.strictEqual(await entryCount(user), 0);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('a bell-off of the last bell racing the delete of the same filter', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const f = await mkFilter(user, false);
      await setScoutFilterNotification({ userId: user, id: f, requested: true });
      const [off, del] = await Promise.allSettled([bellOf(user, f, false), changeOf(user, f, 'DELETE')]);
      // bell first: the bell removes the entry and the delete finds nothing to change; delete first: the delete removes it and the bell is refused
      const pair = [outcome(off), outcome(del)].join('/');
      assert.ok(['REMOVED/UNCHANGED', 'NOT_FOUND/REMOVED'].includes(pair), `round ${i}: ${pair}`);
      assert.strictEqual(await entryCount(user), 0);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('a delete racing the restore of another filter', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const active = await mkFilter(user, false);
      await setScoutFilterNotification({ userId: user, id: active, requested: true });
      const gone = await mkFilter(user, true, true);
      assert.strictEqual(await entryCount(user), 1);
      const [del, restore] = await Promise.allSettled([changeOf(user, active, 'DELETE'), changeOf(user, gone, 'RESTORE')]);
      // delete first: REMOVED then the restore makes it again (CREATED); restore first: both see another bell (UNCHANGED, UNCHANGED)
      const pair = [outcome(del), outcome(restore)].join('/');
      assert.ok(['REMOVED/CREATED', 'UNCHANGED/UNCHANGED'].includes(pair), `round ${i}: ${pair}`);
      assert.strictEqual(await entryCount(user), 1, 'the restored filter keeps its bell on');
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('another user\'s simultaneous change never touches this entry', async () => {
    const [a, b] = [await mkUser(), await mkUser()];
    const [fa, fb] = [await mkFilter(a, false), await mkFilter(b, false)];
    await Promise.all([bellOf(a, fa, true), bellOf(b, fb, true)]);
    await Promise.all([bellOf(b, fb, false), bellOf(a, fa, true)]);
    assert.deepStrictEqual([await entryCount(a), await entryCount(b)], [1, 0]);
  });
});
