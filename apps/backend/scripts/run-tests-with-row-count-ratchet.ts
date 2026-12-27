// Story 0.51 (FIND-064) -- row-count ratchet.
//
// Wraps the real backend test command (unchanged argv/behavior -- `stdio: 'inherit'`) with a
// before/after COUNT(*) snapshot across every table in the schema. If any table's row count is
// higher after the run than before, the run leaked rows -- fail the wrapper non-zero even when
// every individual test passed, since that is precisely the gap that let FIND-064's leaking
// files go unnoticed: each test can pass its own assertions while the suite as a whole still
// accumulates rows run over run.
//
// Deliberately does NOT reseed, truncate, or otherwise touch the database itself (see the story's
// Dev Notes "Why not force a reseed") -- this only ever reads COUNT(*), before and after.
import { spawn } from 'node:child_process';
import { gte, inArray, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { getTablesInDeleteOrder, profileLookupAttempts, vendorCallLocks } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { compactCatalogueChanges } from '../src/lib/events/catalogue-version.js';
import { globSync } from 'node:fs';
import { filesForShard, parseShardSpec } from './shard-plan.js';

async function snapshotCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const table of getTablesInDeleteOrder()) {
    const name = getTableConfig(table).name;
    const [row] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(table);
    counts.set(name, row?.count ?? 0);
  }
  return counts;
}

// `vendor_call_locks` is not test data: the guarded vendor-call wrapper (AD-32) upserts one lease row per
// credential identity (`gemini:system`, `gemini:key:<apiKeyId>`) on every real call and, by design, never
// deletes it. Any test that reaches a vendor adapter without mocking it past the wrapper therefore leaves a
// lease behind, including from fire-and-forget calls that finish after the test's own cleanup ran -- which a
// per-test `t.after` cannot reliably catch (it passed locally and still left a row on the slower CI runner).
// So the harness removes exactly the lease keys that appeared during the run, before the final snapshot,
// and reports them so the offending file can still be found. Every other table stays strictly ratcheted.
async function snapshotLeaseKeys(): Promise<Set<string>> {
  const rows = await db.select({ lockKey: vendorCallLocks.lockKey }).from(vendorCallLocks);
  return new Set(rows.map((row) => row.lockKey));
}

async function sweepLeasesCreatedSince(before: Set<string>): Promise<void> {
  const created = [...(await snapshotLeaseKeys())].filter((key) => !before.has(key));
  if (created.length === 0) return;
  await db.delete(vendorCallLocks).where(inArray(vendorCallLocks.lockKey, created));
  console.log(`\nRow-count ratchet: swept ${created.length} vendor_call_locks lease row(s) created during the run: ${created.join(', ')}`);
}

// `profile_lookup_attempts` is an audit trail, not test data: the profile scraper chain writes one row per adapter it
// considers (2026-10-31), so any test that reaches `instagramScraperAdapter`'s profile methods without mocking the
// chain leaves rows behind, including from calls that settle after the test's own cleanup. The audit test file
// removes its own rows; this sweeps the incidental ones created since the run began, by timestamp, and reports the
// count. Every other table stays strictly ratcheted.
async function sweepProfileLookupAttemptsCreatedSince(startedAt: Date): Promise<void> {
  const swept = await db.delete(profileLookupAttempts).where(gte(profileLookupAttempts.createdAt, startedAt)).returning({ id: profileLookupAttempts.id });
  if (swept.length === 0) return;
  console.log(`\nRow-count ratchet: swept ${swept.length} profile_lookup_attempts audit row(s) created during the run`);
}

function runRealTests(): Promise<number> {
  return new Promise((resolve, reject) => {
    // The exact argv apps/backend's own "test" script ran before this wrapper existed (AC6b) --
    // a single quoted glob argv element, shell left at its Node default (false), so tsx --test's
    // own internal glob resolution behaves identically to today.
    //
    // Pass-through: any argv this wrapper itself receives (e.g. `tsx scripts/run-tests-with-row-count-ratchet.ts
    // src/lib/foo.test.ts`) replaces the default glob below, so a single file (or any other node:test
    // argv) can be ratchet-checked in isolation -- useful for bisecting a leak to one file without
    // running the whole suite.
    const passthroughArgs = process.argv.slice(2);
    // CI shards (ci.yml `backend-tests`): TEST_SHARD="2/4" runs only the files the deterministic plan in
    // shard-plan.ts assigns to shard 2 of 4, against that job's own database (so the ratchet below stays exact).
    // Unset (local runs, `pnpm run test`) runs the whole suite exactly as before. Explicit file arguments win.
    const shardEnv = process.env.TEST_SHARD;
    let testArgs: string[];
    if (passthroughArgs.length > 0) {
      testArgs = passthroughArgs;
    } else if (shardEnv) {
      const spec = parseShardSpec(shardEnv);
      testArgs = filesForShard(globSync('src/**/*.test.ts'), spec);
      console.log(`Test shard ${spec.index}/${spec.count}: ${testArgs.length} test files`);
    } else {
      testArgs = ['src/**/*.test.ts'];
    }
    // Spawn tsx's CLI module directly via the current Node binary instead of spawning the bare
    // "tsx" command name. On Windows, pnpm only installs a "tsx.CMD"/"tsx.ps1" shim into
    // node_modules/.bin -- there is no extension-less "tsx" executable -- and Node's spawn (with
    // shell left at its deliberate `false`, see above) only matches an exact filename, so it threw
    // ENOENT there. Resolving tsx/cli's real path and running it with process.execPath keeps shell
    // at false (preserving AC6b's argv/glob behavior) while working identically on every platform.
    const child = spawn(process.execPath, [require.resolve('tsx/cli'), '--test', '--test-concurrency=1', ...testArgs], {
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      // code is null when the child was killed by a signal rather than exiting normally --
      // treat that as a failure exit code rather than silently resolving 0.
      resolve(code ?? 1);
    });
  });
}

async function main() {
  // Story 16.3 (G1-4): every test that commits an event write adds a row to `event_catalogue_changes` (the triggers of migration 0116).
  // The 5-minute sweep folds those rows in production; here the harness folds them before each snapshot, so the table stays at its base
  // row (1 -> 1). A fold that fails throws and fails the wrapper loudly: it must never hide a leak.
  await compactCatalogueChanges();
  const before = await snapshotCounts();
  const leaseKeysBefore = await snapshotLeaseKeys();
  const runStartedAt = new Date();
  const testExitCode = await runRealTests();
  await sweepLeasesCreatedSince(leaseKeysBefore);
  await sweepProfileLookupAttemptsCreatedSince(runStartedAt);
  await compactCatalogueChanges();
  const after = await snapshotCounts();

  const leaks: Array<{ table: string; before: number; after: number }> = [];
  for (const [table, beforeCount] of before) {
    const afterCount = after.get(table) ?? beforeCount;
    if (afterCount > beforeCount) {
      leaks.push({ table, before: beforeCount, after: afterCount });
    }
  }

  if (leaks.length > 0) {
    console.error('\nRow-count ratchet FAILED -- this run left extra rows behind:');
    for (const leak of leaks) {
      console.error(`  ${leak.table}: ${leak.before} -> ${leak.after} (+${leak.after - leak.before})`);
    }
    // A real test failure (testExitCode !== 0) is reported via that original exit code rather
    // than being masked as "just" a leak failure; a clean test run (testExitCode === 0) that
    // still leaked rows exits 1 so the leak itself is caught.
    process.exit(testExitCode !== 0 ? testExitCode : 1);
  }

  process.exit(testExitCode);
}

main().catch((err) => {
  console.error('Row-count ratchet wrapper crashed:', err);
  process.exit(1);
});
