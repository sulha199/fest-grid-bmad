import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

// Story 15.8 AC 10 (AD-68 rule 2, AD-69 rule 5): a source-scan ratchet in the style of `user-bucket.ratchet.test.ts`. Comments are stripped;
// it is a regex scan, not a full guarantee; each rule has a negative control that shows it can fail.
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

const WRITER = 'lib/discovery/not-interested-writers.ts';
const writesMarks = (code: string) =>
  /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+event_not_interested\b/i.test(code) || /\.(insert|update|delete)\(\s*eventNotInterested\b/.test(code);
const isTestSupport = (path: string) => path.startsWith('lib/test-support/');

export function writerProblems(files: Source[]): string[] {
  return files.filter((f) => !isTestSupport(f.path) && f.path !== WRITER && writesMarks(f.code)).map((f) => `${f.path} writes event_not_interested`);
}

/** The text of `Mutation.setNotInterested` in the resolver map (from its key to the next resolver key at the same indent). */
export function resolverBody(code: string): string | null {
  const start = code.search(/^ {4}setNotInterested:\s*async/m);
  if (start < 0) return null;
  const rest = code.slice(start + 1);
  const next = rest.search(/^ {4}\w+:\s*(async|\()/m);
  return next < 0 ? rest : rest.slice(0, next);
}
export function resolverProblems(body: string | null): string[] {
  if (body === null) return ['the resolver is missing'];
  const problems: string[] = [];
  const statements = body.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!/^setNotInterested:\s*async .*=> \{$/.test(statements[0] ?? '') || !/^const \w+ = requireAuth\(context\);$/.test(statements[1] ?? '')) {
    problems.push('requireAuth(context) is not the first statement');
  }
  if (!/\breturn setNotInterested\(/.test(body)) problems.push('it does not call the writer function');
  if (/\bdb\.|\bsql`|\.execute\(|eventNotInterested/.test(body)) problems.push('it runs a statement or touches the table itself');
  return problems;
}

export function writerFileProblems(code: string): string[] {
  const problems: string[] = [];
  if (/process\.env/.test(code)) problems.push('reads process.env');
  if (/user_discovery_state|discovery_buckets|discovered_ids|userDiscoveryState|discoveryBuckets|inputs_changed_at/.test(code)) problems.push('names a table or column a mark must not touch');
  return problems;
}

/** Story 17.3 (`FIND-261227-p1c`): the writer's `value: true` path takes the user's discovery lock before it writes. */
export function writerLockProblems(code: string): string[] {
  const lock = code.search(/\blockUserDiscoveryState\(/);
  const insert = code.search(/INSERT\s+INTO\s+event_not_interested\b/i);
  const problems: string[] = [];
  if (lock < 0) problems.push('the writer never calls lockUserDiscoveryState');
  if (insert < 0) problems.push('the writer has no insert');
  if (lock >= 0 && insert >= 0 && lock > insert) problems.push('lockUserDiscoveryState is called after the insert');
  if (lock >= 0 && !/\bdb\.transaction\(/.test(code)) problems.push('the lock is taken outside a db.transaction');
  return problems;
}

const real = productionSources(SRC);
const find = (path: string) => real.find((f) => f.path === path);

test('only not-interested-writers.ts writes event_not_interested (AD-68 rule 2)', () => {
  assert.deepStrictEqual(writerProblems(real), []);
  assert.ok(find(WRITER), 'the named writer is on the scan');
  assert.ok(writesMarks(find(WRITER)!.code), 'the writer really writes the table');
  const stray = (code: string): Source[] => [{ path: 'lib/other/stray.ts', code: stripComments(code) }];
  assert.strictEqual(writerProblems(stray('await db.execute(sql`INSERT INTO event_not_interested (a) VALUES (1)`)')).length, 1);
  assert.strictEqual(writerProblems(stray('await db.execute(sql`DELETE FROM event_not_interested WHERE x`)')).length, 1);
  assert.strictEqual(writerProblems(stray('await db.update(eventNotInterested).set({})')).length, 1);
  assert.strictEqual(writerProblems(stray('await tx.delete(eventNotInterested)')).length, 1);
  assert.deepStrictEqual(writerProblems(stray('// DELETE FROM event_not_interested in a comment\nconst x = 1;')), [], 'a comment is not a write');
  assert.deepStrictEqual(writerProblems([{ path: 'lib/test-support/x.ts', code: 'await db.delete(eventNotInterested)' }]), [], 'test support is the row-count ratchet\'s');
});

test('Mutation.setNotInterested calls requireAuth first and the writer, and runs no statement (AD-68 rule 2)', () => {
  const resolvers = find('schema/resolver-modules/discovery.ts');
  assert.ok(resolvers);
  assert.deepStrictEqual(resolverProblems(resolverBody(resolvers!.code)), []);
  const good = '    setNotInterested: async (_, { eventId, value }, context) => {\n      const authUser = requireAuth(context);\n      return setNotInterested({ userId: authUser.userId });\n    },\n    other: async () => {},';
  assert.deepStrictEqual(resolverProblems(resolverBody(good)), []);
  const late = '    setNotInterested: async (_, a, context) => {\n      check();\n      const authUser = requireAuth(context);\n      return setNotInterested({});\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(late)).length, 1, 'auth not first');
  const noWriter = '    setNotInterested: async (_, a, context) => {\n      const authUser = requireAuth(context);\n      return true;\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(noWriter)).length, 1, 'no writer call');
  const raw = '    setNotInterested: async (_, a, context) => {\n      const authUser = requireAuth(context);\n      await db.execute(sql`x`);\n      return setNotInterested({});\n    },\n    other: async () => {},';
  assert.strictEqual(resolverProblems(resolverBody(raw)).length, 1, 'raw statement');
  assert.deepStrictEqual(resolverProblems(resolverBody('const x = 1;')), ['the resolver is missing']);
});

test('the writer file never reads process.env and never names the bucket or state tables (AC 3)', () => {
  assert.deepStrictEqual(writerFileProblems(find(WRITER)!.code), []);
  assert.strictEqual(writerFileProblems('const x = process.env.A;').length, 1);
  assert.strictEqual(writerFileProblems('UPDATE user_discovery_state SET inputs_changed_at = now()').length, 1);
  assert.strictEqual(writerFileProblems('db.insert(discoveryBuckets)').length, 1);
  assert.strictEqual(writerFileProblems('const ids = discovered_ids;').length, 1);
});

test('the writer takes lockUserDiscoveryState before its insert, in a transaction (Story 17.3)', () => {
  assert.deepStrictEqual(writerLockProblems(find(WRITER)!.code), []);
  const good = 'await db.transaction(async (tx) => { await lockUserDiscoveryState(tx, u); await tx.execute(sql`INSERT INTO event_not_interested (a) VALUES (1)`); });';
  assert.deepStrictEqual(writerLockProblems(good), []);
  assert.deepStrictEqual(writerLockProblems('await db.execute(sql`INSERT INTO event_not_interested (a) VALUES (1)`);'), ['the writer never calls lockUserDiscoveryState']);
  const after = 'await db.transaction(async (tx) => { await tx.execute(sql`INSERT INTO event_not_interested (a) VALUES (1)`); await lockUserDiscoveryState(tx, u); });';
  assert.deepStrictEqual(writerLockProblems(after), ['lockUserDiscoveryState is called after the insert']);
  const noTx = 'await lockUserDiscoveryState(db, u); await db.execute(sql`INSERT INTO event_not_interested (a) VALUES (1)`);';
  assert.deepStrictEqual(writerLockProblems(noTx), ['the lock is taken outside a db.transaction']);
});
