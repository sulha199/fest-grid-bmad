import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

// Story 15.5 AC 16 (AD-64 rule 4, AD-69 rule 5, contracts 2.5): a source-scan ratchet in the style of `discovery-read-pipeline.ratchet.test.ts`.
// A regex scan with comments stripped, not a full guarantee; each rule has a negative control that shows it can fail.
const SRC = resolve(process.cwd(), 'src');
const DISCOVERY_DIR = join(SRC, 'lib', 'discovery');

type Source = { path: string; code: string };

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function productionSources(dir: string): Source[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === 'generated' || entry === 'node_modules' ? [] : productionSources(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [{ path: relative(SRC, path).split(sep).join('/'), code: stripComments(readFileSync(path, 'utf8')) }] : [];
  });
}

const writesState = (code: string) =>
  /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+user_discovery_state\b/i.test(code) || /\.(insert|update|delete)\(\s*userDiscoveryState\b/.test(code);
const writesBuckets = (code: string) =>
  /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+discovery_buckets\b/i.test(code) || /\.(insert|update|delete)\(\s*discoveryBuckets\b/.test(code);

/** Files outside this allow-list that write `user_discovery_state`. `daily-user-rebuild.ts` is Story 15.12's (named now, so it needs no edit here). */
const STATE_WRITERS = new Set(['lib/discovery/user-discovery-state.ts', 'lib/discovery/record-discovery-read.ts', 'lib/discovery/daily-user-rebuild.ts']);
const BUCKET_WRITERS = new Set(['lib/discovery/user-bucket-store.ts', 'lib/discovery/anonymous-bucket-store.ts']);
// Tests and their fixtures clean up the rows they made; that is the row-count ratchet's rule, not a writer of the product.
const isTestSupport = (path: string) => path.startsWith('lib/test-support/');

export function stateWriterProblems(files: Source[]): string[] {
  return files.filter((f) => !isTestSupport(f.path) && !STATE_WRITERS.has(f.path) && writesState(f.code)).map((f) => `${f.path} writes user_discovery_state`);
}
export function bucketWriterProblems(files: Source[]): string[] {
  return files.filter((f) => !isTestSupport(f.path) && !BUCKET_WRITERS.has(f.path) && writesBuckets(f.code)).map((f) => `${f.path} writes discovery_buckets`);
}
const NO_DAILY_RUN_FILES = ['lib/discovery/build-user-bucket.ts', 'lib/discovery/rebuild-user-bucket.ts', 'lib/discovery/read-own-bucket.ts'];
export function dailyRunProblems(files: Source[]): string[] {
  return files.filter((f) => NO_DAILY_RUN_FILES.includes(f.path) && /daily_run_at|dailyRunAt/.test(f.code)).map((f) => `${f.path} references daily_run_at`);
}
export function parallelProblems(files: Source[]): string[] {
  return files.filter((f) => f.path.startsWith('lib/discovery/') && /\bPromise\.(all|allSettled)\b/.test(f.code)).map((f) => `${f.path} runs statements in parallel`);
}

const real = productionSources(SRC);

test('only the named files write user_discovery_state and discovery_buckets (AD-64 rule 4, contracts 2.5)', () => {
  assert.deepStrictEqual(stateWriterProblems(real), []);
  assert.deepStrictEqual(bucketWriterProblems(real), []);
  // The named writers really are on the scan (a renamed file would otherwise pass for the wrong reason).
  for (const path of ['lib/discovery/user-discovery-state.ts', 'lib/discovery/record-discovery-read.ts', 'lib/discovery/user-bucket-store.ts']) {
    assert.ok(real.some((f) => f.path === path), path);
  }
  // Negative controls.
  const stray = (code: string): Source[] => [{ path: 'lib/other/stray.ts', code: stripComments(code) }];
  assert.strictEqual(stateWriterProblems(stray('await db.execute(sql`UPDATE user_discovery_state SET x = 1`)')).length, 1);
  assert.strictEqual(stateWriterProblems(stray('await db.insert(userDiscoveryState).values({})')).length, 1);
  assert.strictEqual(bucketWriterProblems(stray('await tx.execute(sql`INSERT INTO discovery_buckets (a) VALUES (1)`)')).length, 1);
  assert.strictEqual(bucketWriterProblems(stray('await db.delete(discoveryBuckets)')).length, 1);
  assert.deepStrictEqual(stateWriterProblems(stray('// UPDATE user_discovery_state in a comment\nconst x = 1;')), [], 'a comment is not a write');
});

test('the build and read-path files never reference daily_run_at (AD-67 rule 3)', () => {
  assert.deepStrictEqual(dailyRunProblems(real), []);
  for (const path of NO_DAILY_RUN_FILES) assert.ok(real.some((f) => f.path === path), path);
  assert.strictEqual(dailyRunProblems([{ path: 'lib/discovery/build-user-bucket.ts', code: 'const x = { dailyRunAt: now };' }]).length, 1);
  assert.strictEqual(dailyRunProblems([{ path: 'lib/discovery/read-own-bucket.ts', code: 'SELECT daily_run_at FROM discovery_buckets' }]).length, 1);
  assert.strictEqual(dailyRunProblems([{ path: 'lib/discovery/user-bucket-store.ts', code: 'daily_run_at' }]).length, 0, 'the store may');
});

test('no file under lib/discovery runs statements in parallel (one connection per Lambda)', () => {
  assert.deepStrictEqual(parallelProblems(real), []);
  assert.ok(real.filter((f) => f.path.startsWith('lib/discovery/')).length >= 10);
  assert.strictEqual(parallelProblems([{ path: 'lib/discovery/new.ts', code: 'await Promise.all([a(), b()]);' }]).length, 1);
  assert.strictEqual(parallelProblems([{ path: 'lib/discovery/new.ts', code: 'await Promise.allSettled([a()]);' }]).length, 1);
  assert.strictEqual(parallelProblems([{ path: 'lib/discovery/new.ts', code: 'for (const x of xs) await a(x);' }]).length, 0);
});

test('the discovery directory exists where the scan looks', () => {
  assert.ok(statSync(DISCOVERY_DIR).isDirectory());
});
