import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@festgrid/database';
import { users, scoutFilters } from '@festgrid/database';
import { ScoutFilterCapReachedError } from '@festgrid/domain/scout';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import {
  createScoutFilter,
  changeScoutFilterDeletion,
  listScoutFilters,
  ScoutFilterNotFoundError,
  ScoutFilterUserGoneError,
} from './scout-filter-store.js';

// Story 16.6 (AC 7): the cap holds under concurrency. The app's `db` is one connection (`max: 1`), so two calls on it never overlap: the
// race is made with a second client of several connections, passed to the store as `database`.
const parts = (keyword: string): ScoutFilterParts => ({ types: [], categories: [], keyword, time: null, location: null });

test('Scout filter store: the cap under concurrency (real database, several connections)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const originalCap = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  const raceClient = postgres(process.env.DATABASE_URL as string, { max: 12, prepare: false, idle_timeout: 5 });
  const raceDb = drizzle(raceClient, { schema }) as unknown as typeof db;
  const ids: string[] = [];
  const mk = async (label: string, role: 'user' | 'moderator' = 'user') => {
    const [u] = await db.insert(users).values({ email: `scout-store-${label}-${suffix}@example.test`, role } as any).returning();
    ids.push(u.id);
    return u;
  };
  t.after(async () => {
    if (originalCap === undefined) delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    else process.env.MAX_SCOUT_FILTERS_FREE_USER = originalCap;
    await raceClient.end({ timeout: 5 });
    if (ids.length > 0) await db.delete(users).where(inArray(users.id, ids));
  });
  process.env.MAX_SCOUT_FILTERS_FREE_USER = '3';
  const activeCount = async (userId: string) => (await db.select().from(scoutFilters).where(and(eq(scoutFilters.userId, userId), activeOnly(scoutFilters)))).length;
  const settle = (promises: Array<Promise<unknown>>) => Promise.allSettled(promises);
  const isCapRefusal = (r: PromiseSettledResult<unknown>) => r.status === 'rejected' && r.reason instanceof ScoutFilterCapReachedError;

  await t.test('two simultaneous creates at cap minus one: exactly one succeeds and one is refused', async () => {
    const user = await mk('two');
    await createScoutFilter({ userId: user.id, parts: parts('a') });
    await createScoutFilter({ userId: user.id, parts: parts('b') });
    const results = await settle([
      createScoutFilter({ userId: user.id, parts: parts('c'), database: raceDb }),
      createScoutFilter({ userId: user.id, parts: parts('d'), database: raceDb }),
    ]);
    assert.strictEqual(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.strictEqual(results.filter(isCapRefusal).length, 1);
    assert.strictEqual(await activeCount(user.id), 3);
  });

  await t.test('a create and a restore at the same moment at cap minus one: one wins, the other is refused', async () => {
    const user = await mk('restore');
    const first = await createScoutFilter({ userId: user.id, parts: parts('a') });
    await createScoutFilter({ userId: user.id, parts: parts('b') });
    const third = await createScoutFilter({ userId: user.id, parts: parts('c') });
    await changeScoutFilterDeletion({ userId: user.id, id: third.row.id, action: 'DELETE' }); // 2 active, cap 3
    const results = await settle([
      createScoutFilter({ userId: user.id, parts: parts('d'), database: raceDb }),
      changeScoutFilterDeletion({ userId: user.id, id: third.row.id, action: 'RESTORE', database: raceDb }),
    ]);
    assert.strictEqual(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.strictEqual(results.filter(isCapRefusal).length, 1);
    assert.strictEqual(await activeCount(user.id), 3);
    assert.ok(first.row.position < third.row.position);
  });

  await t.test('ten simultaneous creates never leave more than the cap active, with distinct increasing positions', async () => {
    const user = await mk('ten');
    const results = await settle(Array.from({ length: 10 }, (_, i) => createScoutFilter({ userId: user.id, parts: parts(`k${i}`), database: raceDb })));
    const ok = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof createScoutFilter>>> => r.status === 'fulfilled');
    assert.strictEqual(ok.length, 3);
    assert.strictEqual(results.filter(isCapRefusal).length, 7);
    assert.strictEqual(await activeCount(user.id), 3);
    const positions = (await db.select({ p: scoutFilters.position }).from(scoutFilters).where(eq(scoutFilters.userId, user.id))).map((r) => r.p).sort((a, b) => a - b);
    assert.deepStrictEqual(positions, [1, 2, 3]);
  });

  await t.test('a moderator is exempt under concurrency', async () => {
    const mod = await mk('mod', 'moderator');
    const results = await settle(Array.from({ length: 8 }, (_, i) => createScoutFilter({ userId: mod.id, parts: parts(`m${i}`), database: raceDb })));
    assert.strictEqual(results.filter((r) => r.status === 'fulfilled').length, 8);
    assert.strictEqual(await activeCount(mod.id), 8);
    const positions = (await db.select({ p: scoutFilters.position }).from(scoutFilters).where(eq(scoutFilters.userId, mod.id))).map((r) => r.p).sort((a, b) => a - b);
    assert.deepStrictEqual(positions, [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  await t.test('creates of different users do not block each other and keep separate positions', async () => {
    const [a, b] = [await mk('sep-a'), await mk('sep-b')];
    await settle([createScoutFilter({ userId: a.id, parts: parts('x'), database: raceDb }), createScoutFilter({ userId: b.id, parts: parts('y'), database: raceDb })]);
    assert.deepStrictEqual([await activeCount(a.id), await activeCount(b.id)], [1, 1]);
  });

  await t.test('a deleted user (no user row) is refused and writes nothing', async () => {
    const user = await mk('gone');
    await db.delete(users).where(eq(users.id, user.id));
    await assert.rejects(createScoutFilter({ userId: user.id, parts: parts('z') }), ScoutFilterUserGoneError);
    await assert.rejects(changeScoutFilterDeletion({ userId: user.id, id: '00000000-0000-4000-8000-000000000001', action: 'DELETE' }), ScoutFilterUserGoneError);
    assert.strictEqual((await db.select().from(scoutFilters).where(eq(scoutFilters.userId, user.id))).length, 0);
  });

  await t.test('listScoutFilters orders by position then id and leaves deleted rows out; an unknown id on delete is not found', async () => {
    const user = await mk('list');
    const one = await createScoutFilter({ userId: user.id, parts: parts('1') });
    const two = await createScoutFilter({ userId: user.id, parts: parts('2') });
    await changeScoutFilterDeletion({ userId: user.id, id: one.row.id, action: 'DELETE' });
    assert.deepStrictEqual((await listScoutFilters(user.id)).map((r) => r.row.id), [two.row.id]);
    await assert.rejects(changeScoutFilterDeletion({ userId: user.id, id: '00000000-0000-4000-8000-000000000002', action: 'DELETE' }), ScoutFilterNotFoundError);
  });

  await t.test('delete and restore: a row the sweep removes between the read and the UPDATE is NOT_FOUND, not a TypeError, and a state-changed row is not written', async () => {
    const user = await mk('sweep');
    const one = await createScoutFilter({ userId: user.id, parts: parts('s1') });
    // The seam: the transaction handed to the store runs `before()` (the sweep's delete, on the second client: the app's `db` has one
    // connection, held by the transaction) just before its UPDATE.
    const withHook = (before: () => Promise<void>): typeof db =>
      ({
        transaction: (cb: (tx: any) => Promise<unknown>) =>
          db.transaction((tx) =>
            cb(
              new Proxy(tx, {
                get(target: any, prop) {
                  if (prop !== 'update') return typeof target[prop] === 'function' ? target[prop].bind(target) : target[prop];
                  return (...args: unknown[]) => {
                    const builder = target.update(...args);
                    const wrap = (b: any): any =>
                      new Proxy(b, {
                        get(bt, bp) {
                          if (bp === 'returning') return async (...a: unknown[]) => { await before(); return bt.returning(...a); };
                          return typeof bt[bp] === 'function' ? (...a: unknown[]) => { const r = bt[bp](...a); return r !== null && typeof r === 'object' ? wrap(r) : r; } : bt[bp];
                        },
                      });
                    return wrap(builder);
                  };
                },
              }),
            ),
          ),
      }) as unknown as typeof db;
    const sweep = async () => { await raceDb.delete(scoutFilters).where(eq(scoutFilters.id, one.row.id)); };
    await assert.rejects(changeScoutFilterDeletion({ userId: user.id, id: one.row.id, action: 'DELETE', database: withHook(sweep) }), ScoutFilterNotFoundError);
    assert.strictEqual((await db.select().from(scoutFilters).where(eq(scoutFilters.id, one.row.id))).length, 0);
    // State guard: another writer restores the row between the read and a DELETE's UPDATE; the DELETE must not stamp it again.
    const two = await createScoutFilter({ userId: user.id, parts: parts('s2') });
    await changeScoutFilterDeletion({ userId: user.id, id: two.row.id, action: 'DELETE' });
    const restoreBehind = async () => { await raceDb.update(scoutFilters).set({ deletedAt: null }).where(eq(scoutFilters.id, two.row.id)); };
    await assert.rejects(changeScoutFilterDeletion({ userId: user.id, id: two.row.id, action: 'RESTORE', database: withHook(restoreBehind) }), ScoutFilterNotFoundError);
  });
});
