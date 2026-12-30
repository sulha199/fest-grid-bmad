import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@festgrid/database';
import { users, scoutFilters, featureInterests } from '@festgrid/database';
import type { FeatureInterestChange } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import { changeScoutFilterDeletion, ScoutFilterNotFoundError, ScoutFilterStateTransitionError, setScoutFilterNotification } from './scout-filter-store.js';
import { lockUserRow } from '../subscriptions/subscription-cap.js';
import { SCOUT_NOTIFICATION_FEATURE_ID } from './sync-notification-interest.js';

// Story 16.11 (A7, AD-73 rule 7): two changes of one user at the same moment, on a real database with several connections (the app's `db`
// is `max: 1`, so a second client is passed as `database`). The lock on the user row is what makes the entry and the bells agree.
//  - Overlapped rounds: both calls start from ONE gate promise and each round asserts the two calls really overlapped in time (each started
//    before the other ended); the spread of results over the rounds is printed.
//  - Forced-order rounds: a third connection holds the user lock while both calls queue behind it, in a chosen order, so BOTH orderings of a pair
//    are exercised on purpose (not left to luck), and each call is shown to wait for the lock: the test polls `pg_stat_activity` until the
//    backend of that call waits on a lock (`wait_event_type = 'Lock'`), so no step depends on the clock. Remove `lockUserRow` from a writer and
//    its call finishes instead of waiting, which fails the round at once (this replaces the former by-hand check of A7).
//    The overlap check of the overlapped rounds (JS `performance.now()` spans) is weak evidence of overlap in the database; the forced rounds are the real proof.
// `lock_timeout` on the race client makes a stuck lock fail fast instead of hanging the run.
const ROUNDS = 6;
const LOCK_TIMEOUT_MS = 10_000;
const POLL_DEADLINE_MS = 15_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Polls a condition (never a fixed wait for an outcome) and fails when it does not hold within the deadline. */
const until = async (label: string, condition: () => Promise<boolean>) => {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  while (!(await condition())) {
    assert.ok(Date.now() < deadline, `timed out waiting for: ${label}`);
    await sleep(20);
  }
};

test('Scout bell: simultaneous changes of one user keep the entry equal to the bells (real database, several connections)', async (t) => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL must be set: the race needs a real database');
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const ids: string[] = [];
  const originalCap = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  process.env.MAX_SCOUT_FILTERS_FREE_USER = '10';
  const appName = `scout-bell-race-${suffix}`;
  const raceClient = postgres(process.env.DATABASE_URL as string, { max: 12, prepare: false, idle_timeout: 5, connection: { lock_timeout: LOCK_TIMEOUT_MS, application_name: appName } });
  // Warm the pool: the client opens connections lazily, and a cold connection must not decide which call reaches the lock first.
  await Promise.all(Array.from({ length: 12 }, () => raceClient`select pg_sleep(0.05)`));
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
  /** An active filter whose bell is on, with the entry made the way production makes it. */
  const mkBellOn = async (userId: string) => {
    const f = await mkFilter(userId, false);
    await setScoutFilterNotification({ userId, id: f, requested: true });
    return f;
  };
  const entryCount = async (userId: string) => (await db.select().from(featureInterests).where(and(eq(featureInterests.userId, userId), eq(featureInterests.featureId, SCOUT_NOTIFICATION_FEATURE_ID)))).length;
  const assertEntryMatchesBells = async (userId: string, label: string) => {
    const rows = await db.select().from(scoutFilters).where(eq(scoutFilters.userId, userId));
    assert.strictEqual(await entryCount(userId), rows.some((r) => r.deletedAt === null && r.notificationRequested) ? 1 : 0, label);
  };
  type Answer = { interestChange: FeatureInterestChange };
  const bellOf = (userId: string, id: string, requested: boolean) => (): Promise<Answer> => setScoutFilterNotification({ userId, id, requested, database: raceDb });
  const changeOf = (userId: string, id: string, action: 'DELETE' | 'RESTORE') => (): Promise<Answer> => changeScoutFilterDeletion({ userId, id, action, database: raceDb });
  /** `interestChange` of a fulfilled result, or the code of the one refusal a pair allows. */
  const outcome = (r: PromiseSettledResult<Answer>): string => {
    if (r.status === 'fulfilled') return r.value.interestChange;
    if (r.reason instanceof ScoutFilterNotFoundError) return 'NOT_FOUND';
    assert.ok(r.reason instanceof ScoutFilterStateTransitionError, `unexpected failure: ${String(r.reason)}`);
    return 'INVALID_STATE_TRANSITION';
  };

  /** Both calls start from one gate promise; asserts they overlapped in time. Returns the two results in the order given. */
  const overlapped = async (label: string, a: () => Promise<Answer>, b: () => Promise<Answer>) => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const spans = [{ start: 0, end: 0 }, { start: 0, end: 0 }];
    const timed = (i: number, call: () => Promise<Answer>) => gate.then(async () => {
      spans[i].start = performance.now();
      try { return await call(); } finally { spans[i].end = performance.now(); }
    });
    const pending = [timed(0, a), timed(1, b)];
    open();
    const results = await Promise.allSettled(pending);
    assert.ok(spans[0].start < spans[1].end && spans[1].start < spans[0].end, `${label}: the two calls did not overlap in time`);
    return results;
  };

  /** Backends of the race client that wait on a lock right now. */
  const waitingOnLock = async (): Promise<number> => {
    const rows = await raceClient`select count(*)::int as n from pg_stat_activity where application_name = ${appName} and wait_event_type = 'Lock'`;
    return Number(rows[0].n);
  };

  /**
   * A third connection holds the user lock; `first` then `second` are started one at a time, each only after the one before is seen waiting on
   * the lock in `pg_stat_activity` (so the queue order is the order given, whatever the speed of the connections); asserts both wait, then releases.
   * The lock is released and every call awaited in `finally`, so a failed assertion never ends as a hang or an unhandled rejection.
   */
  const queued = async (label: string, userId: string, first: () => Promise<Answer>, second: () => Promise<Answer>) => {
    let locked!: () => void;
    let release!: () => void;
    const hasLock = new Promise<void>((resolve) => { locked = resolve; });
    const held = new Promise<void>((resolve) => { release = resolve; });
    const holder = raceDb.transaction(async (tx) => { await lockUserRow(tx, userId); locked(); await held; });
    holder.catch(() => { /* awaited in finally */ });
    const settled = [false, false];
    const pending: Array<Promise<Answer>> = [];
    try {
      await hasLock;
      for (const [i, call] of [first, second].entries()) {
        const p = call().finally(() => { settled[i] = true; });
        p.catch(() => { /* collected with allSettled below */ });
        pending.push(p);
        await until(`${label}: call ${i + 1} waits for the user lock (or finishes)`, async () => settled[i] || (await waitingOnLock()) >= i + 1);
        assert.ok(!settled[i], `${label}: call ${i + 1} finished while the user lock was held elsewhere: it does not take lockUserRow`);
        assert.strictEqual(await waitingOnLock(), i + 1, `${label}: ${i + 1} call(s) should wait on the lock`);
      }
    } finally {
      release();
      await holder;
      await Promise.allSettled(pending);
    }
    return Promise.allSettled(pending);
  };

  const spread = new Map<string, number>();
  const note = (name: string, pair: string) => spread.set(`${name} ${pair}`, (spread.get(`${name} ${pair}`) ?? 0) + 1);
  t.after(() => { console.log(`[race] results over the overlapped rounds: ${JSON.stringify(Object.fromEntries(spread))}`); });

  await t.test('two bell-ons of two filters: exactly one CREATED, one UNCHANGED, one row', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const [f1, f2] = [await mkFilter(user, false), await mkFilter(user, false)];
      const results = await overlapped(`round ${i}`, bellOf(user, f1, true), bellOf(user, f2, true));
      assert.deepStrictEqual(results.map(outcome).sort(), ['CREATED', 'UNCHANGED'], `round ${i}`);
      assert.strictEqual(await entryCount(user), 1);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('two bell-offs of the last two bells: one UNCHANGED, one REMOVED, no row', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const [f1, f2] = [await mkBellOn(user), await mkBellOn(user)];
      assert.strictEqual(await entryCount(user), 1);
      const results = await overlapped(`round ${i}`, bellOf(user, f1, false), bellOf(user, f2, false));
      assert.deepStrictEqual(results.map(outcome).sort(), ['REMOVED', 'UNCHANGED'], `round ${i}`);
      assert.strictEqual(await entryCount(user), 0);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('a bell-off of the last bell racing the delete of the same filter (overlapped, then both orders forced)', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const f = await mkBellOn(user);
      const [off, del] = await overlapped(`round ${i}`, bellOf(user, f, false), changeOf(user, f, 'DELETE'));
      // bell first: the bell removes the entry and the delete finds nothing to change; delete first: the delete removes it and the bell is refused
      const pair = [outcome(off), outcome(del)].join('/');
      assert.ok(['REMOVED/UNCHANGED', 'NOT_FOUND/REMOVED'].includes(pair), `round ${i}: ${pair}`);
      note('off/delete', pair);
      assert.strictEqual(await entryCount(user), 0);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
    const bellFirst = await mkUser();
    const f1 = await mkBellOn(bellFirst);
    const r1 = await queued('bell then delete', bellFirst, bellOf(bellFirst, f1, false), changeOf(bellFirst, f1, 'DELETE'));
    assert.deepStrictEqual(r1.map(outcome), ['REMOVED', 'UNCHANGED']);
    assert.strictEqual(await entryCount(bellFirst), 0);
    const deleteFirst = await mkUser();
    const f2 = await mkBellOn(deleteFirst);
    const r2 = await queued('delete then bell', deleteFirst, changeOf(deleteFirst, f2, 'DELETE'), bellOf(deleteFirst, f2, false));
    assert.deepStrictEqual(r2.map(outcome), ['REMOVED', 'NOT_FOUND']);
    assert.strictEqual(await entryCount(deleteFirst), 0);
  });

  await t.test('a delete racing the restore of another filter (overlapped, then both orders forced)', async () => {
    const setup = async () => {
      const user = await mkUser();
      const active = await mkBellOn(user);
      const gone = await mkFilter(user, true, true);
      assert.strictEqual(await entryCount(user), 1);
      return { user, active, gone };
    };
    for (let i = 0; i < ROUNDS; i++) {
      const { user, active, gone } = await setup();
      const [del, restore] = await overlapped(`round ${i}`, changeOf(user, active, 'DELETE'), changeOf(user, gone, 'RESTORE'));
      // delete first: REMOVED then the restore makes it again (CREATED); restore first: both see another bell (UNCHANGED, UNCHANGED)
      const pair = [outcome(del), outcome(restore)].join('/');
      assert.ok(['REMOVED/CREATED', 'UNCHANGED/UNCHANGED'].includes(pair), `round ${i}: ${pair}`);
      note('delete/restore', pair);
      assert.strictEqual(await entryCount(user), 1, 'the restored filter keeps its bell on');
      await assertEntryMatchesBells(user, `round ${i}`);
    }
    const a = await setup();
    assert.deepStrictEqual((await queued('delete then restore', a.user, changeOf(a.user, a.active, 'DELETE'), changeOf(a.user, a.gone, 'RESTORE'))).map(outcome), ['REMOVED', 'CREATED']);
    assert.strictEqual(await entryCount(a.user), 1);
    const b = await setup();
    assert.deepStrictEqual((await queued('restore then delete', b.user, changeOf(b.user, b.gone, 'RESTORE'), changeOf(b.user, b.active, 'DELETE'))).map(outcome), ['UNCHANGED', 'UNCHANGED']);
    assert.strictEqual(await entryCount(b.user), 1);
  });

  await t.test('a restore racing a bell-on of another filter (overlapped, then both orders forced)', async () => {
    const setup = async () => {
      const user = await mkUser();
      const other = await mkFilter(user, false); // active, bell off, no entry yet
      const gone = await mkFilter(user, true, true); // deleted, bell on: the restore brings the bell back
      assert.strictEqual(await entryCount(user), 0);
      return { user, other, gone };
    };
    for (let i = 0; i < ROUNDS; i++) {
      const { user, other, gone } = await setup();
      const [restore, on] = await overlapped(`round ${i}`, changeOf(user, gone, 'RESTORE'), bellOf(user, other, true));
      const pair = [outcome(restore), outcome(on)].join('/');
      assert.ok(['CREATED/UNCHANGED', 'UNCHANGED/CREATED'].includes(pair), `round ${i}: ${pair}`);
      note('restore/bell-on', pair);
      assert.strictEqual(await entryCount(user), 1);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
    const a = await setup();
    assert.deepStrictEqual((await queued('restore then bell-on', a.user, changeOf(a.user, a.gone, 'RESTORE'), bellOf(a.user, a.other, true))).map(outcome), ['CREATED', 'UNCHANGED']);
    const b = await setup();
    assert.deepStrictEqual((await queued('bell-on then restore', b.user, bellOf(b.user, b.other, true), changeOf(b.user, b.gone, 'RESTORE'))).map(outcome), ['CREATED', 'UNCHANGED']);
    assert.strictEqual(await entryCount(a.user), 1);
    assert.strictEqual(await entryCount(b.user), 1);
  });

  await t.test('a restore racing a bell-off of another filter (overlapped, then both orders forced)', async () => {
    const setup = async () => {
      const user = await mkUser();
      const other = await mkBellOn(user); // active, bell on: the entry exists
      const gone = await mkFilter(user, true, true); // deleted, bell on
      assert.strictEqual(await entryCount(user), 1);
      return { user, other, gone };
    };
    for (let i = 0; i < ROUNDS; i++) {
      const { user, other, gone } = await setup();
      const [restore, off] = await overlapped(`round ${i}`, changeOf(user, gone, 'RESTORE'), bellOf(user, other, false));
      // restore first: both see a bell (UNCHANGED, UNCHANGED); bell-off first: REMOVED, then the restore makes the entry again (CREATED)
      const pair = [outcome(restore), outcome(off)].join('/');
      assert.ok(['UNCHANGED/UNCHANGED', 'CREATED/REMOVED'].includes(pair), `round ${i}: ${pair}`);
      note('restore/bell-off', pair);
      assert.strictEqual(await entryCount(user), 1, 'the restored filter keeps its bell on');
      await assertEntryMatchesBells(user, `round ${i}`);
    }
    const a = await setup();
    assert.deepStrictEqual((await queued('restore then bell-off', a.user, changeOf(a.user, a.gone, 'RESTORE'), bellOf(a.user, a.other, false))).map(outcome), ['UNCHANGED', 'UNCHANGED']);
    const b = await setup();
    assert.deepStrictEqual((await queued('bell-off then restore', b.user, bellOf(b.user, b.other, false), changeOf(b.user, b.gone, 'RESTORE'))).map(outcome), ['REMOVED', 'CREATED']);
    assert.strictEqual(await entryCount(a.user), 1);
    assert.strictEqual(await entryCount(b.user), 1);
  });

  await t.test('two deletes of one filter: one REMOVED, one INVALID_STATE_TRANSITION, no row', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const user = await mkUser();
      const f = await mkBellOn(user);
      const results = await overlapped(`round ${i}`, changeOf(user, f, 'DELETE'), changeOf(user, f, 'DELETE'));
      assert.deepStrictEqual(results.map(outcome).sort(), ['INVALID_STATE_TRANSITION', 'REMOVED'], `round ${i}`);
      assert.strictEqual(await entryCount(user), 0);
      await assertEntryMatchesBells(user, `round ${i}`);
    }
  });

  await t.test('another user\'s simultaneous change never touches this entry', async () => {
    const [a, b] = [await mkUser(), await mkUser()];
    const [fa, fb] = [await mkFilter(a, false), await mkFilter(b, false)];
    await Promise.all([bellOf(a, fa, true)(), bellOf(b, fb, true)()]);
    await Promise.all([bellOf(b, fb, false)(), bellOf(a, fa, true)()]);
    assert.deepStrictEqual([await entryCount(a), await entryCount(b)], [1, 0]);
  });
});
