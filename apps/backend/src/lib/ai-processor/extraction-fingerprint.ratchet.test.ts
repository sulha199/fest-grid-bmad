import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  compareToRecorded,
  expectedRequestCaps,
  fingerprintOf,
  observeExtractionCalls,
  readModelDefault,
  readModelLiterals,
  type ObservedExtractionCalls,
} from './extraction-fingerprint-check.js';
import { EXTRACTION_FINGERPRINTS } from './extraction-fingerprints.js';

/*
 * Story 11.4 (AD-61, FR141, owner condition a): fails when the system text, the response schema, the model ID or `maxOutputTokens` of any of
 * the four frozen extraction calls differs from the fingerprint recorded by the gate. A failure means: run the replay gate and record the
 * new fingerprint in extraction-fingerprints.ts in the same change; never edit a prompt or a schema to make a hash fit.
 */

// From this file (apps/backend/src/lib/ai-processor), not from the working directory: the test reads the same tree from any cwd.
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..');

test('the four frozen calls match the recorded fingerprints, model and output caps', async () => {
  const observed = await observeExtractionCalls();
  assert.deepStrictEqual(compareToRecorded(observed), []);
  // The recorded values are the ones of the findings: the three-part print is `system+schema`.
  assert.strictEqual(fingerprintOf(observed.mainSystem, observed.mainSchema), '85f1129049f7bb5d+7df66da1030dea3f');
  assert.strictEqual(fingerprintOf(observed.secondSSystem, observed.secondSSchema), '3bd6da4070ff18cb+159dd9255bc2d937');
  assert.strictEqual(fingerprintOf(observed.secondXSystem, observed.secondXSchema), 'fcab594fe65d8479+198d082ed20a5fa7');
  assert.strictEqual(fingerprintOf(observed.tierSystem, observed.tierSchema), 'b1c3e3ce67c8617f+bfacd2f54dd6ec37');
  assert.strictEqual(observed.mainMaxOutputTokens, 8192);
});

test('the post-extraction requests carry the recorded caps: S, X and tier, below and at the 8192 ceiling', async () => {
  const observed = await observeExtractionCalls();
  // Written out, not computed: S = min(8192, 2048 + 200 n) + 1500, X = min(8192, 2048 + 200 n) + 600, tier = 1500.
  assert.deepStrictEqual(observed.requestCaps, { 'S@3': 2648 + 1500, 'S@50': 8192 + 1500, 'X@3': 2648 + 600, 'X@50': 8192 + 600, tier: 1500 });
  assert.deepStrictEqual(observed.requestCaps, expectedRequestCaps());
  assert.deepStrictEqual(compareToRecorded(observed), []);
});

/** Flips one character of a string (the first character after the midpoint). */
function oneCharacter(text: string): string {
  const at = Math.floor(text.length / 2);
  return text.slice(0, at) + (text[at] === 'x' ? 'y' : 'x') + text.slice(at + 1);
}

const MUTATIONS: Array<[string, keyof ObservedExtractionCalls, string]> = [
  ['main system text', 'mainSystem', 'main call: system text differs'],
  ['main schema', 'mainSchema', 'main call: response schema differs'],
  ['second call S system text', 'secondSSystem', 'second call arm S: system text differs'],
  ['second call S schema', 'secondSSchema', 'second call arm S: response schema differs'],
  ['second call X system text', 'secondXSystem', 'second call arm X: system text differs'],
  ['second call X schema', 'secondXSchema', 'second call arm X: response schema differs'],
  ['tier call system text', 'tierSystem', 'tier call: system text differs'],
  ['tier call schema', 'tierSchema', 'tier call: response schema differs'],
];

for (const [label, key, expected] of MUTATIONS) {
  test(`negative control: a one-character change to the ${label} fails the ratchet`, async () => {
    const observed = await observeExtractionCalls();
    const mutated = { ...observed, [key]: oneCharacter(observed[key] as string) };
    assert.ok(compareToRecorded(mutated).some((line) => line.startsWith(expected)), `expected a line starting "${expected}"`);
  });
}

test('negative control: a changed main maxOutputTokens, each post-call output cap and the model default fail the ratchet', async () => {
  const observed = await observeExtractionCalls();
  assert.ok(compareToRecorded({ ...observed, mainMaxOutputTokens: 4096 }).some((l) => l.startsWith('main call: maxOutputTokens')));
  for (const name of Object.keys(observed.outputCaps)) {
    const caps = { ...observed.outputCaps, [name]: observed.outputCaps[name] + 1 };
    assert.ok(compareToRecorded({ ...observed, outputCaps: caps }).some((l) => l.includes(`output cap "${name}"`)), name);
  }
  // The caps the requests carry (arm X's included): any change to one of them, in either direction, fails.
  for (const name of Object.keys(observed.requestCaps)) {
    for (const delta of [1, -1]) {
      const requestCaps = { ...observed.requestCaps, [name]: observed.requestCaps[name] + delta };
      assert.ok(compareToRecorded({ ...observed, requestCaps }).some((l) => l.includes(`request cap "${name}"`)), `${name} ${delta}`);
    }
  }
  // A call that built no request at all (a missing key) fails too.
  const { 'X@3': _missing, ...withoutX } = observed.requestCaps;
  assert.ok(compareToRecorded({ ...observed, requestCaps: withoutX }).some((l) => l.includes('request cap "X@3"')));
  assert.ok(compareToRecorded({ ...observed, modelDefault: 'gemini-9' }).some((l) => l.startsWith('model default')));
  assert.ok(compareToRecorded({ ...observed, modelDefault: null }).some((l) => l.startsWith('model default')));
  assert.ok(compareToRecorded({ ...observed, modelLiterals: ['gemini-9'] }).some((l) => l.includes('GEMINI_MODEL is set to gemini-9')));
});

test('the model readers: env default, stack passthrough and workflow literals', () => {
  assert.strictEqual(readModelDefault("geminiModel: process.env.GEMINI_MODEL || 'abc-1',"), 'abc-1');
  assert.strictEqual(readModelDefault('nothing here'), null);
  assert.deepStrictEqual(readModelLiterals('GEMINI_MODEL: process.env.GEMINI_MODEL,'), []);
  assert.deepStrictEqual(readModelLiterals('GEMINI_MODEL: ${{ vars.GEMINI_MODEL }}'), []);
  assert.deepStrictEqual(readModelLiterals("GEMINI_MODEL: 'abc-2'\nGEMINI_MODEL=abc-3"), ['abc-2', 'abc-3']);
});

test('no workflow and no source file assigns a literal GEMINI_MODEL, and the four calls set no per-call model', () => {
  const workflows = resolve(REPO_ROOT, '.github/workflows');
  for (const file of readdirSync(workflows).filter((name) => name.endsWith('.yml'))) {
    assert.deepStrictEqual(readModelLiterals(readFileSync(resolve(workflows, file), 'utf8')), [], `${file} sets GEMINI_MODEL`);
  }
  // A per-call `model` would bypass the recorded default (`gemini-client.ts`: request.model ?? env.geminiModel).
  for (const file of ['post-extraction-prompts.ts', 'production-extraction-variant.ts']) {
    const source = readFileSync(resolve(__dirname, file), 'utf8');
    assert.ok(!/^\s*model\s*:/m.test(source), `${file} sets a per-call model`);
  }
});

test('the recorded fingerprints are 16 lower-case hex characters', () => {
  for (const call of Object.values(EXTRACTION_FINGERPRINTS)) {
    assert.match(call.system, /^[0-9a-f]{16}$/);
    assert.match(call.schema, /^[0-9a-f]{16}$/);
  }
});
