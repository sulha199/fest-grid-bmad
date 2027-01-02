import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { createSqlClient } from './seed';
import { loadDatabaseEnv } from './env';

// Story 16.3 (Epic 16 Scout, AD-71, scout-shared-contracts.md 3.3): the table `event_catalogue_changes`, the function
// `record_event_catalogue_change()` and the five triggers, read from and exercised on the real test database. Fixtures use fictional
// names. One seed event (with a schedule and a post) is committed once and deleted in `afterAll`; every case that writes runs in a
// transaction that is rolled back (row-count ratchet). The seed's own change rows are the harness's business (it folds them).
//
// Other test files of this package and of other packages write to the same database at the same time, so no case compares the global
// sum across statements of different snapshots: a rolled-back case runs at `repeatable read` (it sees only its own writes), and the
// overlapping-transaction case looks for the rows of its own two transaction ids.

const url = loadDatabaseEnv(__dirname).databaseUrl;
const sqlClient = createSqlClient(url);
const db = drizzle(sqlClient);
// Two more single-connection clients for the overlapping-transaction case.
const clientA = createSqlClient(url);
const clientB = createSqlClient(url);

class Rollback extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** One snapshot for the whole case (`repeatable read`): a write another test file commits meanwhile does not move the sum it reads. */
async function inRolledBackTransaction(work: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(
      async (tx) => {
        await work(tx);
        throw new Rollback();
      },
      { isolationLevel: 'repeatable read' }
    );
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

const TAG = `catalogue-16-3-${randomUUID().slice(0, 8)}`;
let eventId = '';
let scheduleId = '';
let postId = '';
let profileId = '';

async function version(tx: Tx | typeof db): Promise<number> {
  const rows = (await tx.execute(sql`select coalesce(sum(n), 0)::text as total from event_catalogue_changes`)) as unknown as Array<{ total: string }>;
  return Number(rows[0].total);
}

async function rowCount(tx: Tx): Promise<number> {
  const rows = (await tx.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id <> 0`)) as unknown as Array<{ n: number }>;
  return rows[0].n;
}

/** Which of these transaction ids have a committed change row, seen from a connection outside them. */
async function changeRows(xids: string[]): Promise<string[]> {
  const rows = (await db.execute(sql`select xact_id::text as xid from event_catalogue_changes where xact_id = any(${sql.raw(`array[${xids.map((x) => Number(x)).join(',')}]::bigint[]`)}) order by xact_id`)) as unknown as Array<{ xid: string }>;
  return rows.map((r) => r.xid);
}

/** Runs `statement` in a rolled-back transaction and returns how much the version rose. */
async function rise(statement: (tx: Tx) => Promise<unknown>): Promise<number> {
  let delta = -1;
  await inRolledBackTransaction(async (tx) => {
    const before = await version(tx);
    await statement(tx);
    delta = (await version(tx)) - before;
  });
  return delta;
}

beforeAll(async () => {
  const [profile] = (await db.execute(sql`insert into social_media_account_profiles (account_id, platform, username, display_name) values (${TAG}, 'instagram', ${TAG}, 'Catalogue Test') returning id`)) as unknown as Array<{ id: string }>;
  profileId = profile.id;
  const [post] = (await db.execute(sql`insert into posts (post_url, published_at, account_id, platform, hashtags, content) values (${`https://example.test/${TAG}`}, now(), ${profileId}, 'instagram', array['one'], 'fictional caption') returning id`)) as unknown as Array<{ id: string }>;
  postId = post.id;
  const [event] = (await db.execute(sql`insert into events (slug, event_name, location, description, post_id, extraction_ordinal) values (${`${TAG}-seed`}, ${`${TAG} Night Market`}, 'Fictional Hall', 'first', ${postId}, 0) returning id`)) as unknown as Array<{ id: string }>;
  eventId = event.id;
  const [schedule] = (await db.execute(sql`insert into schedules (slug, event_id, is_main_schedule, event_start_date, title, ticket_price) values (${`${TAG}-s`}, ${eventId}, true, '2041-05-01', 'first', 'free') returning id`)) as unknown as Array<{ id: string }>;
  scheduleId = schedule.id;
});

afterAll(async () => {
  await db.execute(sql`delete from events where id = ${eventId}`);
  await db.execute(sql`delete from posts where id = ${postId}`);
  await db.execute(sql`delete from social_media_account_profiles where id = ${profileId}`);
  await sqlClient.end();
  await clientA.end();
  await clientB.end();
});

test('the table, its base row, row level security and the function match the contract', async () => {
  const columns = (await db.execute(sql`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name = 'event_catalogue_changes' order by ordinal_position`)) as unknown as Array<Record<string, string>>;
  expect(columns).toEqual([
    { column_name: 'xact_id', data_type: 'bigint', is_nullable: 'NO', column_default: null },
    { column_name: 'n', data_type: 'bigint', is_nullable: 'NO', column_default: '1' },
  ]);
  const base = (await db.execute(sql`select xact_id::text, n::text from event_catalogue_changes where xact_id = 0`)) as unknown as Array<{ xact_id: string; n: string }>;
  expect(base).toHaveLength(1);
  const rls = (await db.execute(sql`select relrowsecurity from pg_class where relname = 'event_catalogue_changes'`)) as unknown as Array<{ relrowsecurity: boolean }>;
  expect(rls[0].relrowsecurity).toBe(true);
  const policies = (await db.execute(sql`select count(*)::int as n from pg_policies where tablename = 'event_catalogue_changes'`)) as unknown as Array<{ n: number }>;
  expect(policies[0].n).toBe(0);
  const indexes = (await db.execute(sql`select count(*)::int as n from pg_indexes where tablename = 'event_catalogue_changes'`)) as unknown as Array<{ n: number }>;
  expect(indexes[0].n).toBe(1); // the primary key only
  const fn = (await db.execute(sql`select prosecdef, proconfig, has_function_privilege('public', oid, 'EXECUTE') as public_can_run from pg_proc where proname = 'record_event_catalogue_change'`)) as unknown as Array<{ prosecdef: boolean; proconfig: string[]; public_can_run: boolean }>;
  expect(fn).toHaveLength(1);
  expect(fn[0].prosecdef).toBe(true);
  expect(fn[0].proconfig).toContain('search_path=""');
  expect(fn[0].public_can_run).toBe(false);
});

test('a writing transaction adds one row, however many rows it writes', async () => {
  await inRolledBackTransaction(async (tx) => {
    const before = await version(tx);
    const rowsBefore = await rowCount(tx);
    await tx.execute(sql`insert into schedules (slug, event_id, is_main_schedule, event_start_date) select ${TAG} || '-b' || g, ${eventId}, false, date '2041-06-01' + g from generate_series(1, 50) g`);
    expect(await version(tx)).toBe(before + 1);
    expect(await rowCount(tx)).toBe(rowsBefore + 1);
    // a second statement of the same transaction does not add another
    await tx.execute(sql`insert into schedules (slug, event_id, is_main_schedule, event_start_date) values (${randomUUID()}, ${eventId}, false, '2041-07-01')`);
    expect(await version(tx)).toBe(before + 1);
  });
});

test('an insert, a delete and a real change of a listed column count', async () => {
  expect(await rise((tx) => tx.execute(sql`insert into events (slug, event_name, location) values (${randomUUID()}, ${`${TAG} inserted`}, 'Fictional Hall')`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`insert into schedules (slug, event_id, is_main_schedule, event_start_date) values (${randomUUID()}, ${eventId}, false, '2041-08-01')`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`delete from schedules where id = ${scheduleId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`delete from events where id = ${eventId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update events set event_name = ${`${TAG} renamed`} where id = ${eventId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update events set deleted_at = now() where id = ${eventId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update events set categories = array['MUSIC'] where id = ${eventId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update schedules set event_start_date = '2041-05-02' where id = ${scheduleId}`))).toBe(1);
  // Story 18.1 (AD-71 rule 5 as amended): the title is listed, so a real change counts
  expect(await rise((tx) => tx.execute(sql`update schedules set title = 'changed' where id = ${scheduleId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update schedules set is_display = not is_display where id = ${scheduleId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update schedules set latitude = -6.2, longitude = 106.8 where id = ${scheduleId}`))).toBe(1);
  expect(await rise((tx) => tx.execute(sql`update posts set hashtags = array['two'] where id = ${postId}`))).toBe(1);
});

test('an update of a column that is not listed, to the same value, or a rolled-back write does not count', async () => {
  expect(await rise((tx) => tx.execute(sql`update events set description = 'changed' where id = ${eventId}`))).toBe(0);
  expect(await rise((tx) => tx.execute(sql`update schedules set ticket_price = 'paid' where id = ${scheduleId}`))).toBe(0);
  expect(await rise((tx) => tx.execute(sql`update posts set content = 'another fictional caption' where id = ${postId}`))).toBe(0);
  // same value on a listed column, with the column in the SET list
  expect(await rise((tx) => tx.execute(sql`update schedules set title = title where id = ${scheduleId}`))).toBe(0);
  expect(await rise((tx) => tx.execute(sql`update events set event_name = event_name, types = types where id = ${eventId}`))).toBe(0);
  expect(await rise((tx) => tx.execute(sql`update schedules set event_start_date = event_start_date, performers = performers where id = ${scheduleId}`))).toBe(0);
  expect(await rise((tx) => tx.execute(sql`update posts set hashtags = hashtags where id = ${postId}`))).toBe(0);
  // a rolled-back write is invisible afterwards: its own row is there inside the transaction and gone after the rollback
  let xid = '';
  await inRolledBackTransaction(async (tx) => {
    await tx.execute(sql`update events set event_name = ${`${TAG} never kept`} where id = ${eventId}`);
    const rows = (await tx.execute(sql`select pg_current_xact_id()::text as xid`)) as unknown as Array<{ xid: string }>;
    xid = rows[0].xid;
    const own = (await tx.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id = ${xid}::bigint`)) as unknown as Array<{ n: number }>;
    expect(own[0].n).toBe(1);
  });
  expect(await changeRows([xid])).toEqual([]);
});

test('of two overlapping transactions the one that commits last still raises the sum', async () => {
  const xidOf = async (client: typeof clientA) => (await client.unsafe('select pg_current_xact_id()::text as xid'))[0].xid as string;
  let xidA = '';
  let xidB = '';
  await clientA.unsafe('begin');
  await clientB.unsafe('begin');
  try {
    await clientA.unsafe(`update events set event_name = '${TAG} overlap A' where id = '${eventId}'`);
    await clientB.unsafe(`update posts set hashtags = array['overlap-b'] where id = '${postId}'`);
    xidA = await xidOf(clientA);
    xidB = await xidOf(clientB);
    await clientB.unsafe('commit');
    expect(await changeRows([xidA, xidB])).toEqual([xidB]); // B committed, A not yet
    await clientA.unsafe('commit');
  } catch (error) {
    await clientA.unsafe('rollback').catch(() => undefined);
    await clientB.unsafe('rollback').catch(() => undefined);
    throw error;
  }
  // A commits last and its row arrives too, although its transaction started first: the sum rose for both
  expect((await changeRows([xidA, xidB])).sort()).toEqual([xidA, xidB].sort());
});

test('a role with no right on the table can write events, schedules and posts and cannot write the table', async () => {
  await inRolledBackTransaction(async (tx) => {
    const role = `catalogue_probe_${randomUUID().slice(0, 8)}`;
    await tx.execute(sql.raw(`create role ${role} nologin bypassrls`));
    await tx.execute(sql.raw(`grant usage on schema public to ${role}`));
    await tx.execute(sql.raw(`grant select, insert, update, delete on events, schedules, posts to ${role}`));
    const before = await version(tx);
    await tx.execute(sql.raw(`set local role ${role}`));
    await tx.execute(sql`insert into events (slug, event_name, location) values (${randomUUID()}, ${`${TAG} by role`}, 'Fictional Hall')`);
    await tx.execute(sql`update events set event_name = ${`${TAG} by role 2`} where id = ${eventId}`);
    await tx.execute(sql`update posts set hashtags = array['by-role'] where id = ${postId}`);
    // Story 18.1: the new trigram index on the performers runs the IMMUTABLE function, which the role holds only through PUBLIC execute
    await tx.execute(sql`update schedules set title = ${`${TAG} by role title`}, performers = array['By Role Performer'] where id = ${scheduleId}`);
    await expect(tx.transaction(async (inner) => { await inner.execute(sql`insert into event_catalogue_changes (xact_id, n) values (1, 1)`); })).rejects.toSatisfy(
      (error: unknown) => String((error as { cause?: { message?: string } }).cause?.message ?? error).includes('permission denied')
    );
    await expect(tx.transaction(async (inner) => { await inner.execute(sql`select * from event_catalogue_changes`); })).rejects.toSatisfy(
      (error: unknown) => String((error as { cause?: { message?: string } }).cause?.message ?? error).includes('permission denied')
    );
    await tx.execute(sql.raw('reset role'));
    expect(await version(tx)).toBe(before + 1);
  });
});

test('the five triggers exist on the right tables, are enabled, and every one runs the one function', async () => {
  const rows = (await db.execute(sql`select tgname, tgrelid::regclass::text as tbl, tgenabled::text as enabled from pg_trigger where tgfoid = 'public.record_event_catalogue_change'::regproc and not tgisinternal order by tgname`)) as unknown as Array<{ tgname: string; tbl: string; enabled: string }>;
  expect(rows).toEqual([
    { tgname: 'trg_events_catalogue_insert_delete', tbl: 'events', enabled: 'O' },
    { tgname: 'trg_events_catalogue_update', tbl: 'events', enabled: 'O' },
    { tgname: 'trg_posts_catalogue_update', tbl: 'posts', enabled: 'O' },
    { tgname: 'trg_schedules_catalogue_insert_delete', tbl: 'schedules', enabled: 'O' },
    { tgname: 'trg_schedules_catalogue_update', tbl: 'schedules', enabled: 'O' },
  ]);
});
