import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative, resolve } from 'path';

// Story 11.33 (AC 2), AD-58 planned amendment 1. `schedules.date_precision = 'month'` is written by ONE future producer: the extraction of
// Story 11.34, through `normalizeMonthSchedule`. Until that story releases, no production code writes the value, so every stored row stays
// `day`. This source scan fails when a non-test source file writes `month` as a precision:
//   - `datePrecision: 'month'` (or `DATE_PRECISIONS[1]`) in an object (a `.values(...)` or `.set(...)` argument),
//   - `date_precision` in an `INSERT INTO schedules` or `UPDATE schedules ... SET` statement of a raw SQL string.
// Reads are allowed: `=== 'month'`, `CASE WHEN date_precision = 'month'`, `WHERE ... date_precision = 'month'`, `IS DISTINCT FROM 'month'`.
// LIMIT: a regex scan of the text, not an AST parse; a value built elsewhere and spread in is not seen (the copy of a stored row in
// `merge-events.ts` is `datePrecision: loserSchedule.datePrecision`, a copy of a stored value, which is allowed on purpose).
// Story 11.34 adds its extraction writer to ALLOWED_WRITERS, with the reason, in its own pull request.

/** Files that may write `month`, as paths relative to the repository root, with a reason each. Empty until Story 11.34. */
const ALLOWED_WRITERS: ReadonlyArray<{ file: string; reason: string }> = [];

const OBJECT_WRITE = /\bdatePrecision\s*:\s*(['"`]month['"`]|DATE_PRECISIONS\s*\[\s*1\s*\])/g;
const SQL_WRITE = /(INSERT\s+INTO\s+"?schedules"?[^;`]*?date_precision|UPDATE\s+"?schedules"?\s+SET[^;`]*?date_precision)/gi;

/** The write shapes of a `month` precision found in one file's text (empty when there is none). */
export function findMonthPrecisionWrites(content: string): string[] {
  return [...content.matchAll(OBJECT_WRITE), ...content.matchAll(SQL_WRITE)].map((m) => m[0]);
}

const REPO_ROOT = resolve(process.cwd(), '..', '..');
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

test('no production code writes a month precision before Story 11.34 (AC 2)', () => {
  const allowed = new Set(ALLOWED_WRITERS.map((w) => w.file));
  const offenders: string[] = [];
  for (const root of SCAN_ROOTS) {
    for (const file of collect(root)) {
      const rel = relative(REPO_ROOT, file).split('\\').join('/');
      if (allowed.has(rel)) continue;
      const found = findMonthPrecisionWrites(readFileSync(file, 'utf8'));
      if (found.length > 0) offenders.push(`${rel}: ${found.join(' | ')}`);
    }
  }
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
