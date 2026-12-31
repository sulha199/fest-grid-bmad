import test from 'node:test';
import * as assert from 'node:assert';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { REPO_ROOT, collectFiles, isScriptSourceFile, writesColumnsOf, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 11.13 (AC 18a, AD-58 Rule 2, AD-59 Rule 3): the sanctioned writers of the derived columns. `schedules.is_display`,
 * `schedules.is_main_schedule`, `events.highlight` and `events.highlight_rules_version` are written by `refreshEventDerivedFields` and nothing
 * else. A non-test source file under `apps/backend/src`, `apps/backend/scripts` or `packages/database` (migrations are skipped) that names
 * one of them inside the `.values(...)` or `.set(...)` of an `insert`/`update` of `schedules` or `events` fails unless it is on WRITER_ALLOWLIST
 * with a reason. Regex scan, not an AST parse: it does not see `schema.schedules`, raw SQL or a row built elsewhere and spread in. The seed
 * files (`packages/database/seed.ts`, `seed-volume.ts`) build their rows with explicit flags elsewhere and are therefore not matched.
 */
const WRITER_ALLOWLIST: Record<string, string> = {
  'apps/backend/src/lib/events/refresh-event-derived-fields.ts': 'the one writer: derives the flags, the main row and the highlight from the stored rows',
  'apps/backend/src/lib/events/set-event-primary-post.ts': 'inserts a merged-in schedule with is_main_schedule false (the unique index holds); the refresh at the end of enrichAndPromoteEvent sets the main row',
  'apps/backend/src/lib/events/merge-events.ts': 'inserts copies of the loser schedules with is_main_schedule false; the winner is refreshed in the same transaction',
  'apps/backend/src/schema/resolver-modules/moderation.ts': 'submitCorrection inserts a new schedule with is_main_schedule false (the column defaults to true); the refresh in the same transaction sets the flags',
};

const DERIVED_COLUMN = /\b(is_display|isDisplay|is_main_schedule|isMainSchedule|highlight|highlight_rules_version|highlightRulesVersion)\b/;
const TABLES = ['schedules', 'events'];
const ROOTS = ['apps/backend/src', 'apps/backend/scripts', 'packages/database'].map((r) => join(REPO_ROOT, r));
const SKIP = new Set([join(REPO_ROOT, 'packages/database/migrations')]);

export function findWriters(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => writesColumnsOf(f.content, TABLES, DERIVED_COLUMN)).map((f) => f.path);
}

test('only the sanctioned files write is_display, is_main_schedule, highlight or highlight_rules_version', () => {
  const files = collectFiles(ROOTS, isScriptSourceFile, SKIP);
  assert.ok(files.length > 100, `the scan found only ${files.length} files: the roots are wrong`);
  const offenders = findWriters(files).filter((path) => !(path in WRITER_ALLOWLIST));
  assert.deepStrictEqual(
    offenders,
    [],
    `These files write a derived column outside refreshEventDerivedFields (apps/backend/src/lib/events/refresh-event-derived-fields.ts). Call it instead, or add the file to WRITER_ALLOWLIST with a reason: ${offenders.join(', ')}`
  );
});

test('the allowlist cannot go stale: every entry still exists, still writes one of the columns, and has a reason', () => {
  for (const [path, reason] of Object.entries(WRITER_ALLOWLIST)) {
    assert.ok(reason.length > 10, `no reason for ${path}`);
    const full = join(REPO_ROOT, path);
    assert.ok(existsSync(full), `allowlisted file is gone: ${path}`);
    assert.ok(writesColumnsOf(readFileSync(full, 'utf8'), TABLES, DERIVED_COLUMN), `allowlisted file no longer writes a derived column: ${path}`);
  }
});

test('negative controls: each shape the scan exists for is caught, and reads are not writes', () => {
  const insertSchedule = `await tx.insert(schedules).values({ eventId, isMainSchedule: true });`;
  const setDisplay = `await db.update(schedules).set({ isDisplay: false }).where(eq(schedules.id, id));`;
  const setSnake = `await db.update(schedules).set({ is_main_schedule: false });`;
  const setHighlight = `await db.update(events).set({ highlight: 'x', highlightRulesVersion: 1 }).where(eq(events.id, id));`;
  const insertEventVersion = `await db.insert(events).values({ eventName: 'a', highlightRulesVersion: 2 });`;
  const readOnly = `const rows = await db.select({ main: schedules.isMainSchedule }).from(schedules).where(eq(schedules.isDisplay, true));`;
  const updateOther = `await db.update(schedules).set({ title: 'x' }).where(eq(schedules.isDisplay, true));`;
  const otherTable = `await db.update(favorites).set({ highlight: true });`;
  for (const sample of [insertSchedule, setDisplay, setSnake, setHighlight, insertEventVersion]) {
    assert.ok(writesColumnsOf(sample, TABLES, DERIVED_COLUMN), sample);
  }
  for (const sample of [readOnly, updateOther, otherTable]) assert.ok(!writesColumnsOf(sample, TABLES, DERIVED_COLUMN), sample);
  const files = [
    { path: 'apps/backend/src/a.ts', content: setDisplay },
    { path: 'apps/backend/src/b.ts', content: readOnly },
  ];
  assert.deepStrictEqual(findWriters(files), ['apps/backend/src/a.ts']);
});
