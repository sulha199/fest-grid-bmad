import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The production pipeline reaches the model prompts and the decision functions (dedup and event grouping) only through lib/ports. A source scan with comments
// stripped, not a full guarantee. The backend tests run with `apps/backend` as the working directory.
const SRC = resolve(process.cwd(), 'src');

/** The extraction port, plus offline tooling (never part of a deployed pipeline request) that measures the prompts themselves. */
const PROMPT_IMPORTERS = [
  'lib/ports/extraction.ts',
  'lib/ai-processor/extraction-fingerprint-check.ts',
  'lib/ai-processor/extraction-variant-checks.ts',
  'lib/ai-processor/extraction-variant.test-support.ts',
  'lib/ai-gateway/extraction-eval-run.ts',
  'lib/ai-gateway/extraction-replay-gate-commands.ts',
  'lib/ai-gateway/gate-second-call-baseline.ts',
];
const DECISION_CALLERS = ['lib/ports/dedup.ts', 'lib/ports/event-groups.ts'];

// `from`, a side-effect `import`, a dynamic `import()` or a `require()`, with any kind of quote.
const PROMPT_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`][^'"`]*\/(production-extraction-variant|post-extraction-prompts)(?:\.js)?['"`]/;

// Every value the decision modules of packages/domain export: read from the sources, so a new export is covered without editing this file.
// One list for both ratchets: it is kept in packages/domain's decision-modules.ratchet.test.ts.
const DECISION_MODULES = [
  ...(/^const DECISION_MODULES = \[(.+)\];$/m.exec(readFileSync(resolve(process.cwd(), '../../packages/domain/src/events/decision-modules.ratchet.test.ts'), 'utf8'))?.[1] ?? '').matchAll(/'([^']+)'/g),
].map((match) => match[1]);
const DECISION_SOURCES = DECISION_MODULES.map((name) => readFileSync(resolve(process.cwd(), `../../packages/domain/src/events/${name}.ts`), 'utf8'));
const DECISION_NAMES = DECISION_SOURCES.flatMap((source) => [...source.matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map((match) => match[1]));
/** Value exports the name scan above would not collect. */
const UNSCANNED_EXPORT = /^export\s+(\{|\*|let\b|var\b|enum\b|default\b|(async\s+)?function\s*\*)/m;
const DECISION = new RegExp(`\\b(${DECISION_NAMES.join('|')})\\b`);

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

function offenders(pattern: RegExp, allowed: string[]): string[] {
  return productionFiles(SRC)
    .map((file) => ({ file: file.slice(SRC.length + 1).replace(/\\/g, '/'), found: pattern.exec(stripComments(readFileSync(file, 'utf8')))?.[1] }))
    .filter((entry) => entry.found !== undefined && !allowed.includes(entry.file))
    .map((entry) => `${entry.file}: ${entry.found}`);
}

test('only the extraction port and offline tooling import the prompt modules', () => {
  assert.deepStrictEqual(offenders(PROMPT_IMPORT, PROMPT_IMPORTERS), []);
  for (const file of PROMPT_IMPORTERS) assert.ok(PROMPT_IMPORT.test(stripComments(readFileSync(join(SRC, file), 'utf8'))), `${file} is still an importer`);
});

test('only the dedup and event group ports name the decision functions', () => {
  assert.ok(DECISION_SOURCES.every((source) => !UNSCANNED_EXPORT.test(source)), 'a decision module uses an export form the name scan misses');
  assert.ok(['decideMatchTierWithCoreName', 'decideTierMerge', 'planGroupAssignment', 'buildSeriesKey'].every((name) => DECISION_NAMES.includes(name)));
  assert.deepStrictEqual(offenders(DECISION, DECISION_CALLERS), []);
  for (const file of DECISION_CALLERS) assert.ok(DECISION.test(stripComments(readFileSync(join(SRC, file), 'utf8'))), `${file} is still a caller`);
});

test('negative control: the scans fail on an import, a dynamic import, a re-export and a call, and pass on comments and port calls', () => {
  assert.ok(PROMPT_IMPORT.test("import { PRODUCTION_EXTRACTION_VARIANT } from './production-extraction-variant.js';"));
  assert.ok(PROMPT_IMPORT.test("const m = await import('../ai-processor/post-extraction-prompts.js');"));
  assert.ok(PROMPT_IMPORT.test("export { geminiExtractionResponseSchema } from './production-extraction-variant.js';"));
  assert.ok(PROMPT_IMPORT.test("import './post-extraction-prompts.js';"));
  assert.ok(PROMPT_IMPORT.test("const m = require('./post-extraction-prompts');"));
  assert.ok(PROMPT_IMPORT.test('await import(`../ai-processor/production-extraction-variant.js`);'));
  assert.strictEqual(PROMPT_IMPORT.test(stripComments("// from './post-extraction-prompts.js'\nimport { extractionPort } from '../ports/extraction.js';")), false);
  assert.ok(DECISION.test('const d = decideMatchTierWithCoreName(input);'));
  assert.ok(DECISION.test("import { applyTierMerge } from '@festgrid/domain';"));
  assert.strictEqual(DECISION.test(stripComments('/* decideTierMerge */ await dedupPort.decidePairs(inputs); await eventGroupsPort.seriesKeys(names);')), false);
});
