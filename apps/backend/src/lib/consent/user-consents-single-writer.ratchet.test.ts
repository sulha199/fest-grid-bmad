import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

// Story 17.1 AC 12 (AD-76 rule 3, AD-69 rule 1): a source-scan ratchet in the style of `personalization-controls.ratchet.test.ts`. Only
// `lib/consent/consent-store.ts` writes `user_consents`, and `personalization_enabled` is set to `true` only by the one step of
// `lib/discovery/personalization-controls.ts` (which needs the 18+ confirmation or an active consent). Comments are stripped; it is a regex scan, not a
// full guarantee; each rule has a negative control that shows it can fail. Test files and `lib/test-support/` (fixtures written through the database) are skipped.
const SRC = resolve(process.cwd(), 'src');

type Source = { path: string; code: string };

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function productionSources(dir: string): Source[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === 'generated' || entry === 'node_modules' || entry === 'test-support' ? [] : productionSources(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [{ path: relative(SRC, path).split(sep).join('/'), code: stripComments(readFileSync(path, 'utf8')) }] : [];
  });
}

const STORE = 'lib/consent/consent-store.ts';
const CONTROLS = 'lib/discovery/personalization-controls.ts';

/** A file that is not the store writes the consent table. */
export function consentWriterProblems(path: string, code: string): string[] {
  if (path === STORE) return [];
  const problems: string[] = [];
  if (/\.(insert|update|delete)\(\s*userConsents\b/.test(code)) problems.push(`${path} writes userConsents through the query builder`);
  if (/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(public\.)?"?user_consents\b/i.test(code)) problems.push(`${path} writes user_consents with raw SQL`);
  return problems;
}

/** A file that is not the controls sets the personalization switch to true (or sets it at all through the builder). */
export function switchWriterProblems(path: string, code: string): string[] {
  if (path === CONTROLS) return [];
  const problems: string[] = [];
  if (/personalizationEnabled\s*:\s*true\b/.test(code)) problems.push(`${path} holds the literal personalizationEnabled: true`);
  if (/personalization_enabled\s*=\s*true\b/i.test(code)) problems.push(`${path} sets personalization_enabled = true in SQL`);
  if (/\.set\(\s*\{[^}]*\bpersonalizationEnabled\b/.test(code)) problems.push(`${path} sets personalizationEnabled through the query builder`);
  return problems;
}

/** Inside the controls file the switch is written in exactly one place. */
export function controlsSwitchProblems(code: string): string[] {
  const writes = code.match(/\.set\(\s*updateData\b/g) ?? [];
  return writes.length === 1 ? [] : [`the controls file has ${writes.length} settings updates, expected 1`];
}

const real = productionSources(SRC);

test('only consent-store.ts writes user_consents', () => {
  assert.ok(real.some((f) => f.path === STORE), 'the store exists');
  const problems = real.flatMap((f) => consentWriterProblems(f.path, f.code));
  assert.deepStrictEqual(problems, []);
  // Negative controls.
  assert.strictEqual(consentWriterProblems('lib/x.ts', 'await db.insert(userConsents).values({});').length, 1);
  assert.strictEqual(consentWriterProblems('lib/x.ts', 'await tx.update(userConsents).set({});').length, 1);
  assert.strictEqual(consentWriterProblems('lib/x.ts', 'await tx.delete( userConsents );').length, 1);
  assert.strictEqual(consentWriterProblems('lib/x.ts', 'await tx.execute(sql`INSERT INTO user_consents (a) VALUES (1)`);').length, 1);
  assert.strictEqual(consentWriterProblems('lib/x.ts', 'await tx.execute(sql`delete from user_consents`);').length, 1);
  assert.deepStrictEqual(consentWriterProblems('lib/x.ts', 'await db.select().from(userConsents);'), [], 'a read is fine');
  assert.deepStrictEqual(consentWriterProblems(STORE, 'await tx.insert(userConsents).values({});'), [], 'the store itself');
  assert.deepStrictEqual(consentWriterProblems('lib/x.ts', stripComments('// await db.insert(userConsents)')), [], 'a comment is not a write');
});

test('personalization_enabled becomes true only through personalization-controls.ts', () => {
  const problems = real.flatMap((f) => switchWriterProblems(f.path, f.code));
  assert.deepStrictEqual(problems, []);
  const controls = real.find((f) => f.path === CONTROLS);
  assert.ok(controls);
  assert.deepStrictEqual(controlsSwitchProblems(controls!.code), []);
  // Negative controls.
  assert.strictEqual(switchWriterProblems('lib/x.ts', 'await db.update(userSettings).set({ personalizationEnabled: x });').length, 1, 'a builder write');
  assert.strictEqual(switchWriterProblems('lib/x.ts', 'const v = { personalizationEnabled: true };').length, 1, 'the literal');
  assert.strictEqual(switchWriterProblems('lib/x.ts', 'await tx.execute(sql`UPDATE user_settings SET personalization_enabled = true`);').length, 1, 'raw SQL');
  assert.deepStrictEqual(switchWriterProblems('lib/x.ts', 'const v = { personalizationEnabled: false };'), [], 'false is not a grant');
  assert.deepStrictEqual(switchWriterProblems(CONTROLS, 'set({ personalizationEnabled: true })'), [], 'the controls file');
  assert.strictEqual(controlsSwitchProblems(`${controls!.code}\nawait tx.update(userSettings).set(updateData);`).length, 1, 'a second update in the controls file');
  assert.strictEqual(controlsSwitchProblems('nothing').length, 1, 'no update at all');
});
