import test from 'node:test';
import * as assert from 'node:assert';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { REPO_ROOT, collectFiles, isScriptSourceFile, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 11.13 (AC 18b, AD-58 Rule 2): every schedule write path calls `refreshEventDerivedFields`. A non-test source file under
 * `apps/backend/src`, `apps/backend/scripts` or `packages/database` that has `insert(schedules)`, `update(schedules)` or `delete(schedules)` must
 * also name `refreshEventDerivedFields`, unless it is on NO_REFRESH_ALLOWLIST with a reason. A stale entry fails. The check is per FILE: a
 * file with several write paths (`resolver-modules/moderation.ts`) is covered by its own call-site tests (`corrections.test.ts`, `events-display-flags.test.ts`).
 * Not matched (no `insert(schedules)` text): `data-script-harness.ts` (runs a script's own SQL; a script that changes a stage, a title or a date
 * calls the function itself). The timezone-only update is `resolver-modules/schedule-timezone.ts`, allowlisted below: flags do not read time zones.
 */
const NO_REFRESH_ALLOWLIST: Record<string, string> = {
  'apps/backend/src/schema/resolver-modules/schedule-timezone.ts':
    'resolveScheduleTimezone writes `timezone` and `timezone_status` only; no display, main-row or highlight rule reads them. The module holds that one field, so no other write hides behind this entry',
  'apps/backend/src/lib/events/backfill-overnight-end-dates.ts':
    'changes an end date only. Checked 2026-12-13: `computeDisplayFlags` takes `endDate` on `DisplayFlagRow` but no rule reads it (the rules read stage, title, start date and id), so `is_display` and `is_main_schedule` cannot change; `display_start_date` (the registration dummy date is the end date) and `display_end_date` are GENERATED columns that Postgres recomputes in the same UPDATE, and the highlight facts do not read end dates. A one-off script, so it stays off the refresh',
  'packages/database/seed.ts': 'fixtures with explicit flags: every seeded row names its own is_main_schedule and keeps is_display true',
  'packages/database/seed-volume.ts': 'synthetic volume rows with explicit flags (one main row per event, is_display true); removed by seed:volume:clean',
  'apps/backend/src/lib/test-support/discovery-fixtures.ts': 'test support (Story 15.5): one schedule per fixture event, written with the column defaults (is_display true, is_main_schedule true), so the flags are already right; deleted with the event',
  'apps/backend/scripts/measure-discovery-build.ts': 'local-only measurement (Story 15.5): one schedule per fictional event, written with the column defaults (is_display true, is_main_schedule true); deleted with the events at the end of the run',
  'apps/backend/src/lib/extraction/reextract-test-support.ts': 'test support: deletes fixture schedules during cleanup, after which no event is read',
};

const WRITE = /\b(insert|update|delete)\(\s*schedules\s*\)/;
const ROOTS = ['apps/backend/src', 'apps/backend/scripts', 'packages/database'].map((r) => join(REPO_ROOT, r));
const SKIP = new Set([join(REPO_ROOT, 'packages/database/migrations')]);

export function findUncovered(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => WRITE.test(f.content) && !f.content.includes('refreshEventDerivedFields')).map((f) => f.path);
}

test('every file that writes schedules calls refreshEventDerivedFields, or is allowlisted with a reason', () => {
  const files = collectFiles(ROOTS, isScriptSourceFile, SKIP);
  assert.ok(files.length > 100, `the scan found only ${files.length} files: the roots are wrong`);
  const offenders = findUncovered(files).filter((path) => !(path in NO_REFRESH_ALLOWLIST));
  assert.deepStrictEqual(
    offenders,
    [],
    `These files write schedules but never call refreshEventDerivedFields (flags, main row and highlight go stale): ${offenders.join(', ')}. Call it in the same transaction after the write, or add the file to NO_REFRESH_ALLOWLIST with a reason.`
  );
});

test('the allowlist cannot go stale: every entry exists, still writes schedules, still has no call, and has a reason', () => {
  for (const [path, reason] of Object.entries(NO_REFRESH_ALLOWLIST)) {
    assert.ok(reason.length > 10, `no reason for ${path}`);
    const full = join(REPO_ROOT, path);
    assert.ok(existsSync(full), `allowlisted file is gone: ${path}`);
    const content = readFileSync(full, 'utf8');
    assert.ok(WRITE.test(content), `allowlisted file no longer writes schedules: ${path}`);
    assert.ok(!content.includes('refreshEventDerivedFields'), `allowlisted file now calls the function: remove it from the allowlist: ${path}`);
  }
});

test('the known write paths call the function (the paths of AC 10)', () => {
  for (const path of [
    'apps/backend/src/lib/ingestor/write-ingestion-decision.ts',
    'apps/backend/src/lib/events/set-event-primary-post.ts',
    'apps/backend/src/lib/events/merge-events.ts',
    'apps/backend/src/schema/resolver-modules/moderation.ts',
  ]) {
    assert.ok(readFileSync(join(REPO_ROOT, path), 'utf8').includes('refreshEventDerivedFields'), path);
  }
});

test('negative controls: a writer without the call is caught, with the call it passes, a reader is ignored', () => {
  const writer = { path: 'apps/backend/src/a.ts', content: 'await tx.insert(schedules).values(rows);' };
  const updater = { path: 'apps/backend/src/b.ts', content: 'await db.update( schedules ).set({ title }).where(x);' };
  const deleter = { path: 'apps/backend/src/c.ts', content: 'await executor.delete(schedules).where(x);' };
  const covered = { path: 'apps/backend/src/d.ts', content: 'await tx.insert(schedules).values(rows); await refreshEventDerivedFields(tx, id);' };
  const reader = { path: 'apps/backend/src/e.ts', content: 'await db.select().from(schedules);' };
  assert.deepStrictEqual(findUncovered([writer, updater, deleter, covered, reader]), [writer.path, updater.path, deleter.path]);
});
