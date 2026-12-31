import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

// Story 15.9 AC 15 (AD-66 rule 8, AD-69 rule 5): a source-scan ratchet in the style of `user-bucket.ratchet.test.ts`. Comments are stripped; it is a
// regex scan, not a full guarantee; each rule has a negative control that shows it can fail.
const SRC = resolve(process.cwd(), 'src');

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

const BATCH = 'lib/discovery/next-discovery-batch.ts';
const RECORD = 'lib/discovery/record-discovery-read.ts';

export function batchFileProblems(code: string): string[] {
  const problems: string[] = [];
  if (/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/i.test(code) || /\.(insert|update|delete)\(/.test(code)) problems.push('writes a table');
  if (/\b(writeUserBucket|markDiscoveryInputsChanged|lockUserDiscoveryState)\b/.test(code)) problems.push('calls a writer of the bucket or the state');
  if (!/claimOnDemandBuild\(\{[^}]*exemption:\s*'NONE'/.test(code)) problems.push("does not claim with exemption: 'NONE'");
  if (/process\.env/.test(code)) problems.push('reads process.env');
  if (/Promise\.all/.test(code)) problems.push('uses Promise.all');
  if (/read-own-bucket/.test(code)) problems.push('imports read-own-bucket');
  return problems;
}

/** The text of `Mutation.nextDiscoveryBatch` in the resolver map (from its key to the next resolver key at the same indent). */
export function resolverBody(code: string): string | null {
  const start = code.search(/^ {4}nextDiscoveryBatch:\s*async/m);
  if (start < 0) return null;
  const rest = code.slice(start + 1);
  const next = rest.search(/^ {4}\w+:\s*(async|\()/m);
  return next < 0 ? rest : rest.slice(0, next);
}
export function resolverProblems(body: string | null): string[] {
  if (body === null) return ['the resolver is missing'];
  const problems: string[] = [];
  const statements = body.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!/^nextDiscoveryBatch:\s*async .*=> \{$/.test(statements[0] ?? '') || !/^const \w+ = requireAuth\(context\);$/.test(statements[1] ?? '')) {
    problems.push('requireAuth(context) is not the first statement');
  }
  if (!/\breturn nextDiscoveryBatch\(/.test(body)) problems.push('it does not call the function');
  if (/\bdb\.|\bsql`|\.execute\(/.test(body)) problems.push('it runs a statement itself');
  return problems;
}

export function recordFileProblems(code: string): string[] {
  const problems: string[] = [];
  if (!/discovered_ids/.test(code)) problems.push('does not write discovered_ids');
  if (/inputs_changed_at|discovery_buckets|on_demand_|last_on_demand/.test(code)) problems.push('names a column or table a read must not touch');
  return problems;
}

const real = productionSources(SRC);
const find = (path: string) => real.find((f) => f.path === path);

test('next-discovery-batch.ts writes no table, claims with NONE, reads no env and runs no Promise.all (AD-66 rule 8)', () => {
  assert.ok(find(BATCH), 'the file is on the scan');
  assert.deepStrictEqual(batchFileProblems(find(BATCH)!.code), []);
  const ok = "await claimOnDemandBuild({ userId, now, exemption: 'NONE' });";
  assert.deepStrictEqual(batchFileProblems(ok), []);
  assert.strictEqual(batchFileProblems(`${ok} await db.execute(sql\`INSERT INTO x VALUES (1)\`)`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} await db.update(t).set({})`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} await writeUserBucket({})`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} await markDiscoveryInputsChanged(u)`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} await lockUserDiscoveryState(u)`).length, 1);
  assert.strictEqual(batchFileProblems("await claimOnDemandBuild({ userId, now, exemption: 'ALLOWED' });").length, 1);
  assert.strictEqual(batchFileProblems(`${ok} const x = process.env.A;`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} await Promise.all([a, b]);`).length, 1);
  assert.strictEqual(batchFileProblems(`${ok} import { readOwnBucket } from './read-own-bucket.js';`).length, 1);
  assert.deepStrictEqual(batchFileProblems(stripComments(`${ok}\n// INSERT INTO x in a comment`)), []);
});

test('Mutation.nextDiscoveryBatch calls requireAuth first and the function, and runs no statement', () => {
  const resolvers = find('schema/resolver-modules/discovery.ts');
  assert.ok(resolvers);
  assert.deepStrictEqual(resolverProblems(resolverBody(resolvers!.code)), []);
  const good = '    nextDiscoveryBatch: async (_, a, context) => {\n      const authUser = requireAuth(context);\n      return nextDiscoveryBatch({});\n    },\n    other: async () => {},';
  assert.deepStrictEqual(resolverProblems(resolverBody(good)), []);
  const late = '    nextDiscoveryBatch: async (_, a, context) => {\n      check();\n      const authUser = requireAuth(context);\n      return nextDiscoveryBatch({});\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(late)).length, 1, 'auth not first');
  const noCall = '    nextDiscoveryBatch: async (_, a, context) => {\n      const authUser = requireAuth(context);\n      return [];\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(noCall)).length, 1, 'no function call');
  const raw = '    nextDiscoveryBatch: async (_, a, context) => {\n      const authUser = requireAuth(context);\n      await db.execute(sql`x`);\n      return nextDiscoveryBatch({});\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(raw)).length, 1, 'raw statement');
  assert.deepStrictEqual(resolverProblems(resolverBody('const x = 1;')), ['the resolver is missing']);
});

test('record-discovery-read.ts writes discovered_ids and never names the stale or budget columns or the buckets (AD-66 rule 7)', () => {
  assert.ok(find(RECORD), 'the file is on the scan');
  assert.deepStrictEqual(recordFileProblems(find(RECORD)!.code), []);
  assert.deepStrictEqual(recordFileProblems('SET discovered_ids = x'), []);
  assert.strictEqual(recordFileProblems('const x = 1;').length, 1, 'no discovered_ids');
  assert.strictEqual(recordFileProblems('discovered_ids; SET inputs_changed_at = now()').length, 1);
  assert.strictEqual(recordFileProblems('discovered_ids; db.insert(discovery_buckets)').length, 1);
  assert.strictEqual(recordFileProblems('discovered_ids; on_demand_count = 0').length, 1);
});
