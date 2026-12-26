import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

// Story 15.11 (AD-67 rules 3 and 5; Story 15.12 adds the user step as the second allowed file): a source-scan ratchet (a regex scan with comments stripped, not a full guarantee; the negative controls
// show it can fail). It pins that (1) only `daily-rebuild.ts` and `daily-user-rebuild.ts` pass `dailyRunAt` to a write (a read never sets `daily_run_at`: the other side of
// the ratchet of Story 15.6), and (2) the Notifier handles the `discovery-rebuild` branch before the sweeps.
const SRC = resolve(process.cwd(), 'src');
const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : [];
  });
}

/** Files that hand a `dailyRunAt` to a write (`dailyRunAt:` or shorthand), other than the two stores themselves and the daily run (the tick and its user step). */
export function dailyRunWriterProblems(files: { path: string; source: string }[]): string[] {
  const allowed = new Set(['lib/discovery/daily-rebuild.ts', 'lib/discovery/daily-user-rebuild.ts', 'lib/discovery/anonymous-bucket-store.ts', 'lib/discovery/user-bucket-store.ts']);
  return files
    .filter((f) => !allowed.has(f.path) && /\bdailyRunAt\b\s*[:,}]/.test(stripComments(f.source)) && /writeAnonymousBucket|writeUserBucket/.test(stripComments(f.source)))
    .map((f) => `${f.path} passes dailyRunAt to a write`);
}

/** The Notifier source: the `discovery-rebuild` branch must sit before the first sweep call. */
export function notifierBranchProblems(source: string): string[] {
  const code = stripComments(source);
  const branch = code.indexOf("'discovery-rebuild'");
  const firstSweep = code.search(/await\s+sendQuotaWarningEmails\(/);
  const problems: string[] = [];
  if (branch < 0) problems.push('no discovery-rebuild branch');
  if (firstSweep < 0) problems.push('no sweep call found');
  if (branch >= 0 && firstSweep >= 0 && branch > firstSweep) problems.push('the discovery-rebuild branch is after the sweeps');
  if (!/return;\s*\}/.test(code.slice(branch, firstSweep))) problems.push('the branch does not return before the sweeps');
  return problems;
}

const real = () => sourceFiles(SRC).map((full) => ({ path: relative(SRC, full).split('\\').join('/'), source: readFileSync(full, 'utf8') }));

test('only the daily run passes dailyRunAt to a write', () => {
  assert.deepStrictEqual(dailyRunWriterProblems(real()), []);
  assert.ok(/dailyRunAt/.test(stripComments(readFileSync(join(SRC, 'lib/discovery/daily-rebuild.ts'), 'utf8'))), 'the daily run does pass it');
  assert.ok(/dailyRunAt/.test(stripComments(readFileSync(join(SRC, 'lib/discovery/daily-user-rebuild.ts'), 'utf8'))), 'the user step does pass it');
});

test('the Notifier handles discovery-rebuild before the sweeps and returns', () => {
  assert.deepStrictEqual(notifierBranchProblems(readFileSync(join(SRC, 'lambdas/notifier.ts'), 'utf8')), []);
});

test('negative controls: a read path that passes dailyRunAt, and a Notifier with the branch after the sweeps, are caught', () => {
  const reader = readFileSync(join(SRC, 'lib/discovery/read-anonymous-bucket.ts'), 'utf8');
  assert.ok(dailyRunWriterProblems([{ path: 'lib/discovery/read-anonymous-bucket.ts', source: `${reader}\nawait writeAnonymousBucket({ lists, forDay, generatedAt, builtBy: 'INLINE', dailyRunAt: now });` }]).length > 0);
  assert.deepStrictEqual(dailyRunWriterProblems([{ path: 'x.ts', source: '// writeAnonymousBucket({ dailyRunAt: now })' }]), []);
  // Story 15.12: the read paths of the signed-in bucket may not pass it either (the merged read, the own-bucket reader).
  for (const path of ['lib/discovery/read-own-bucket.ts', 'lib/discovery/merge-own-with-anonymous.ts']) {
    const source = readFileSync(join(SRC, path), 'utf8');
    assert.deepStrictEqual(dailyRunWriterProblems([{ path, source }]), [], `${path} is clean today`);
    assert.ok(dailyRunWriterProblems([{ path, source: `${source}\nawait writeUserBucket({ userId, lists, forDay, generatedAt, builtBy: 'INLINE', dailyRunAt: now });` }]).length > 0, `${path} passing dailyRunAt is caught`);
  }
  const notifier = readFileSync(join(SRC, 'lambdas/notifier.ts'), 'utf8');
  const sweepsFirst = `export const h = async () => { await sendQuotaWarningEmails(); if (event.jobType === 'discovery-rebuild') { return; } };`;
  assert.ok(notifierBranchProblems(sweepsFirst).length > 0);
  assert.ok(notifierBranchProblems(notifier.replace(/return;\n\s*\}/, '}')).length > 0, 'a branch that falls through to the sweeps is caught');
});
