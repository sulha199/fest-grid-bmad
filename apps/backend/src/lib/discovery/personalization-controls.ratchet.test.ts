import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

// Story 15.10 AC 11 (AD-68 rule 2, AD-64 rule 4, AD-69 rule 5): a source-scan ratchet in the style of `not-interested.ratchet.test.ts`. Comments are
// stripped; it is a regex scan, not a full guarantee; each rule has a negative control that shows it can fail.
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

const CONTROLS = 'lib/discovery/personalization-controls.ts';

/** Rules for the controls file. `user_settings` (the settings update) is the one table it may write itself. */
export function controlsProblems(code: string): string[] {
  const problems: string[] = [];
  if (/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(discovery_buckets|user_discovery_state|event_not_interested)\b/i.test(code)
    || /\.(insert|update|delete)\(\s*(discoveryBuckets|userDiscoveryState|eventNotInterested)\b/.test(code)) {
    problems.push('writes a discovery table itself instead of through its writer file');
  }
  if (/process\.env/.test(code)) problems.push('reads process.env');
  if (/Promise\.all/.test(code)) problems.push('uses Promise.all');
  // One transaction per exported function, the lock the first statement in it.
  for (const name of ['updateSettingsWithPersonalization', 'resetPersonalization']) {
    const start = code.search(new RegExp(`export async function ${name}\\b`));
    if (start < 0) { problems.push(`${name} is missing`); continue; }
    const rest = code.slice(start + 1);
    const next = rest.search(/\nexport /);
    const body = next < 0 ? rest : rest.slice(0, next);
    if ((body.match(/db\.transaction\(/g) ?? []).length !== 1) problems.push(`${name} does not open exactly one db.transaction`);
    const inside = body.slice(body.indexOf('db.transaction('));
    const firstCall = inside.match(/await\s+(\w+)\(tx\b|await\s+tx\./);
    if (!firstCall || firstCall[1] !== 'lockUserDiscoveryState') problems.push(`${name} does not call lockUserDiscoveryState first in its transaction`);
  }
  return problems;
}

/** The text of one resolver in the map (from its key to the next resolver key at the same indent). */
export function resolverBody(code: string, name: string): string | null {
  const start = code.search(new RegExp(`^ {4}${name}:\\s*async`, 'm'));
  if (start < 0) return null;
  const rest = code.slice(start + 1);
  const next = rest.search(/^ {4}\w+:\s*(async|\()/m);
  return next < 0 ? rest : rest.slice(0, next);
}

export function resetResolverProblems(body: string | null): string[] {
  if (body === null) return ['the resolver is missing'];
  const problems: string[] = [];
  const statements = body.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!/^resetPersonalization:\s*async .*=> \{$/.test(statements[0] ?? '') || !/^const \w+ = requireAuth\(context\);$/.test(statements[1] ?? '')) {
    problems.push('requireAuth(context) is not the first statement');
  }
  if (!/\breturn resetPersonalization\(/.test(body)) problems.push('it does not call the function');
  if (/\bdb\.|\bsql`|\.execute\(/.test(body)) problems.push('it runs a raw statement');
  return problems;
}

export function settingsBranchProblems(body: string | null): string[] {
  if (body === null) return ['the resolver is missing'];
  const problems: string[] = [];
  const auth = body.indexOf('requireAuth(context)');
  const branch = body.indexOf('updateSettingsWithPersonalization(');
  if (auth < 0 || branch < 0 || auth > branch) problems.push('requireAuth does not come before the personalization branch');
  // The branch is the call `updateSettingsWithPersonalization( ... )`: its end is the closing parenthesis that balances the opening one. No end found
  // means the check would slice nothing and pass: that is a problem, not a pass.
  let end = -1;
  if (branch >= 0) {
    let depth = 0;
    for (let i = body.indexOf('(', branch); i >= 0 && i < body.length; i++) {
      if (body[i] === '(') depth++;
      else if (body[i] === ')' && --depth === 0) { end = i; break; }
    }
    if (end < 0) problems.push('the end of the personalization branch is not found, so it cannot be checked');
  }
  const branchText = branch < 0 || end < 0 ? '' : body.slice(branch, end + 1);
  if (/\bsql`|\.execute\(|\bdb\.(update|insert|delete|transaction)/.test(branchText)) problems.push('the personalization branch runs a raw statement');
  return problems;
}

const real = productionSources(SRC);
const find = (path: string) => real.find((f) => f.path === path);

test('personalization-controls.ts: no discovery table written, no process.env, no Promise.all, one transaction, lock first (AC 11)', () => {
  assert.deepStrictEqual(controlsProblems(find(CONTROLS)!.code), []);
  const base = find(CONTROLS)!.code;
  assert.strictEqual(controlsProblems(`${base}\nawait tx.delete(eventNotInterested);`).length, 1, 'a direct delete of the marks');
  assert.strictEqual(controlsProblems(`${base}\nawait tx.execute(sql\`UPDATE user_discovery_state SET x = 1\`);`).length, 1, 'a direct state write');
  assert.strictEqual(controlsProblems(`${base}\nconst x = process.env.A;`).length, 1);
  assert.strictEqual(controlsProblems(`${base}\nawait Promise.all([]);`).length, 1);
  assert.ok(controlsProblems(base.replace('await lockUserDiscoveryState(tx, userId);\n    await deleteUserBucket', 'await deleteUserBucket(tx, userId);\n    await lockUserDiscoveryState(tx, userId);\n    await deleteUserBucket')).length >= 1, 'the lock is not first');
  assert.ok(controlsProblems(base.replace('await db.transaction(', 'await foo(')).length >= 1, 'no transaction');
  assert.deepStrictEqual(controlsProblems(`${base}\n${stripComments('// DELETE FROM event_not_interested in a comment')}`), [], 'a comment is not a write');
});

test('Mutation.resetPersonalization calls requireAuth first and the function, and runs no statement (AC 11)', () => {
  const resolvers = find('schema/resolvers.ts');
  assert.ok(resolvers);
  assert.deepStrictEqual(resetResolverProblems(resolverBody(resolvers!.code, 'resetPersonalization')), []);
  const late = '    resetPersonalization: async (_, __, context) => {\n      check();\n      const authUser = requireAuth(context);\n      return resetPersonalization({});\n    },\n    other: async () => {},';
  assert.strictEqual(resetResolverProblems(resolverBody(late, 'resetPersonalization')).length, 1, 'auth not first');
  const raw = '    resetPersonalization: async (_, __, context) => {\n      const authUser = requireAuth(context);\n      await db.execute(sql`x`);\n      return resetPersonalization({});\n    },\n    other: async () => {},';
  assert.strictEqual(resetResolverProblems(resolverBody(raw, 'resetPersonalization')).length, 1, 'raw statement');
  const noCall = '    resetPersonalization: async (_, __, context) => {\n      const authUser = requireAuth(context);\n      return true;\n    },\n    other: async () => {},';
  assert.strictEqual(resetResolverProblems(resolverBody(noCall, 'resetPersonalization')).length, 1, 'no call');
  assert.deepStrictEqual(resetResolverProblems(resolverBody('const x = 1;', 'resetPersonalization')), ['the resolver is missing']);
});

test('the settings resolver checks the session before the personalization branch and hands over with no raw statement (AC 11)', () => {
  const resolvers = find('schema/resolvers.ts');
  assert.deepStrictEqual(settingsBranchProblems(resolverBody(resolvers!.code, 'updateUserSettings')), []);
  const early = '    updateUserSettings: async () => {\n      await updateSettingsWithPersonalization({ a: 1 }),\n      const authUser = requireAuth(context);\n    },\n    other: async () => {},';
  assert.strictEqual(settingsBranchProblems(resolverBody(early, 'updateUserSettings')).length, 1);
  const raw = '    updateUserSettings: async () => {\n      const authUser = requireAuth(context);\n      await updateSettingsWithPersonalization({ a: db.update(x) }),\n    },\n    other: async () => {},';
  assert.strictEqual(settingsBranchProblems(resolverBody(raw, 'updateUserSettings')).length, 1);
  // Negative control: the call's parenthesis is never closed (the end cannot be found) must fail, not slice an empty text and pass.
  const noEnd = '    updateUserSettings: async () => {\n      const authUser = requireAuth(context);\n      await updateSettingsWithPersonalization({ a: db.update(x) }\n    },\n    other: async () => {},';
  assert.strictEqual(settingsBranchProblems(resolverBody(noEnd, 'updateUserSettings')).length, 1, 'no end of the branch');
  // Negative control: the branch never hands over to the function.
  const noHandOver = '    updateUserSettings: async () => {\n      const authUser = requireAuth(context);\n      return 1;\n    },\n    other: async () => {},';
  assert.strictEqual(settingsBranchProblems(resolverBody(noHandOver, 'updateUserSettings')).length, 1, 'no hand over');
});
