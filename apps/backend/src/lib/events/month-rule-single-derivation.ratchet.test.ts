import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 11.35 (AC 6, backend-database.md "Event dedup entry points"): one rule-M derivation, one reader of the switch. The month-placeholder
// decision is made by `decideMonthPlaceholderMatch` (packages/domain) and only the two callers named below call it: the ingestion matcher and
// `evaluateStoredPair` (through which the backlog drain, `evaluateBacklogRow`, the AI review export and the evaluation mode go). The re-extract
// preview and Apply reach it through `evaluateIngestionMatch` -> `findMatchingEventWithClue`. Nothing else derives a case, a gate or a name
// strength of rule M. A source scan with comments stripped, not a full guarantee. The backend tests run with `apps/backend` as the working directory.
const SRC = resolve(process.cwd(), 'src');
const ALLOWED_CALLERS = ['lib/events/drain-match-backlog.ts', 'lib/events/match-event-to-existing.ts'];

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

const RULE_M_DERIVATION = /\b(decideMonthPlaceholderMatch|pickMonthPlaceholderCandidate|monthRuleCase|settledCountry)\b/;

export function findRuleMDerivation(source: string): string | null {
  return RULE_M_DERIVATION.exec(stripComments(source))?.[1] ?? null;
}

test('only the named callers derive rule M under apps/backend/src', () => {
  const offenders = productionFiles(SRC)
    .map((file) => ({ file: file.slice(SRC.length + 1).replace(/\\/g, '/'), found: findRuleMDerivation(readFileSync(file, 'utf8')) }))
    .filter((entry) => entry.found !== null && !ALLOWED_CALLERS.includes(entry.file))
    .map((entry) => `${entry.file}: ${entry.found}`);
  assert.deepStrictEqual(offenders, []);
  for (const caller of ALLOWED_CALLERS) assert.notStrictEqual(findRuleMDerivation(readFileSync(join(SRC, caller), 'utf8')), null, `${caller} is still a caller`);
});

test('negative control: the scan fails on a call and on an import, and passes on comments and on the tier-only helpers', () => {
  assert.strictEqual(findRuleMDerivation('const d = decideMonthPlaceholderMatch({ a: 1 });'), 'decideMonthPlaceholderMatch');
  assert.strictEqual(findRuleMDerivation("import { pickMonthPlaceholderCandidate } from '@festgrid/domain/events';"), 'pickMonthPlaceholderCandidate');
  assert.strictEqual(findRuleMDerivation('const c = monthRuleCase(a, b);'), 'monthRuleCase');
  assert.strictEqual(findRuleMDerivation('// decideMonthPlaceholderMatch is called elsewhere\n/* settledCountry */ const x = 1;'), null);
  assert.strictEqual(findRuleMDerivation('const d = decideMatchTierWithCoreName(input); isMonthOnlySchedules(rows);'), null);
});

test('the switch DEDUP_MONTH_PLACEHOLDER is read in env.ts only', () => {
  const readers = productionFiles(SRC)
    .filter((file) => /process\.env\b[^;\n]*DEDUP_MONTH_PLACEHOLDER/.test(stripComments(readFileSync(file, 'utf8'))))
    .map((file) => file.slice(SRC.length + 1).replace(/\\/g, '/'));
  assert.deepStrictEqual(readers, ['env.ts']);
  const env = readFileSync(join(SRC, 'env.ts'), 'utf8');
  assert.ok(env.includes('process.env.DEDUP_MONTH_PLACEHOLDER'));
});

test('negative control: the switch scan fails on a second reader', () => {
  assert.ok(/process\.env\b[^;\n]*DEDUP_MONTH_PLACEHOLDER/.test(stripComments("const m = process.env.DEDUP_MONTH_PLACEHOLDER === 'all';")));
});
