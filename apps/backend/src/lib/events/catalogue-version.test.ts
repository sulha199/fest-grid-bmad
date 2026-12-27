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

// Story 16.3 (AC 3, 4): `readCatalogueVersion` and `compactCatalogueChanges` on the real test database. Other test files write events at
// the same time (each commit adds a change row), so the exact-equality cases run in a REPEATABLE READ transaction that is rolled back,
// and the committed cases assert only what concurrent writers cannot break (our own rows are gone, the sum never fell).

class Rollback extends Error {}
const FAKE_XIDS = [9_000_000_000_001, 9_000_000_000_002, 9_000_000_000_003]; // far above any real transaction id of a test database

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

test('a missing base row reads as 0 (a seed that emptied the table)', async () => {
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`delete from event_catalogue_changes`);
      assert.strictEqual(await readCatalogueVersion(tx), `${EVENT_SEARCH_RULES_VERSION}:0`);
      // the fold recreates the base row
      assert.strictEqual(await compactCatalogueChanges(tx), 0);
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
      const folded = await compactCatalogueChanges(tx);
      assert.ok(folded >= FAKE_XIDS.length, `folded ${folded}`);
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
  const [a, b] = await Promise.all([compactCatalogueChanges(dbA), compactCatalogueChanges(dbB)]);
  const after = await total();
  assert.ok(a + b >= manyXids.length, `every row is folded by exactly one of the two (${a} + ${b})`);
  // other test files write at the same time, so the sum can only have risen, never fallen: nothing was lost or counted twice by the two folds
  assert.ok(after >= before, `sum ${before} -> ${after}`);
  const ours = (await db.execute(sql`select count(*)::int as n from event_catalogue_changes where xact_id = any(${sql.raw(`array[${manyXids.join(',')}]::bigint[]`)})`)) as unknown as Array<{ n: number }>;
  assert.strictEqual(ours[0].n, 0, 'our rows are gone');
});

test('CATALOGUE_CHANGE_COLUMNS is the AD-71 rule 5 list', () => {
  assert.deepStrictEqual(CATALOGUE_CHANGE_COLUMNS.posts, ['hashtags']);
  assert.ok(CATALOGUE_CHANGE_COLUMNS.events.includes('deleted_at'));
  assert.ok(!CATALOGUE_CHANGE_COLUMNS.schedules.some((c) => c.startsWith('display_')), 'the generated display_* columns are not listed');
});
