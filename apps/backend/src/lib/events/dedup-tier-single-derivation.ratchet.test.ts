import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 11.30 (AC 7, AC 9; backend-database.md "Event dedup entry points"): one tier derivation, one reader of the switch.
// Every backend reader (ingestion, the drain, `evaluateBacklogRow`, the AI review export, the re-extract preview and Apply) gets its tier from
// `decideMatchTierWithCoreName`; no file under `apps/backend/src` calls `decideMatchTier`, `computeMatchScore` or `classifyMatchTier` itself.
// A source scan with comments stripped, not a full guarantee. The backend tests run with `apps/backend` as the working directory.
const SRC = resolve(process.cwd(), 'src');

function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return productionFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const SECOND_DERIVATION = /\b(decideMatchTier|computeMatchScore|classifyMatchTier)\b/;

export function findSecondTierDerivation(source: string): string | null {
  return SECOND_DERIVATION.exec(stripComments(source))?.[1] ?? null;
}

test('no production file under apps/backend/src derives a tier outside the one helper', () => {
  const offenders = productionFiles(SRC)
    .map((file) => ({ file, found: findSecondTierDerivation(readFileSync(file, 'utf8')) }))
    .filter((entry) => entry.found !== null)
    .map((entry) => `${entry.file}: ${entry.found}`);
  assert.deepStrictEqual(offenders, []);
});

test('negative control: the scan fails on a call and on an import, and passes on the helper and on comments', () => {
  assert.strictEqual(findSecondTierDerivation("const d = decideMatchTier({ a: 1 });"), 'decideMatchTier');
  assert.strictEqual(findSecondTierDerivation("import { computeMatchScore } from '@festgrid/domain/events';"), 'computeMatchScore');
  assert.strictEqual(findSecondTierDerivation('const t = classifyMatchTier(0.5);'), 'classifyMatchTier');
  assert.strictEqual(findSecondTierDerivation('const d = decideMatchTierWithCoreName(input);'), null);
  assert.strictEqual(findSecondTierDerivation('// decideMatchTier is not called here\n/* computeMatchScore */ const x = 1;'), null);
});

test('the switch DEDUP_CORE_NAME_CLUE is read in env.ts only', () => {
  const readers = productionFiles(SRC)
    .filter((file) => /process\.env\b[^;\n]*DEDUP_CORE_NAME_CLUE/.test(stripComments(readFileSync(file, 'utf8'))))
    .map((file) => file.slice(SRC.length + 1));
  assert.deepStrictEqual(readers, ['env.ts']);
  const env = readFileSync(join(SRC, 'env.ts'), 'utf8');
  assert.ok(env.includes("process.env.DEDUP_CORE_NAME_CLUE === 'true'"));
});
