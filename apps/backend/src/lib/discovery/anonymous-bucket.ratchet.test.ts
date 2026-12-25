import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 15.6 AC 12 (AD-67 rule 3, AD-64 rule 8): a source-scan ratchet, a regex scan with comments stripped (not a full guarantee; the negative
// controls show it can fail). It pins that (1) the read path and the build never reference `daily_run_at` / `dailyRunAt` (only the daily run of
// Story 15.11 sets it, through `writeAnonymousBucket({ dailyRunAt })`), and (2) the anonymous build and the read that calls it use no user id:
// every `userId` in them is the literal `null`.
const SRC = resolve(process.cwd(), 'src');
const read = (relative: string) => readFileSync(join(SRC, relative), 'utf8');
const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const READ_PATH_FILES = ['lib/discovery/read-anonymous-bucket.ts', 'lib/discovery/build-anonymous-bucket.ts', 'lib/discovery/order-anonymous-by-location.ts'];

export function dailyRunProblems(files: { path: string; source: string }[]): string[] {
  return files.filter((file) => /daily_run_at|dailyRunAt/i.test(stripComments(file.source))).map((file) => `${file.path} references daily_run_at`);
}

export function userInputProblems(files: { path: string; source: string }[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    const code = stripComments(file.source);
    for (const match of code.matchAll(/\buserId\b\s*(:\s*([^,}\s]+))?/g)) {
      if (match[2] !== 'null') problems.push(`${file.path} uses a user id (${match[0].trim()})`);
    }
  }
  return problems;
}

const files = () => READ_PATH_FILES.map((path) => ({ path, source: read(path) }));

test('the anonymous read path and build never reference daily_run_at', () => {
  assert.deepStrictEqual(dailyRunProblems(files()), []);
});

test('the anonymous build and reader pass no user id: every userId is null', () => {
  assert.deepStrictEqual(userInputProblems(files()), []);
  assert.ok(/userId:\s*null/.test(read('lib/discovery/build-anonymous-bucket.ts')), 'the build names userId: null');
});

test('the one write sets daily_run_at only when it is passed', () => {
  const store = stripComments(read('lib/discovery/anonymous-bucket-store.ts'));
  assert.ok(/dailyRunAt\s*\?/.test(store) && !/SET[^`]*daily_run_at\s*=\s*now\(\)/i.test(store));
  assert.ok(!/daily_run_at/.test(store.slice(store.indexOf('claimAnonymousBuild'), store.indexOf('function uuidArray'))), 'the claim never touches daily_run_at');
});

test('negative controls: the scans fail on a reader that sets daily_run_at and on a build that passes a user id', () => {
  const reader = read('lib/discovery/read-anonymous-bucket.ts');
  assert.ok(dailyRunProblems([{ path: 'r.ts', source: `${reader}\nconst x = { dailyRunAt: now };` }]).length > 0);
  assert.ok(dailyRunProblems([{ path: 'r.ts', source: `${reader}\nsql\`UPDATE discovery_buckets SET daily_run_at = now()\`` }]).length > 0);
  assert.deepStrictEqual(dailyRunProblems([{ path: 'r.ts', source: '// dailyRunAt in a comment only' }]), []);
  const build = read('lib/discovery/build-anonymous-bucket.ts');
  assert.ok(userInputProblems([{ path: 'b.ts', source: build.replaceAll('userId: null', 'userId: viewerId') }]).length > 0);
  assert.ok(userInputProblems([{ path: 'b.ts', source: `${build}\nloadDiscoveryCandidates({ userId, now });` }]).length > 0);
});
