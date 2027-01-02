import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative, resolve, sep } from 'path';

// Story 11.3, AD-58 Rule 3 / fact 2. `schedules.display_start_date`, `display_end_date` and `display_is_dummy` are
// GENERATED ALWAYS ... STORED columns (migration 0106). Postgres refuses any value written to them, even NULL, and
// drizzle-orm 0.30.10 has no generated-column builder, so `schema.ts` declares them as plain columns (owner decision,
// Option A) and the TYPES do not stop `.values({ ...selectedRow })`. This source scan is the protection that is left:
//
//   1. A file that inserts or updates `schedules` and names a display column inside `.values(...)` / `.set(...)` FAILS,
//      whether or not it is on the allowlist.
//   2. Any other file that names a display column must be on READ_ONLY_ALLOWLIST (a reader).
//
// It is a regex scan of non-test source files (.ts, .mts, .cts, .js, .mjs, .cjs), not an AST parse. LIMIT (owner decision,
// 2026-11-30): the write check only sees `insert(schedules)` / `update(schedules)` with the column named inside
// `.values(...)` / `.set(...)`. It does not see `schema.schedules`, an aliased import, `onConflictDoUpdate`, raw SQL, or a
// row built elsewhere and spread into `.values(...)`. It is a second guard: Postgres refuses any such write at run time
// (the real-Postgres test of schedule-display-columns.test.ts proves that), and the name check (rule 2, allowlist empty)
// already fails any scanned file that names a column. Only `packages/database/migrations` is skipped, plus node_modules,
// dist and generated folders. Story 11.13 allowlists resolvers.ts, which also writes `schedules`: its writes are then
// covered only by this limited check and by Postgres.

/**
 * Files that only READ a display column, as paths relative to the repository root, with a reason each.
 * Story 11.13 (readers move to the display columns) fills this list on purpose and in review. A ratchet that failed on any mention
 * would block those legitimate reads. A file on this list that inserts or updates `schedules` with a display column still fails.
 *
 * `resolvers.ts` both READS and WRITES `schedules` (the `submitCorrection` transaction inserts and updates rows), so its writes are covered
 * only by this ratchet's limited check (see the LIMIT above) and by Postgres, which refuses any value written to a generated column.
 */
const READ_ONLY_ALLOWLIST: readonly string[] = [
  // Query.events: the AD-17 field map (`scheduleDateRange`, `scheduleEndedBoundary` read the display columns), the three ORDER BY
  // subqueries s2..s4, the pinned-date keys s5..s7, the weekly-calendar windowed mode (`dayRank`), `isPastEvent`, `isExpiredForCurrentUser`
  // and `Schedule.displayIsDummy`. The other readers (graphql-mappers.ts, the batched `Event.highlightItems` read) select by field name
  // and need no mention of a display column.
  'apps/backend/src/schema/resolver-modules/events.ts',
  // Query.events filter and sort conditions (date range, ended boundary, weekly window): read-only SQL fragments over the display columns.
  'apps/backend/src/lib/events/event-list-conditions.ts',
  // Story 15.4: the discovery candidate loader picks each event's displayed schedule row with the list's three-step pick (read-only SELECT).
  'apps/backend/src/lib/discovery/load-candidates.ts',
];

const REPO_ROOT = resolve(process.cwd(), '..', '..');
const SCAN_ROOTS = [
  join(REPO_ROOT, 'apps', 'backend', 'src'),
  join(REPO_ROOT, 'apps', 'backend', 'scripts'),
  join(REPO_ROOT, 'packages', 'database'),
];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'generated', '.turbo']);
// Only the Drizzle migrations folder is skipped (its SQL names the columns); a `migrations` folder elsewhere is scanned.
const SKIPPED_PATHS = new Set([join(REPO_ROOT, 'packages', 'database', 'migrations')]);
// schema.ts declares the columns and holds the comment about them; it is the one file that must name them.
const SKIP_FILES = new Set([join(REPO_ROOT, 'packages', 'database', 'schema.ts')]);
const SCANNED_EXTENSION = /\.(ts|mts|cts|js|mjs|cjs)$/;

/** True for a directory the scan does not enter. */
export function isSkippedDir(name: string, fullPath: string): boolean {
  return SKIP_DIRS.has(name) || SKIPPED_PATHS.has(fullPath);
}

/** True for a source file the scan reads: a script or source file that is neither a declaration nor a test. */
export function isScannedFileName(name: string): boolean {
  return SCANNED_EXTENSION.test(name) && !/\.d\.(ts|mts|cts)$/.test(name) && !/\.test\.(ts|mts|cts|js|mjs|cjs)$/.test(name);
}

const DISPLAY_COLUMN_PATTERN = /\b(displayStartDate|displayEndDate|displayIsDummy|display_start_date|display_end_date|display_is_dummy)\b/;
const SCHEDULES_WRITE_PATTERN = /\.(insert|update)\(\s*schedules\s*\)/g;
const VALUES_OR_SET_PATTERN = /\.(values|set)\(/g;

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      if (isSkippedDir(entry, fullPath)) continue;
      out.push(...collectTsFiles(fullPath));
    } else if (isScannedFileName(entry) && !SKIP_FILES.has(fullPath)) {
      out.push(fullPath);
    }
  }
  return out;
}

/** The text up to the end of the current statement (first top-level `;`, or a closing bracket that ends the enclosing block). */
function extractRestOfStatement(content: string, fromIndex: number): string {
  let depth = 0;
  for (let i = fromIndex; i < content.length; i++) {
    const ch = content[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) return content.slice(fromIndex, i);
      depth--;
    } else if (ch === ';' && depth === 0) return content.slice(fromIndex, i);
  }
  return content.slice(fromIndex);
}

/** The text between the parenthesis that opens at `openIndex - 1` and its matching close. */
function extractCallArguments(content: string, openIndex: number): string {
  let depth = 1;
  for (let i = openIndex; i < content.length; i++) {
    const ch = content[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return content.slice(openIndex, i);
    }
  }
  return content.slice(openIndex);
}

/** True when an `insert(schedules)` / `update(schedules)` statement names a display column inside its `.values(...)` or `.set(...)`. */
export function writesDisplayColumn(content: string): boolean {
  SCHEDULES_WRITE_PATTERN.lastIndex = 0;
  let write: RegExpExecArray | null;
  while ((write = SCHEDULES_WRITE_PATTERN.exec(content)) !== null) {
    const tail = extractRestOfStatement(content, write.index + write[0].length);
    VALUES_OR_SET_PATTERN.lastIndex = 0;
    let call: RegExpExecArray | null;
    while ((call = VALUES_OR_SET_PATTERN.exec(tail)) !== null) {
      if (DISPLAY_COLUMN_PATTERN.test(extractCallArguments(tail, call.index + call[0].length))) return true;
    }
  }
  return false;
}

export function namesDisplayColumn(content: string): boolean {
  return DISPLAY_COLUMN_PATTERN.test(content);
}

export interface DisplayColumnFindings {
  writers: string[];
  readersOffAllowlist: string[];
}

export function classifyFiles(files: { path: string; content: string }[], allowlist: readonly string[]): DisplayColumnFindings {
  const writers: string[] = [];
  const readersOffAllowlist: string[] = [];
  for (const file of files) {
    if (writesDisplayColumn(file.content)) writers.push(file.path);
    else if (namesDisplayColumn(file.content) && !allowlist.includes(file.path)) readersOffAllowlist.push(file.path);
  }
  return { writers, readersOffAllowlist };
}

test('no file writes a generated schedules display column, and every file that names one is an allowlisted reader', () => {
  const files = SCAN_ROOTS.flatMap(collectTsFiles).map((full) => ({
    path: relative(REPO_ROOT, full).split(sep).join('/'),
    content: readFileSync(full, 'utf8'),
  }));
  assert.ok(files.length > 100, `the scan found only ${files.length} files: the roots are wrong`);

  const { writers, readersOffAllowlist } = classifyFiles(files, READ_ONLY_ALLOWLIST);
  assert.deepStrictEqual(
    writers,
    [],
    `schedules.display_start_date, display_end_date and display_is_dummy are GENERATED columns: Postgres refuses any value, even NULL. Remove them from the insert/update in: ${writers.join(', ')}`
  );
  assert.deepStrictEqual(
    readersOffAllowlist,
    [],
    `These files name a generated display column but are not on READ_ONLY_ALLOWLIST in schedule-display-columns-write-ratchet.test.ts (Story 11.13 adds its readers there, with a reason): ${readersOffAllowlist.join(', ')}`
  );
});

test('every allowlisted file still exists and still names a display column (the list cannot go stale)', () => {
  for (const path of READ_ONLY_ALLOWLIST) {
    const full = join(REPO_ROOT, path);
    assert.ok(existsSync(full), `allowlisted file is gone: ${path}`);
    assert.ok(namesDisplayColumn(readFileSync(full, 'utf8')), `allowlisted file no longer names a display column: ${path}`);
  }
});

test('negative controls: the scan catches each shape it exists for (not vacuously passing)', () => {
  const insertWithColumn = `
    await tx.insert(schedules).values({ eventId, eventStartDate: '2033-01-01', displayStartDate: null });
  `;
  const insertSnake = `await db.insert(schedules).values([{ event_id: id, display_is_dummy: false }]);`;
  const updateWithColumn = `
    await db.update(schedules).set({ displayEndDate: '2033-01-02', updatedAt: new Date() }).where(eq(schedules.id, id));
  `;
  const insertWithoutColumn = `await tx.insert(schedules).values({ eventId, eventStartDate: '2033-01-01' });`;
  const readerOnly = `const rows = await db.select({ start: schedules.displayStartDate }).from(schedules);`;
  const updateReadingInWhere = `await db.update(schedules).set({ updatedAt: new Date() }).where(isNotNull(schedules.displayStartDate));`;
  const otherTableInsert = `await db.insert(events).values({ displayStartDate: 'not a schedule' });`;

  // A writer naming a column fails, whichever way it is spelled and whether it inserts or updates.
  assert.ok(writesDisplayColumn(insertWithColumn));
  assert.ok(writesDisplayColumn(insertSnake));
  assert.ok(writesDisplayColumn(updateWithColumn));
  // A writer that names no display column is clean.
  assert.ok(!writesDisplayColumn(insertWithoutColumn));
  // A read in the WHERE of an update is a read, not a write.
  assert.ok(!writesDisplayColumn(updateReadingInWhere));
  assert.ok(namesDisplayColumn(updateReadingInWhere));
  // Another table's insert is not a schedules write.
  assert.ok(!writesDisplayColumn(otherTableInsert));

  // Scan scope: every script extension is read, tests and declarations are not; only the Drizzle migrations folder is skipped.
  for (const name of ['a.ts', 'a.mts', 'a.cts', 'a.js', 'a.mjs', 'a.cjs']) assert.ok(isScannedFileName(name), name);
  for (const name of ['a.test.ts', 'a.test.mjs', 'a.d.ts', 'a.d.mts', 'a.sql', 'a.json', 'a.tsx']) assert.ok(!isScannedFileName(name), name);
  assert.ok(isSkippedDir('migrations', join(REPO_ROOT, 'packages', 'database', 'migrations')));
  assert.ok(!isSkippedDir('migrations', join(REPO_ROOT, 'apps', 'backend', 'src', 'lib', 'migrations')));
  for (const name of ['node_modules', 'dist', 'generated']) assert.ok(isSkippedDir(name, join(REPO_ROOT, 'apps', 'backend', name)), name);

  const files = [
    { path: 'apps/backend/src/writer.ts', content: insertWithColumn },
    { path: 'apps/backend/src/reader-off-list.ts', content: readerOnly },
    { path: 'apps/backend/src/reader-on-list.ts', content: readerOnly },
    { path: 'apps/backend/src/clean.ts', content: insertWithoutColumn },
  ];
  // A writer fails; a reader off the allowlist is reported; a reader on the allowlist passes.
  const found = classifyFiles(files, ['apps/backend/src/reader-on-list.ts']);
  assert.deepStrictEqual(found.writers, ['apps/backend/src/writer.ts']);
  assert.deepStrictEqual(found.readersOffAllowlist, ['apps/backend/src/reader-off-list.ts']);

  // A writer fails even when it is on the allowlist.
  const allowlistedWriter = classifyFiles([{ path: 'apps/backend/src/writer.ts', content: insertWithColumn }], ['apps/backend/src/writer.ts']);
  assert.deepStrictEqual(allowlistedWriter.writers, ['apps/backend/src/writer.ts']);
});
