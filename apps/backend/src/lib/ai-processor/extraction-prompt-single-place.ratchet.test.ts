import test from 'node:test';
import * as assert from 'node:assert';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, resolve, sep } from 'path';

// Story 11.1 (AD-61, AC 8, and the owner's addition to AC 9). Two guards on the extraction prompt and response schema.
//
// 1. The seam is the ONLY place the prompt or schema can change: the extraction instruction's opening sentence and the
//    definition of the extraction response schema appear in `production-extraction-variant.ts` and nowhere else among the
//    non-test `.ts` files of `apps/backend/src` and `apps/backend/scripts`. A candidate defined inside a test is not scanned.
// 2. Every file that holds the production prompt or schema is covered by the `paths` filter of the extraction accuracy eval
//    workflow, so a prompt change in a later story triggers that eval.
//
// A pragmatic regex scan in the style of `suggested-match-resolve-ratchet.test.ts`, not a full guarantee: a prompt rebuilt from
// fragments, or a schema assembled under other names, is not found. Reaching for that to avoid this test is the drift it exists
// to stop, so review any change that does. It must run with `apps/backend` as the working directory.

const BACKEND_ROOT = process.cwd();
const REPO_ROOT = resolve(BACKEND_ROOT, '..', '..');
const SCAN_ROOTS = [join(BACKEND_ROOT, 'src'), join(BACKEND_ROOT, 'scripts')];
const PRODUCTION_MODULE = join(BACKEND_ROOT, 'src', 'lib', 'ai-processor', 'production-extraction-variant.ts');
const WORKFLOW = join(REPO_ROOT, '.github', 'workflows', 'extraction-accuracy-eval.yml');

const PROMPT_OPENING = /You are an expert event information extraction system/;
const SCHEMA_DEFINITIONS = [/const geminiEventResponseSchema\b/, /function buildGeminiExtractionResponseSchema\b/];
const HOLDS_PROMPT_OR_SCHEMA = [PROMPT_OPENING, ...SCHEMA_DEFINITIONS];

// Story 11.4 (AD-60, AD-61): the three frozen post-extraction prompts (second call arms S and X, tier call) follow the same rule: they live in
// post-extraction-prompts.ts and nowhere else, and that file is covered by the eval workflow paths.
const POST_EXTRACTION_MODULE = join(BACKEND_ROOT, 'src', 'lib', 'ai-processor', 'post-extraction-prompts.ts');
const POST_EXTRACTION_PROMPT_OPENINGS = [/You read ONE social media post/, /function buildPostCallSchema(?:S|X|Tier)\b/];

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      if (entry === 'generated' || entry === 'node_modules') continue;
      out.push(...collectTsFiles(fullPath));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
      out.push(fullPath);
    }
  }
  return out;
}

function filesHolding(files: Array<{ path: string; source: string }>): string[] {
  return files.filter((f) => HOLDS_PROMPT_OR_SCHEMA.some((re) => re.test(f.source))).map((f) => f.path);
}

const scanned = SCAN_ROOTS.flatMap(collectTsFiles).map((path) => ({ path, source: readFileSync(path, 'utf8') }));

/** The `paths:` list of the workflow's `pull_request` trigger (comment lines and blank lines skipped). */
function workflowPaths(yaml: string): string[] {
  const lines = yaml.split('\n');
  const start = lines.findIndex((l) => /^ {2}pull_request:/.test(l));
  assert.ok(start >= 0, 'pull_request trigger not found in the workflow');
  const out: string[] = [];
  let inPaths = false;
  for (const line of lines.slice(start + 1)) {
    if (/^ {2}\S/.test(line)) break; // next trigger
    if (/^ {4}paths:/.test(line)) {
      inPaths = true;
      continue;
    }
    if (!inPaths) continue;
    const m = /^ {6}- '(.+)'\s*$/.exec(line);
    if (m) out.push(m[1]);
    else if (/^ {6}#/.test(line) || line.trim() === '') continue;
    else break;
  }
  return out;
}

/** GitHub path-filter globs: `*` is any characters except `/`, `**` any characters including `/`. */
function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i += 1;
    } else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function isCoveredByPaths(repoRelativePath: string, paths: string[]): boolean {
  return paths.some((glob) => globToRegExp(glob).test(repoRelativePath));
}

const repoRelative = (path: string): string => relative(REPO_ROOT, path).split(sep).join('/');

test('extraction prompt and schema live only in the production variant module (Story 11.1, AC 8)', async (t) => {
  await t.test('positive confirmation: the scan finds the production module (it is not vacuous)', () => {
    assert.ok(scanned.some((f) => f.path === PRODUCTION_MODULE), 'production-extraction-variant.ts was not scanned');
    assert.ok(scanned.length > 100, `only ${scanned.length} files scanned`);
    assert.deepStrictEqual(filesHolding(scanned.filter((f) => f.path === PRODUCTION_MODULE)), [PRODUCTION_MODULE]);
  });

  await t.test('no other non-test file holds the prompt opening or defines the extraction response schema', () => {
    const offenders = filesHolding(scanned).filter((p) => p !== PRODUCTION_MODULE);
    assert.deepStrictEqual(offenders.map(repoRelative), [], 'the extraction prompt and schema change only in production-extraction-variant.ts, through a variant and the replay gate (AD-61, Story 11.2)');
  });

  await t.test('negative control: a synthetic offender is found', () => {
    const synthetic = [{ path: '/x/other.ts', source: 'const s = `You are an expert event information extraction system. Your task`;' }];
    assert.deepStrictEqual(filesHolding(synthetic), ['/x/other.ts']);
    assert.deepStrictEqual(filesHolding([{ path: '/x/b.ts', source: 'export function buildGeminiExtractionResponseSchema() {}' }]), ['/x/b.ts']);
    assert.deepStrictEqual(filesHolding([{ path: '/x/c.ts', source: 'const geminiEventResponseSchema = {};' }]), ['/x/c.ts']);
  });

  await t.test('the builder reads the schema from the variant: its own `responseSchema: parts.responseSchema` line is not a definition', () => {
    assert.deepStrictEqual(filesHolding([{ path: '/x/builder.ts', source: 'responseSchema: parts.responseSchema,' }]), []);
    assert.ok(!HOLDS_PROMPT_OR_SCHEMA.some((re) => re.test('export { buildGeminiExtractionResponseSchema } from "./production-extraction-variant.js";')));
  });
});

/**
 * Story 11.39 (owner, 2026-12-27, "pin a frozen copy"): the one named exception. The POC script of Story 11.38 builds its three wordings by exact
 * substitution over the second call as it was BEFORE Story 11.39, so it holds a verbatim snapshot of that text (a constant pinned by a fingerprint
 * test in `poc-public-service-call.test.ts`). It is read-only, never imported by production code and never sent as the production prompt.
 */
const FROZEN_COPY_EXCEPTIONS = ['apps/backend/scripts/poc-public-service-call.ts'];

test('the frozen post-extraction prompts live only in post-extraction-prompts.ts and are covered by the eval workflow paths (Story 11.4)', async (t) => {
  const holding = (files: Array<{ path: string; source: string }>) =>
    files.filter((f) => POST_EXTRACTION_PROMPT_OPENINGS.some((re) => re.test(f.source))).map((f) => f.path);

  await t.test('only post-extraction-prompts.ts holds them (and the scan finds it)', () => {
    assert.deepStrictEqual(holding(scanned).map(repoRelative).filter((p) => !FROZEN_COPY_EXCEPTIONS.includes(p)), [repoRelative(POST_EXTRACTION_MODULE)]);
    assert.deepStrictEqual(holding(scanned).map(repoRelative).filter((p) => FROZEN_COPY_EXCEPTIONS.includes(p)), FROZEN_COPY_EXCEPTIONS, 'the exception is still needed: remove it when the snapshot goes');
  });

  await t.test('negative control: a synthetic offender is found', () => {
    assert.deepStrictEqual(holding([{ path: '/x/a.ts', source: 'const s = `You read ONE social media post that announces ONE event`;' }]), ['/x/a.ts']);
    assert.deepStrictEqual(holding([{ path: '/x/b.ts', source: 'export function buildPostCallSchemaTier() {}' }]), ['/x/b.ts']);
  });

  await t.test('the workflow paths cover it', () => {
    assert.ok(isCoveredByPaths(repoRelative(POST_EXTRACTION_MODULE), workflowPaths(readFileSync(WORKFLOW, 'utf8'))));
  });
});

test('every file holding the production prompt or schema is covered by the extraction eval workflow paths (Story 11.1, AC 9)', async (t) => {
  const paths = workflowPaths(readFileSync(WORKFLOW, 'utf8'));

  await t.test('the paths list was read (not vacuous) and the production module is covered', () => {
    assert.ok(paths.length > 5, `read only ${paths.length} paths`);
    assert.ok(isCoveredByPaths(repoRelative(PRODUCTION_MODULE), paths), 'production-extraction-variant.ts is not covered by .github/workflows/extraction-accuracy-eval.yml paths: a prompt change would not trigger the eval');
  });

  await t.test('every file holding the prompt or schema is covered', () => {
    const uncovered = filesHolding(scanned)
      .map(repoRelative)
      .filter((p) => !isCoveredByPaths(p, paths));
    assert.deepStrictEqual(uncovered, []);
  });

  await t.test('negative control: a paths list without the variant glob does not cover the production module', () => {
    const without = paths.filter((p) => !p.includes('extraction-variant'));
    assert.ok(without.length > 0);
    assert.strictEqual(isCoveredByPaths(repoRelative(PRODUCTION_MODULE), without), false);
    assert.strictEqual(isCoveredByPaths('apps/backend/src/lib/ai-processor/production-extraction-variant.ts', ['apps/backend/src/lib/ai-processor/*extraction-variant*.ts']), true);
    assert.strictEqual(isCoveredByPaths('apps/backend/src/lib/ai-processor/sub/production-extraction-variant.ts', ['apps/backend/src/lib/ai-processor/*extraction-variant*.ts']), false);
  });
});
