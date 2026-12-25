import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';

// Story 11.33 (AC 2), AD-58 planned amendment 1. `schedules.date_precision = 'month'` is written by ONE future producer: the extraction of
// Story 11.34, through `normalizeMonthSchedule`. Until that story releases, no production code writes the value, so every stored row stays
// `day`. This source scan fails when a non-test source file writes `month` as a precision:
//   - `datePrecision: 'month'` (or `DATE_PRECISIONS[1]`) in an object (a `.values(...)` or `.set(...)` argument),
//   - `date_precision` in an `INSERT INTO schedules` or `UPDATE schedules ... SET` statement of a raw SQL string.
// Reads are allowed: `=== 'month'`, `CASE WHEN date_precision = 'month'`, `WHERE ... date_precision = 'month'`, `IS DISTINCT FROM 'month'`.
// LIMIT: a regex scan of the text, not an AST parse; a value built elsewhere and spread in is not seen (the copy of a stored row in
// `merge-events.ts` is `datePrecision: loserSchedule.datePrecision`, a copy of a stored value, which is allowed on purpose).
// Story 11.34 added its extraction writer to ALLOWED_WRITERS below, with the reason.

/** Files that may write `month`, as paths relative to the repository root, with a reason each. */
const ALLOWED_WRITERS: ReadonlyArray<{ file: string; reason: string }> = [
  {
    file: 'packages/domain/src/events/apply-month-precision.ts',
    reason:
      'Story 11.34: the one pure writer of a month row. It normalises a model row marked `month` to the whole month through normalizeMonthSchedule, removes the times, and is run on the parsed events by the three extraction callers (never by the correction job).',
  },
];

const OBJECT_WRITE = /\bdatePrecision\s*:\s*(['"`]month['"`]|DATE_PRECISIONS\s*\[\s*1\s*\])/g;
const SQL_WRITE = /(INSERT\s+INTO\s+"?schedules"?[^;`]*?date_precision|UPDATE\s+"?schedules"?\s+SET[^;`]*?date_precision)/gi;

/** The write shapes of a `month` precision found in one file's text (empty when there is none). */
export function findMonthPrecisionWrites(content: string): string[] {
  return [...content.matchAll(OBJECT_WRITE), ...content.matchAll(SQL_WRITE)].map((m) => m[0]);
}

/**
 * The repository root, found by walking up from the working directory to the folder that holds `pnpm-workspace.yaml`, so the scan works
 * from the package folder, the repository root or a turbo task. It throws when there is none: a scan that cannot find its roots must fail,
 * never pass having read nothing (Story 11.33, review round 2).
 */
export function findRepoRoot(from: string = process.cwd()): string {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`pnpm-workspace.yaml not found above ${from}: the month-write scan has no repository root`);
    dir = parent;
  }
}

const REPO_ROOT = findRepoRoot();
/** A floor on the production files the scan reads (the five roots hold about 580 today): fewer means a root went missing. */
const MIN_SCANNED_FILES = 300;
const SCAN_ROOTS = [
  join(REPO_ROOT, 'apps', 'backend', 'src'),
  join(REPO_ROOT, 'apps', 'backend', 'scripts'),
  join(REPO_ROOT, 'packages', 'database'),
  join(REPO_ROOT, 'packages', 'domain', 'src'),
  join(REPO_ROOT, 'packages', 'graphql-select'),
];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'generated', '.turbo', 'migrations', 'coverage']);

function collect(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) out.push(...collect(full));
    } else if (/\.(ts|mts|cts|js|mjs|cjs)$/.test(entry) && !/\.d\.ts$/.test(entry) && !/\.test\.(ts|mts|cts|js|mjs|cjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

test('no production code writes a month precision outside the allowed writers (AC 2, Story 11.34)', () => {
  const allowed = new Set(ALLOWED_WRITERS.map((w) => w.file));
  const offenders: string[] = [];
  let scanned = 0;
  for (const root of SCAN_ROOTS) {
    assert.ok(existsSync(root), `scan root missing: ${relative(REPO_ROOT, root)}`);
    for (const file of collect(root)) {
      scanned++;
      const rel = relative(REPO_ROOT, file).split('\\').join('/');
      if (allowed.has(rel)) continue;
      const found = findMonthPrecisionWrites(readFileSync(file, 'utf8'));
      if (found.length > 0) offenders.push(`${rel}: ${found.join(' | ')}`);
    }
  }
  assert.ok(scanned >= MIN_SCANNED_FILES, `the scan read only ${scanned} production files (floor ${MIN_SCANNED_FILES}): a scan root is missing or the working directory is wrong`);
  assert.deepStrictEqual(offenders, [], `a month precision is written outside ALLOWED_WRITERS:\n${offenders.join('\n')}`);
  for (const writer of ALLOWED_WRITERS) assert.ok(writer.reason.length > 0, `${writer.file} needs a reason`);
});

test('negative control: the scan sees every write shape and allows the reads and copies', () => {
  assert.strictEqual(findMonthPrecisionWrites(`await tx.insert(schedules).values({ eventId, datePrecision: 'month' });`).length, 1);
  assert.strictEqual(findMonthPrecisionWrites(`.set({ datePrecision: "month", updatedAt })`).length, 1);
  assert.strictEqual(findMonthPrecisionWrites('.values({ datePrecision: DATE_PRECISIONS[1] })').length, 1);
  assert.strictEqual(findMonthPrecisionWrites('sql`INSERT INTO schedules (event_id, date_precision) VALUES (${id}, \'month\')`').length, 1);
  assert.strictEqual(findMonthPrecisionWrites('sql`UPDATE schedules SET date_precision = \'month\' WHERE id = ${id}`').length, 1);
  // Reads, copies and the day constant are not writes.
  assert.deepStrictEqual(findMonthPrecisionWrites(`if (row.datePrecision === 'month') return;`), []);
  assert.deepStrictEqual(findMonthPrecisionWrites("sql`SELECT CASE WHEN s2.date_precision = 'month' THEN 1 END FROM schedules s2`"), []);
  assert.deepStrictEqual(findMonthPrecisionWrites(`.values({ datePrecision: loserSchedule.datePrecision })`), []);
  assert.deepStrictEqual(findMonthPrecisionWrites(`.set({ datePrecision: DATE_PRECISIONS[0] })`), []);
  assert.deepStrictEqual(findMonthPrecisionWrites(`const datePrecision: DatePrecision = 'day';`), []);
});

test('the repository root is found from any folder below it, and a folder outside any repository fails loudly (the scan cannot pass having read nothing)', () => {
  assert.strictEqual(findRepoRoot(join(REPO_ROOT, 'apps', 'backend', 'src')), REPO_ROOT);
  assert.strictEqual(findRepoRoot(REPO_ROOT), REPO_ROOT);
  assert.throws(() => findRepoRoot(resolve('/')), /pnpm-workspace\.yaml not found/);
});
