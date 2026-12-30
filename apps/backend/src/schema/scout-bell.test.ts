import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { and, eq, inArray } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { users, scoutFilters, userLocations, featureInterests } from '@festgrid/database';

// Story 16.11 part A (AD-74 rule 5, contracts 7.1): the bell, through yoga with a mocked session and a real database. Every assertion on the
// entry reads the table, not only the answer.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any, maskedErrors: false });

async function gql(query: string, variables?: Record<string, unknown>) {
  const res = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json() as Promise<any>;
}

const FIELDS = `id position keyword notificationRequested updatedAt deletedAt location { kind radiusMeters locationPreferenceId label coordinates { lat lng } }`;
const CREATE = `mutation($input: ScoutFilterInput!) { createScoutFilter(input: $input) { ${FIELDS} } }`;
const UPDATE = `mutation($id: ID!, $input: ScoutFilterInput!) { updateScoutFilter(id: $id, input: $input) { ${FIELDS} } }`;
const DELETE = `mutation($id: ID!, $action: SoftDeleteAction!) { deleteScoutFilter(id: $id, action: $action) { interestChange filter { ${FIELDS} } } }`;
const BELL = `mutation($id: ID!, $requested: Boolean!) { setScoutFilterNotification(id: $id, requested: $requested) { interestChange filter { ${FIELDS} } } }`;
const SET_INTEREST = `mutation($featureId: String!, $interested: Boolean!) { setFeatureInterest(featureId: $featureId, interested: $interested) { change } }`;

const BELL_ID = 'scout_filter_notification';
const SECRET_KEYWORD = 'zzbellsecretkeywordzz';
const SECRET_LABEL = 'Bell Secret Place 4417';

test('Scout bell (yoga + real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const userIds: string[] = [];
  const originalCap = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  const mk = async (label: string, role: 'user' | 'moderator' = 'user') => {
    const [u] = await db.insert(users).values({ email: `scout-bell-${label}-${suffix}@example.test`, role } as any).returning();
    userIds.push(u.id);
    return u;
  };
  t.after(async () => {
    mockUser = null;
    enableQueryDebug(false);
    if (originalCap === undefined) delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    else process.env.MAX_SCOUT_FILTERS_FREE_USER = originalCap;
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds)); // both tables go by ON DELETE CASCADE
  });
  process.env.MAX_SCOUT_FILTERS_FREE_USER = '3';

  const userA = await mk('a');
  const userB = await mk('b');
  const moderator = await mk('mod', 'moderator');
  const as = (u: any) => { mockUser = { userId: u.id, role: u.role }; };
  const entryCount = async (userId: string) => (await db.select().from(featureInterests).where(and(eq(featureInterests.userId, userId), eq(featureInterests.featureId, BELL_ID)))).length;
  const rowOf = async (id: string) => (await db.select().from(scoutFilters).where(eq(scoutFilters.id, id)))[0];
  /** Filters and the bell entry together: deleting filters straight in the table would leave an entry that no bell explains. */
  const clear = async (userId: string) => { await db.delete(scoutFilters).where(eq(scoutFilters.userId, userId)); await db.delete(featureInterests).where(eq(featureInterests.userId, userId)); };
  const make = async (keyword: string): Promise<string> => (await gql(CREATE, { input: { keyword } })).data.createScoutFilter.id;
  const bell = async (id: string, requested: boolean) => {
    const res = await gql(BELL, { id, requested });
    assert.deepStrictEqual(res.errors, undefined);
    assert.strictEqual(res.data.setScoutFilterNotification.filter.notificationRequested, requested);
    return res.data.setScoutFilterNotification.interestChange as string;
  };
  /** The rule of AD-74 rule 5, read from the tables. */
  const assertEntryMatchesBells = async (userId: string, label: string) => {
    const rows = await db.select().from(scoutFilters).where(eq(scoutFilters.userId, userId));
    const expected = rows.some((r) => r.deletedAt === null && r.notificationRequested) ? 1 : 0;
    assert.strictEqual(await entryCount(userId), expected, label);
  };

  await t.test('signed out: UNAUTHENTICATED and nothing written', async () => {
    mockUser = null;
    const before = (await db.select().from(featureInterests)).length;
    const res = await gql(BELL, { id: '00000000-0000-4000-8000-000000000001', requested: true });
    assert.strictEqual(res.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual((await db.select().from(featureInterests)).length, before);
  });

  await t.test('A6: the entry exists if and only if an active filter has its bell on, after every step', async () => {
    as(userA);
    await clear(userA.id);
    const f1 = await make('one');
    const f2 = await make('two');
    const f3 = await make('three');
    const step = async (label: string, change: string, expected: string) => {
      assert.strictEqual(change, expected, label);
      await assertEntryMatchesBells(userA.id, label);
    };
    await step('first bell on', await bell(f1, true), 'CREATED');
    assert.strictEqual(await entryCount(userA.id), 1);
    await step('second bell on', await bell(f2, true), 'UNCHANGED');
    await step('one of two bells off', await bell(f1, false), 'UNCHANGED');
    assert.strictEqual(await entryCount(userA.id), 1, 'the row stays');
    await step('the last bell off', await bell(f2, false), 'REMOVED');
    assert.strictEqual(await entryCount(userA.id), 0);

    // a bell set to the value it already has: no row change, `updatedAt` stays, the entry is still right
    const before = await rowOf(f3);
    await step('equal value (off)', await bell(f3, false), 'UNCHANGED');
    assert.strictEqual((await rowOf(f3)).updatedAt.getTime(), before.updatedAt.getTime());
    await step('bell on', await bell(f3, true), 'CREATED');
    assert.ok((await rowOf(f3)).updatedAt.getTime() >= before.updatedAt.getTime());
    const onRow = await rowOf(f3);
    await step('equal value (on)', await bell(f3, true), 'UNCHANGED');
    assert.strictEqual((await rowOf(f3)).updatedAt.getTime(), onRow.updatedAt.getTime(), 'an equal value writes no row');
    await bell(f3, false);

    // delete and restore
    await step('bell on before delete', await bell(f1, true), 'CREATED');
    const del = await gql(DELETE, { id: f1, action: 'DELETE' });
    await step('delete of the only bell-on filter', del.data.deleteScoutFilter.interestChange, 'REMOVED');
    assert.strictEqual(del.data.deleteScoutFilter.filter.notificationRequested, true, 'the bell value is kept while deleted');
    const restore = await gql(DELETE, { id: f1, action: 'RESTORE' });
    await step('restore of it', restore.data.deleteScoutFilter.interestChange, 'CREATED');
    assert.strictEqual(restore.data.deleteScoutFilter.filter.notificationRequested, true);

    await step('second bell on', await bell(f2, true), 'UNCHANGED');
    const delOff = await gql(DELETE, { id: f3, action: 'DELETE' });
    await step('delete of a bell-off filter while bells are on', delOff.data.deleteScoutFilter.interestChange, 'UNCHANGED');
    const delOne = await gql(DELETE, { id: f1, action: 'DELETE' });
    await step('delete of one of two bell-on filters', delOne.data.deleteScoutFilter.interestChange, 'UNCHANGED');
    const delLast = await gql(DELETE, { id: f2, action: 'DELETE' });
    await step('delete of the last bell-on filter', delLast.data.deleteScoutFilter.interestChange, 'REMOVED');
    assert.strictEqual(await entryCount(userA.id), 0);
  });

  await t.test('A6: a restore refused at the cap leaves the entry and the filter as they were (a rollback, not a sync never reached)', async () => {
    as(userA);
    await clear(userA.id);
    const first = await make('cap-first');
    await bell(first, true);
    await gql(DELETE, { id: first, action: 'DELETE' });
    assert.strictEqual(await entryCount(userA.id), 0);
    // Another active bell keeps the entry at 1 across the refused restore. If the restore's transaction committed its sync (or the sync ran
    // and was not rolled back), the entry would still be 1, so the filter row and the entry are both read: the restored filter stays deleted
    // AND the entry stays exactly as it was. A bell turned off in the same test (below) proves the sync is rolled back, not merely skipped.
    const other = await make('cap-2');
    await bell(other, true);
    assert.strictEqual(await entryCount(userA.id), 1);
    await make('cap-3');
    await make('cap-4'); // the cap is 3, so the deleted one cannot come back
    const refused = await gql(DELETE, { id: first, action: 'RESTORE' });
    assert.strictEqual(refused.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
    assert.strictEqual(await entryCount(userA.id), 1, 'the entry the other bell owns is untouched');
    const stillDeleted = await rowOf(first);
    assert.ok(stillDeleted.deletedAt, 'still deleted');
    assert.strictEqual(stillDeleted.notificationRequested, true, 'its bell value is kept');
    await assertEntryMatchesBells(userA.id, 'after the refused restore');
    // Now the only active bell goes off: the entry is 0, and a refused restore of the bell-on filter must not bring it back to 1.
    await bell(other, false);
    assert.strictEqual(await entryCount(userA.id), 0);
    const refusedAgain = await gql(DELETE, { id: first, action: 'RESTORE' });
    assert.strictEqual(refusedAgain.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
    assert.strictEqual(await entryCount(userA.id), 0, 'a refused restore never creates the entry');
    assert.ok((await rowOf(first)).deletedAt, 'still deleted');
  });

  await t.test('A6: a bell on a deleted filter is NOT_FOUND and the entry is unchanged; updateScoutFilter keeps the bell and the entry', async () => {
    as(userA);
    await clear(userA.id);
    const id = await make('upd');
    await bell(id, true);
    const upd = await gql(UPDATE, { id, input: { keyword: 'changed' } });
    assert.strictEqual(upd.data.updateScoutFilter.notificationRequested, true);
    assert.strictEqual(await entryCount(userA.id), 1);
    await gql(DELETE, { id, action: 'DELETE' });
    assert.strictEqual(await entryCount(userA.id), 0);
    const before = await rowOf(id);
    const res = await gql(BELL, { id, requested: false });
    assert.strictEqual(res.errors[0].extensions.code, 'NOT_FOUND');
    const after = await rowOf(id);
    assert.strictEqual(after.notificationRequested, true, 'a deleted filter keeps its bell value');
    assert.strictEqual(after.updatedAt.getTime(), before.updatedAt.getTime());
    assert.strictEqual(await entryCount(userA.id), 0);
  });

  await t.test('A2: a non-UUID, an unknown, a foreign and a deleted id are the same NOT_FOUND and write nothing; neither user can switch the other\'s bell', async () => {
    as(userA);
    await clear(userA.id);
    await clear(userB.id);
    const mine = await make('mine');
    as(userB);
    const theirs = await make('theirs');
    const deleted = await make('deleted');
    await gql(DELETE, { id: deleted, action: 'DELETE' });
    const tablesBefore = [(await db.select().from(scoutFilters)).length, (await db.select().from(featureInterests)).length];
    const answers: any[] = [];
    for (const id of ['not-a-uuid', '00000000-0000-4000-8000-0000000000dd', mine, deleted]) {
      for (const requested of [true, false]) answers.push(await gql(BELL, { id, requested }));
    }
    for (const a of answers) assert.strictEqual(a.errors[0].extensions.code, 'NOT_FOUND');
    assert.strictEqual(new Set(answers.map((a) => a.errors[0].message)).size, 1, 'one answer for all of them');
    assert.deepStrictEqual([(await db.select().from(scoutFilters)).length, (await db.select().from(featureInterests)).length], tablesBefore);
    assert.strictEqual((await rowOf(mine)).notificationRequested, false, 'the foreign bell is untouched');
    as(userA);
    const crossed = await gql(BELL, { id: theirs, requested: true });
    assert.strictEqual(crossed.errors[0].extensions.code, 'NOT_FOUND');
    assert.strictEqual((await rowOf(theirs)).notificationRequested, false);
    // each user's entry is their own
    await bell(mine, true);
    assert.strictEqual(await entryCount(userA.id), 1);
    assert.strictEqual(await entryCount(userB.id), 0, 'another user\'s request never makes or removes my entry');
    as(userB);
    await bell(theirs, true);
    await bell(theirs, false);
    assert.strictEqual(await entryCount(userA.id), 1, 'user B\'s bell never touched user A\'s entry');
    await assertEntryMatchesBells(userA.id, 'A');
    await assertEntryMatchesBells(userB.id, 'B');
  });

  await t.test('the filter comes back with locationPreferenceId null when its saved location is gone; a moderator\'s bell works the same', async () => {
    as(userA);
    await clear(userA.id);
    const [loc] = await db.insert(userLocations).values({
      userId: userA.id, name: 'Home', latitude: -6.2, longitude: 106.8, radius: 5000,
      locationDetails: { coordinates: { latitude: -6.2, longitude: 106.8 }, formattedAddress: 'Home', placeName: 'Home', provider: 'GEOAPIFY' },
    } as any).returning();
    const created = await gql(CREATE, { input: { location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: loc.id } } });
    const id = created.data.createScoutFilter.id;
    const withLocation = await gql(BELL, { id, requested: true });
    assert.strictEqual(withLocation.data.setScoutFilterNotification.filter.location.locationPreferenceId, loc.id);
    await db.update(userLocations).set({ deletedAt: new Date() }).where(eq(userLocations.id, loc.id));
    const gone = await gql(BELL, { id, requested: false });
    assert.strictEqual(gone.data.setScoutFilterNotification.filter.location.locationPreferenceId, null);
    as(moderator);
    await clear(moderator.id);
    const modFilter = await make('mod');
    assert.strictEqual(await bell(modFilter, true), 'CREATED');
    assert.strictEqual(await entryCount(moderator.id), 1);
  });

  await t.test('A8: setFeatureInterest still refuses the bell id (true and false) and writes nothing', async () => {
    as(userA);
    await clear(userA.id);
    const id = await make('a8');
    await bell(id, true);
    for (const interested of [true, false]) {
      const res = await gql(SET_INTEREST, { featureId: BELL_ID, interested });
      assert.strictEqual(res.errors[0].extensions.code, 'BAD_USER_INPUT');
      assert.strictEqual(await entryCount(userA.id), 1, 'the entry is the sync\'s alone');
    }
  });

  await t.test('the bell write runs a fixed small number of statements, one after another', async () => {
    as(userA);
    await clear(userA.id);
    const id = await make('count');
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await bell(id, true);
    const changed = getExecutedQueryCount();
    resetExecutedQueryCount();
    await bell(id, true);
    const equal = getExecutedQueryCount();
    enableQueryDebug(false);
    // As the driver counts them (the shape is: lock, read, update only on a change, EXISTS read, the entry write).
    // Statements run in series inside one transaction, so the numbers are stable (the delete and restore counts in scout.test.ts are pinned the same way).
    assert.strictEqual(changed, 7, 'a changed bell value: the exact number of statements');
    assert.strictEqual(equal, 6, 'an equal bell value writes no filter row: one statement fewer');
  });

  await t.test('A10: refusals and a failing request leak no keyword, label or coordinate', async () => {
    as(userA);
    await clear(userA.id);
    const created = await gql(CREATE, { input: { keyword: SECRET_KEYWORD, location: { kind: 'PICKED_PLACE', radiusMeters: 5000, label: SECRET_LABEL, coordinates: { lat: -6.1234, lng: 106.5678 } } } });
    const id = created.data.createScoutFilter.id;
    const logged: string[] = [];
    const originals = { log: console.log, error: console.error, warn: console.warn };
    console.log = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    console.warn = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    const messages: string[] = [];
    const secrets = [SECRET_KEYWORD, SECRET_LABEL, '-6.1234', '106.5678', id];
    try {
      await gql(DELETE, { id, action: 'DELETE' });
      messages.push((await gql(BELL, { id, requested: true })).errors[0].message);
      messages.push((await gql(BELL, { id: 'x', requested: true })).errors[0].message);
      mockUser = null;
      messages.push((await gql(BELL, { id, requested: true })).errors[0].message);
      as(userB);
      messages.push((await gql(BELL, { id, requested: true })).errors[0].message);
      // a user who is gone: the session is valid but the row is not
      mockUser = { userId: '00000000-0000-4000-8000-00000000abcd', role: 'user' };
      messages.push((await gql(BELL, { id, requested: true })).errors[0].message);
      // the database-error path: a driver failure whose own text carries the filter's keyword, label and coordinates
      as(userA);
      const liveId = (await gql(CREATE, { input: { keyword: SECRET_KEYWORD } })).data.createScoutFilter.id;
      const realTransaction = db.transaction;
      (db as any).transaction = async () => {
        throw Object.assign(new Error(`insert failed for ("${SECRET_KEYWORD}", "${SECRET_LABEL}", -6.1234, 106.5678, ${liveId})`), { code: '23514' });
      };
      try {
        const failed = await gql(BELL, { id: liveId, requested: true });
        assert.strictEqual(failed.errors[0].extensions.code, 'INTERNAL_SERVER_ERROR');
        assert.strictEqual(failed.errors[0].message, 'Scout filter could not be saved');
        messages.push(failed.errors[0].message);
        messages.push(JSON.stringify(failed));
      } finally {
        (db as any).transaction = realTransaction;
      }
      assert.ok(logged.some((l) => l.includes('SQLSTATE 23514')), 'the SQLSTATE code alone is logged');
      secrets.push(liveId);
    } finally {
      console.log = originals.log;
      console.error = originals.error;
      console.warn = originals.warn;
    }
    // the bell value is a request, not a secret, but no message or log line may state it either ("requested", the boolean, the column name)
    for (const text of [...messages, ...logged]) {
      assert.ok(!/notification_requested|notificationRequested|requested["']?\s*[:=]\s*(true|false)/i.test(text), `bell value in output: ${text}`);
      for (const secret of secrets) assert.ok(!text.includes(secret), `leaked ${secret}: ${text}`);
    }
  });

  await t.test('A10: a failure INSIDE the transaction (the sync\'s read, its entry write, or its shape guard) gives the fixed answer, leaks nothing and rolls the bell back', async () => {
    as(userA);
    await clear(userA.id);
    const driverError = (id: string) => Object.assign(new Error(`failed for ("${SECRET_KEYWORD}", "${SECRET_LABEL}", -6.1234, 106.5678, ${id})`), { code: '40001' });
    const faults: Array<{ name: string; make: (id: string) => Record<string, (...a: any[]) => any>; logLine: RegExp }> = [
      { name: 'the EXISTS read fails', make: (id) => ({ execute: async () => { throw driverError(id); } }), logLine: /database statement failed \(SQLSTATE 40001\)/ },
      { name: 'the entry write fails', make: (id) => ({ insert: () => { throw driverError(id); } }), logLine: /database statement failed \(SQLSTATE 40001\)/ },
      { name: 'the read returns no boolean row', make: () => ({ execute: async () => [] }), logLine: /bell sync failed: its read returned no boolean row/ },
    ];
    for (const fault of faults) {
      const id = (await gql(CREATE, { input: { keyword: SECRET_KEYWORD } })).data.createScoutFilter.id;
      const before = { bell: (await rowOf(id)).notificationRequested, entries: await entryCount(userA.id) };
      assert.deepStrictEqual(before, { bell: false, entries: 0 });
      const logged: string[] = [];
      const originals = { log: console.log, error: console.error, warn: console.warn };
      console.log = console.error = console.warn = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
      const realTransaction = db.transaction.bind(db);
      // The real transaction runs (lock, read, bell UPDATE happen for real); only the sync's statement is made to fail, so the rollback is real.
      (db as any).transaction = (callback: (tx: any) => Promise<unknown>, ...rest: unknown[]) =>
        (realTransaction as any)((tx: any) => {
          const override = fault.make(id);
          const faulty = new Proxy(tx, {
            get(target, prop) {
              if (typeof prop === 'string' && prop in override) return override[prop];
              const value = Reflect.get(target, prop, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          });
          return callback(faulty);
        }, ...rest);
      let failed: any;
      try {
        failed = await gql(BELL, { id, requested: true });
      } finally {
        (db as any).transaction = realTransaction;
        console.log = originals.log;
        console.error = originals.error;
        console.warn = originals.warn;
      }
      assert.strictEqual(failed.errors[0].extensions.code, 'INTERNAL_SERVER_ERROR', fault.name);
      assert.strictEqual(failed.errors[0].message, 'Scout filter could not be saved', fault.name);
      assert.ok(logged.some((l) => fault.logLine.test(l)), `${fault.name}: the log line names its cause: ${logged.join(' | ')}`);
      for (const text of [JSON.stringify(failed), ...logged]) {
        for (const secret of [SECRET_KEYWORD, SECRET_LABEL, '-6.1234', '106.5678', id]) assert.ok(!text.includes(secret), `${fault.name}: leaked ${secret}: ${text}`);
        assert.ok(!/notification_requested|notificationRequested|requested["']?\s*[:=]\s*(true|false)/i.test(text), `${fault.name}: bell value in output: ${text}`);
      }
      // rolled back: the bell UPDATE that ran before the failure is gone, and no entry was made
      assert.deepStrictEqual({ bell: (await rowOf(id)).notificationRequested, entries: await entryCount(userA.id) }, before, `${fault.name}: rolled back`);
    }
  });

  await t.test('a user whose row is gone is UNAUTHENTICATED and writes nothing', async () => {
    mockUser = { userId: '00000000-0000-4000-8000-00000000abce', role: 'user' };
    const before = (await db.select().from(featureInterests)).length;
    const res = await gql(BELL, { id: '00000000-0000-4000-8000-0000000000ee', requested: true });
    assert.strictEqual(res.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual((await db.select().from(featureInterests)).length, before);
  });
});
