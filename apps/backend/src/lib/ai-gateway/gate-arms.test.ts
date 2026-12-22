import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildBaselineVariant, REPO_ROOT, type ReadAtRef } from './gate-baseline-variant.js';
import { loadCandidateVariant, preflightArms, preflightContext } from './gate-arms.js';
import { makeCandidate } from '../ai-processor/extraction-variant.test-support.js';
import { PRODUCTION_EXTRACTION_VARIANT } from '../ai-processor/production-extraction-variant.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const fromWorkingTree: ReadAtRef = (_ref, repoPath) => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');
const env = { maxExtractedEventsPerPost: 10 };
/** The made-up candidate adds one model-facing field, so its validator copy declares it too (the structure check's name parity). */
function candidate() {
  const validationSchema = JSON.parse(JSON.stringify(PRODUCTION_EXTRACTION_VARIANT.validationSchema)) as { properties: Record<string, unknown> };
  validationSchema.properties.candidateNote = { type: 'string' };
  return { ...makeCandidate(), validationSchema: validationSchema as never };
}

test('two arms with the same prompt are refused as "nothing to compare" unless --allow-identical-arms (an A/A control)', () => {
  // Production against the fixtures: the same released text, so the same hash (the working tree has not changed the prompt).
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  const same = preflightArms(baseline, PRODUCTION_EXTRACTION_VARIANT, env, false);
  assert.equal(same.identical, true);
  assert.equal(same.hashA, same.hashB);
  assert.deepEqual(same.problems.length, 1);
  assert.match(same.problems[0]!, /nothing to compare/);
  const control = preflightArms(baseline, PRODUCTION_EXTRACTION_VARIANT, env, true);
  assert.deepEqual(control.problems, []);
  assert.equal(control.larger, false);
  assert.match(control.sizeLine, /\+0 vs arm A\); size not proven by a live call/);
});

test('a candidate that differs has a different hash, is checked, and its larger schema is flagged and never refused', () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  const result = preflightArms(baseline, candidate(), env, false);
  assert.equal(result.identical, false);
  assert.notEqual(result.hashA, result.hashB);
  assert.deepEqual(result.problems, []);
  assert.equal(result.larger, true);
  assert.match(result.sizeLine, /^variant candidate-test: schema \d+ enum values, \d+ nodes, \d+ chars \(\+\d+ vs arm A\); size not proven by a live call$/);
});

test('a candidate that fails the structure check refuses the run before any call', () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  const broken = { ...candidate(), buildSystemInstruction: (context: { publishDate: string }) => `published on ${context.publishDate}` };
  const result = preflightArms(baseline, broken, env, false);
  assert.equal(result.problems.length, 1);
  assert.match(result.problems[0]!, /candidate-test/);
});

test('the pre-flight context uses the ratchet date and the live cap', () => {
  const context = preflightContext(7);
  assert.equal(context.publishDate, '2026-12-10');
  assert.equal(context.maxEvents, 7);
  assert.ok(context.categoryGlossary.length > 100);
});

test('--candidate-module loads an exported variant and refuses a module without one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-arms-'));
  try {
    const good = join(dir, 'candidate.mjs');
    writeFileSync(good, "export const variant = { id: 'file-candidate', buildSystemInstruction: () => 'x', buildResponseSchema: () => ({}), validationSchema: {} };\n");
    assert.equal((await loadCandidateVariant(good)).id, 'file-candidate');
    const bad = join(dir, 'bad.mjs');
    writeFileSync(bad, 'export const variant = { id: 5 };\n');
    await assert.rejects(() => loadCandidateVariant(bad), /must export "variant"/);
    const none = join(dir, 'none.mjs');
    writeFileSync(none, 'export const other = 1;\n');
    await assert.rejects(() => loadCandidateVariant(none), /must export "variant"/);
    writeFileSync(join(dir, 'null.mjs'), 'export const variant = null;\n');
    await assert.rejects(() => loadCandidateVariant(join(dir, 'null.mjs')), /must export "variant"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
