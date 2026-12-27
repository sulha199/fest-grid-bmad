import test from 'node:test';
import * as assert from 'node:assert';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql, inArray } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { eventCatalogueChanges } from '@festgrid/database';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { CATALOGUE_CHANGE_COLUMNS, EVENT_SEARCH_RULES_VERSION, compactCatalogueChanges, readCatalogueVersion } from './catalogue-version.js';

// Story 16.3 (AC 3, 4): `readCatalogueVersion` and `compactCatalogueChanges` on the real test database. The backend suite runs one file at
// a time (`--test-concurrency=1`), so nothing else writes an event while a test of this file runs; the cases that change rows nevertheless
// run in a transaction that is rolled back where they can, and the one committed case (two connections) cleans up its own rows.

class Rollback extends Error {}
const FAKE_XIDS = [9_000_000_000_001, 9_000_000_000_002, 9_000_000_000_003]; // far above any real transaction id of a test database

async function nonBaseRows(executor: { execute: typeof db.execute } = db): Promise<number> {
  const rows = (await executor.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id <> 0`)) as unknown as Array<{ n: number }>;
  return rows[0].n;
}

async function total(executor: { execute: typeof db.execute } = db): Promise<number> {
  const rows = (await executor.execute(sql`select coalesce(sum(n), 0)::text as total from event_catalogue_changes`)) as unknown as Array<{ total: string }>;
  return Number(rows[0].total);
}

test('readCatalogueVersion returns "<rules>:<sum>", and null with one log line when the read fails', async () => {
  const version = await readCatalogueVersion();
  assert.match(version ?? '', new RegExp(`^${EVENT_SEARCH_RULES_VERSION}:\\d+$`));
  const logged: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
  try {
    const failing = { execute: () => Promise.reject(Object.assign(new Error('secret detail'), { name: 'ConnectionError' })) };
    assert.strictEqual(await readCatalogueVersion(failing as never), null);
  } finally {
    console.error = original;
  }
  assert.strictEqual(logged.length, 1);
  assert.ok(logged[0].includes('ConnectionError') && !logged[0].includes('secret detail'));
});

test('a missing base row reads as 0, and the fold always brings the base row back (also when nothing is folded)', async () => {
  const baseRow = async (tx: typeof db) => ((await tx.execute(sql`select n::text as n from event_catalogue_changes where xact_id = 0`)) as unknown as Array<{ n: string }>).map((r) => r.n);
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`delete from event_catalogue_changes`);
      assert.strictEqual(await readCatalogueVersion(tx), `${EVENT_SEARCH_RULES_VERSION}:0`);
      // an empty table and nothing to fold: the base row is recreated, with 0
      assert.strictEqual(await compactCatalogueChanges(tx), 0);
      assert.deepStrictEqual(await baseRow(tx), ['0']);
      // an emptied table with a change row left: the row is folded into a recreated base row with the right sum
      await tx.execute(sql`delete from event_catalogue_changes where xact_id = 0`);
      await tx.insert(eventCatalogueChanges).values({ xactId: FAKE_XIDS[0], n: 5 });
      assert.strictEqual(await readCatalogueVersion(tx), `${EVENT_SEARCH_RULES_VERSION}:5`);
      assert.strictEqual(await compactCatalogueChanges(tx), 1);
      assert.deepStrictEqual(await baseRow(tx), ['5']);
      assert.strictEqual(await readCatalogueVersion(tx), `${EVENT_SEARCH_RULES_VERSION}:5`);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
});

test('compactCatalogueChanges folds every row except the base row, the sum does not change, nothing to fold gives 0', async () => {
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`set transaction isolation level repeatable read`);
      await tx.insert(eventCatalogueChanges).values(FAKE_XIDS.map((xactId, i) => ({ xactId, n: i + 2 }))).onConflictDoNothing();
      const before = await total(tx);
      // the count of rows to fold is known exactly (ours plus any real change row left by an earlier file): a fold counted twice or a
      // row missed shows here, not only in the sum
      const toFold = await nonBaseRows(tx);
      assert.ok(toFold >= FAKE_XIDS.length);
      const folded = await compactCatalogueChanges(tx);
      assert.strictEqual(folded, toFold, `folded ${folded}`);
      assert.strictEqual(await total(tx), before, 'the sum is unchanged');
      const left = (await tx.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id <> 0`)) as unknown as Array<{ n: number }>;
      assert.strictEqual(left[0].n, 0, 'only the base row is left');
      // nothing to fold: 0, and the base row is not written
      const baseBefore = (await tx.execute(sql`select xmin::text as x from event_catalogue_changes where xact_id = 0`)) as unknown as Array<{ x: string }>;
      assert.strictEqual(await compactCatalogueChanges(tx), 0);
      const baseAfter = (await tx.execute(sql`select xmin::text as x from event_catalogue_changes where xact_id = 0`)) as unknown as Array<{ x: string }>;
      assert.strictEqual(baseAfter[0].x, baseBefore[0].x, 'an empty fold writes nothing');
      assert.strictEqual(await total(tx), before);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
});

test('two compactions at once over two connections keep the sum', async (t) => {
  const url = loadBackendEnv().databaseUrl as string;
  const clientA = postgres(url, { max: 1, prepare: false });
  const clientB = postgres(url, { max: 1, prepare: false });
  const dbA = drizzle(clientA, { schema });
  const dbB = drizzle(clientB, { schema });
  const manyXids = Array.from({ length: 40 }, (_, i) => 9_100_000_000_000 + i);
  t.after(async () => {
    await db.delete(eventCatalogueChanges).where(inArray(eventCatalogueChanges.xactId, manyXids));
    await clientA.end();
    await clientB.end();
  });
  await db.insert(eventCatalogueChanges).values(manyXids.map((xactId) => ({ xactId, n: 3 }))).onConflictDoNothing();
  const before = await total();
  const toFold = await nonBaseRows();
  assert.ok(toFold >= manyXids.length);
  // A real overlap, not luck: fold A runs inside a transaction that stays open, so its deletes hold the row locks; fold B starts while
  // A is open and must WAIT for them (read from `pg_stat_activity`, not guessed from a delay), then A commits and B goes on. Without
  // the barrier two small folds run one after the other.
  const [{ pid: pidB }] = (await dbB.execute(sql`select pg_backend_pid() as pid`)) as unknown as Array<{ pid: number }>;
  let bSettled = false;
  let bDone: Promise<number> | undefined;
  let a = -1;
  try {
    a = await dbA.transaction(async (txA) => {
      const folded = await compactCatalogueChanges(txA);
      bDone = compactCatalogueChanges(dbB).finally(() => { bSettled = true; });
      for (let attempt = 0; ; attempt++) {
        const rows = (await db.execute(sql`select wait_event_type from pg_stat_activity where pid = ${pidB}`)) as unknown as Array<{ wait_event_type: string | null }>;
        if (rows[0]?.wait_event_type === 'Lock') break;
        assert.ok(!bSettled && attempt < 1000, 'fold B waits for the row locks of the open fold A');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return folded;
    });
  } finally {
    // A has ended (commit or rollback), so B can finish: never leave its statement running
    await bDone?.catch(() => undefined);
  }
  const b = await (bDone as Promise<number>);
  const after = await total();
  assert.strictEqual(a + b, toFold, `every row is folded by exactly one of the two (${a} + ${b} of ${toFold})`);
  // the suite runs one file at a time, so nothing else writes: the sum must be EXACTLY what it was (a fold counted twice raises it, a fold
  // that lost rows lowers it), and our rows' n went into the base row once
  assert.strictEqual(after, before, `sum ${before} -> ${after}`);
  const ours = (await db.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id = any(${sql.raw(`array[${manyXids.join(',')}]::bigint[]`)})`)) as unknown as Array<{ n: number }>;
  assert.strictEqual(ours[0].n, 0, 'our rows are gone');
});

test('CATALOGUE_CHANGE_COLUMNS is the AD-71 rule 5 list', () => {
  assert.deepStrictEqual(CATALOGUE_CHANGE_COLUMNS.posts, ['hashtags']);
  assert.ok(CATALOGUE_CHANGE_COLUMNS.events.includes('deleted_at'));
  assert.ok(!CATALOGUE_CHANGE_COLUMNS.schedules.some((c) => c.startsWith('display_')), 'the generated display_* columns are not listed');
});
