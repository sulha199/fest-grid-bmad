import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 11.35 (AC 6, backend-database.md "Event dedup entry points"): one rule-M derivation, one reader of the switch. The month-placeholder
// decision is made by `decideMonthPlaceholderMatch` (packages/domain), reached through the dedup port, and only the two callers named below ask it: the ingestion matcher and
// `evaluateStoredPair` (through which the backlog drain, `evaluateBacklogRow`, the AI review export and the evaluation mode go). The re-extract
// preview and Apply reach it through `evaluateIngestionMatch` -> `findMatchingEventWithClue`. Nothing else derives a case, a gate or a name
// strength of rule M. A source scan with comments stripped, not a full guarantee. The backend tests run with `apps/backend` as the working directory.
const SRC = resolve(process.cwd(), 'src');
// The domain functions are named by the dedup port alone; the two callers reach them through it.
const ALLOWED_DERIVERS = ['lib/ports/dedup.ts'];
const ALLOWED_CALLERS = [
  'lib/events/drain-match-backlog.ts',
  'lib/events/match-event-to-existing.ts',
  // Not a caller: the table of answer shapes of the remote wrapper names every port method.
  'lib/ports/remote-answer-shape.ts',
];
// Any mention of the port's rule M methods, so destructuring or bracket access is caught too.
const RULE_M_PORT_USE = /\b(decideMonthPlaceholders|pickMonthCandidate)\b/;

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
    .filter((entry) => entry.found !== null && !ALLOWED_DERIVERS.includes(entry.file))
    .map((entry) => `${entry.file}: ${entry.found}`);
  assert.deepStrictEqual(offenders, []);
  for (const deriver of ALLOWED_DERIVERS) assert.notStrictEqual(findRuleMDerivation(readFileSync(join(SRC, deriver), 'utf8')), null, `${deriver} is still a deriver`);
});

test('only the named callers ask the dedup port for rule M', () => {
  const callers = productionFiles(SRC)
    .filter((file) => RULE_M_PORT_USE.test(stripComments(readFileSync(file, 'utf8'))))
    .map((file) => file.slice(SRC.length + 1).replace(/\\/g, '/'))
    .filter((file) => !ALLOWED_DERIVERS.includes(file))
    .sort();
  assert.deepStrictEqual(callers, ALLOWED_CALLERS);
});

test('negative control: the port scan fails on a call, a destructure and a bracket access', () => {
  assert.ok(RULE_M_PORT_USE.test('await dedupPort.decideMonthPlaceholders(inputs);'));
  assert.ok(RULE_M_PORT_USE.test('const { pickMonthCandidate } = dedupPort;'));
  assert.ok(RULE_M_PORT_USE.test("dedupPort['decideMonthPlaceholders'](inputs);"));
  assert.strictEqual(RULE_M_PORT_USE.test('decideMonthPlaceholderMatch(input); pickMonthPlaceholderCandidate(list);'), false);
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
