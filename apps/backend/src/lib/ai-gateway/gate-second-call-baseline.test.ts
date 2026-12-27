import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FINGERPRINTS_FILE, REPO_ROOT, type ReadAtRef } from './gate-baseline-variant.js';
import {
  POST_EXTRACTION_PROMPTS_FILE,
  SecondCallBaselineError,
  armARequest,
  assertArmXNamesReadable,
  eventNamesOf,
  loadBaselineSecondCall,
  proveSecondCallBaseline,
  readRecordedSecondCallFingerprints,
  secondCallPrintsOf,
  workingTreeSecondCall,
} from './gate-second-call-baseline.js';
import { REF_EDITS, withRefEdits } from './gate-second-call.test-support.js';
import { EXTRACTION_FINGERPRINTS } from '../ai-processor/extraction-fingerprints.js';

// Story 11.39a. No gateway client, no network: the "ref" is the working tree, or a modified copy of its text (fictional wording).
const read = (repoPath: string): string => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');
const fromWorkingTree: ReadAtRef = (_ref, repoPath) => read(repoPath);


/** A fictional ref: arm S's text changed by one sentence, the ref's own fingerprints file recording that change (so the proof passes). */
function fictionalRef(): { readAtRef: ReadAtRef; fingerprints: string } {
  const changed = withRefEdits(read(POST_EXTRACTION_PROMPTS_FILE), REF_EDITS.systemS);
  const readAtRef: ReadAtRef = (ref, repoPath) => (repoPath === POST_EXTRACTION_PROMPTS_FILE ? changed : fromWorkingTree(ref, repoPath));
  const prints = secondCallPrintsOf(loadBaselineSecondCall(readAtRef, 'ref'));
  const [system, schema] = prints.secondS.split('+') as [string, string];
  const fingerprints = read(FINGERPRINTS_FILE).replace(/secondS:\s*\{[^}]*\}/, `secondS: { system: '${system}', schema: '${schema}' }`);
  return { readAtRef, fingerprints };
}

test('the loader evaluates the real file and returns the working tree\'s own constants and builders', () => {
  const baseline = loadBaselineSecondCall(fromWorkingTree, 'ref');
  const tree = workingTreeSecondCall();
  assert.equal(baseline.systemS, tree.systemS);
  assert.equal(baseline.systemX, tree.systemX);
  assert.equal(baseline.systemTier, tree.systemTier);
  assert.deepEqual(baseline.buildSchemaS(), tree.buildSchemaS());
  assert.deepEqual(baseline.buildSchemaX(['A', 'B']), tree.buildSchemaX(['A', 'B']));
  assert.deepEqual(baseline.buildSchemaTier(['A', 'B']), tree.buildSchemaTier(['A', 'B']));
  assert.deepEqual(baseline.outputCaps, tree.outputCaps);
});

test('the loader refuses a file with an import, a syntax error and a missing or wrongly typed export', () => {
  const source = read(POST_EXTRACTION_PROMPTS_FILE);
  const load = (text: string) => loadBaselineSecondCall(() => text, 'ref');
  // (an import nothing uses is dropped by the transpile; one that is used becomes a `require` and fails)
  assert.throws(() => load(`import { x } from './other.js';\nexport const USES_IT = x;\n${source}`), /could not be evaluated on its own/);
  assert.throws(() => load(`const x = require('node:fs');\n${source}`), /could not be evaluated on its own/);
  assert.throws(() => load('export const = ;'), /does not compile/);
  assert.throws(() => load(source.replace('export const POST_CALL_S_SYSTEM', 'const POST_CALL_S_SYSTEM')), /POST_CALL_S_SYSTEM is missing/);
  assert.throws(() => load(source.replace('export const POST_CALL_X_SYSTEM', 'const POST_CALL_X_SYSTEM')), /POST_CALL_X_SYSTEM is missing/);
  assert.throws(() => load(source.replace('export function buildPostCallSchemaTier', 'function buildPostCallSchemaTier')), /buildPostCallSchemaTier is missing or not a function/);
  assert.throws(() => load(source.replace('export const POST_CALL_OUTPUT_CAP', 'const POST_CALL_OUTPUT_CAP')), /POST_CALL_OUTPUT_CAP is missing/);
  assert.throws(() => load(`${source}\nexports.POST_CALL_OUTPUT_CAP = { cap: 'x' };`), SecondCallBaselineError);
});

test('the loader refuses a builder that returns no schema object and an output cap that is an array, with the named error (review patch)', () => {
  const source = read(POST_EXTRACTION_PROMPTS_FILE);
  const load = (text: string) => loadBaselineSecondCall(() => text, 'ref');
  assert.throws(() => load(`${source}
exports.POST_CALL_OUTPUT_CAP = [1, 2];`), SecondCallBaselineError);
  const broken = load(`${source}
exports.buildPostCallSchemaS = () => undefined;`);
  assert.throws(() => broken.buildSchemaS([]), (error: Error) => error instanceof SecondCallBaselineError && /did not return a schema object/.test(error.message));
});

test('the fingerprint reader reads secondS, secondX and tier, and throws on a text it cannot read', () => {
  const recorded = readRecordedSecondCallFingerprints(read(FINGERPRINTS_FILE));
  assert.deepEqual(recorded.secondS, EXTRACTION_FINGERPRINTS.secondS);
  assert.deepEqual(recorded.secondX, EXTRACTION_FINGERPRINTS.secondX);
  assert.deepEqual(recorded.tier, EXTRACTION_FINGERPRINTS.tier);
  assert.throws(() => readRecordedSecondCallFingerprints('nothing here'), /the recorded secondS fingerprint cannot be read/);
  assert.throws(() => readRecordedSecondCallFingerprints("secondS: { system: 'aa', schema: 'bb' }"), /the recorded secondX fingerprint cannot be read/);
});

test('the proof passes for the working tree against its own record and for a consistent fictional ref', () => {
  const same = proveSecondCallBaseline(loadBaselineSecondCall(fromWorkingTree, 'ref'), read(FINGERPRINTS_FILE));
  assert.equal(same.ok, true);
  assert.deepEqual(same.differs, []);
  const { readAtRef, fingerprints } = fictionalRef();
  const proof = proveSecondCallBaseline(loadBaselineSecondCall(readAtRef, 'ref'), fingerprints);
  assert.equal(proof.ok, true);
  assert.notEqual(proof.actual.secondS, `${EXTRACTION_FINGERPRINTS.secondS.system}+${EXTRACTION_FINGERPRINTS.secondS.schema}`);
});

test('the proof fails for a changed text with unchanged fingerprints (one character), and for a changed schema', () => {
  const { readAtRef } = fictionalRef();
  const text = proveSecondCallBaseline(loadBaselineSecondCall(readAtRef, 'ref'), read(FINGERPRINTS_FILE));
  assert.equal(text.ok, false);
  assert.deepEqual(text.differs, ['secondS']);
  const schemaChanged = withRefEdits(read(POST_EXTRACTION_PROMPTS_FILE), REF_EDITS.schemaS);
  const proof = proveSecondCallBaseline(loadBaselineSecondCall(() => schemaChanged, 'ref'), read(FINGERPRINTS_FILE));
  assert.equal(proof.ok, false);
  assert.deepEqual(proof.differs, ['secondS']);
});

interface Req {
  contents: string;
  systemInstruction?: string;
  responseSchema?: unknown;
  maxOutputTokens: number;
  responseMimeType: string;
}

test('armARequest swaps system and schema for arm S and arm X (arm X over the request\'s own names), and nothing else', () => {
  const { readAtRef } = fictionalRef();
  const baseline = loadBaselineSecondCall(readAtRef, 'ref');
  const tree = workingTreeSecondCall();
  const s: Req = { contents: 'caption s', systemInstruction: tree.systemS, responseSchema: tree.buildSchemaS(), maxOutputTokens: 3000, responseMimeType: 'application/json' };
  const a = armARequest(s, baseline, tree);
  assert.equal(a.systemInstruction, baseline.systemS);
  assert.notEqual(a.systemInstruction, s.systemInstruction);
  assert.equal(a.contents, 'caption s');
  assert.equal(a.maxOutputTokens, 3000);
  assert.equal(a.responseMimeType, 'application/json');
  assert.notEqual(a.responseSchema, s.responseSchema, 'a deep copy');
  assert.deepEqual(a.responseSchema, baseline.buildSchemaS());

  const names = ['Event Beta', 'Event Gamma'];
  const x: Req = { contents: 'caption x', systemInstruction: tree.systemX, responseSchema: tree.buildSchemaX(names), maxOutputTokens: 2500, responseMimeType: 'application/json' };
  const ax = armARequest(x, baseline, tree);
  assert.equal(ax.systemInstruction, baseline.systemX);
  assert.deepEqual(ax.responseSchema, baseline.buildSchemaX(names));
  assert.equal(ax.maxOutputTokens, 2500);
});

test('armARequest leaves the tier request alone (a deep copy of its schema), and refuses an unknown text and an unreadable names list', () => {
  const baseline = loadBaselineSecondCall(fromWorkingTree, 'ref');
  const tree = workingTreeSecondCall();
  const tier: Req = { contents: 'tier', systemInstruction: tree.systemTier, responseSchema: tree.buildSchemaTier(['A']), maxOutputTokens: 1500, responseMimeType: 'application/json' };
  const out = armARequest(tier, baseline, tree);
  assert.equal(out.systemInstruction, tree.systemTier);
  assert.deepEqual(out.responseSchema, tier.responseSchema);
  assert.notEqual(out.responseSchema, tier.responseSchema);
  assert.throws(() => armARequest({ ...tier, systemInstruction: 'another text' }, baseline, tree), /system text the gate does not know/);
  assert.throws(() => armARequest({ ...tier }, { ...baseline }, { ...tree, systemTier: 'x' }), /system text the gate does not know/);
  for (const schema of [undefined, {}, { properties: { events: { items: { properties: { event: { enum: [1] } } } } } }, { properties: { events: { items: { properties: { event: {} } } } } }]) {
    assert.throws(() => armARequest({ ...tier, systemInstruction: tree.systemX, responseSchema: schema }, baseline, tree), /no readable list of event names/);
  }
});

test('the new module does not name the gateway client', () => {
  const source = readFileSync(resolve(__dirname, 'gate-second-call-baseline.ts'), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!code.includes('callGeminiGenerateContent'));
  assert.ok(!/gemini-client/.test(code));
});

test('the fingerprint reader is anchored at the start of a line: a commented-out record or another key ending in the name is not the record (review patch)', () => {
  const real = read(FINGERPRINTS_FILE);
  // A decoy ahead of the real line: with an unanchored pattern it would be read first.
  const decoy = ["// tier: { system: 'deadbeefdeadbeef', schema: 'deadbeefdeadbeef' },", "  subtier: { system: 'cafecafecafecafe', schema: 'cafecafecafecafe' },", ''].join(String.fromCharCode(10));
  const read2 = readRecordedSecondCallFingerprints(`${decoy}${real}`);
  assert.deepEqual(read2.tier, EXTRACTION_FINGERPRINTS.tier);
  // Only decoys: the record cannot be read, never read from a comment.
  assert.throws(() => readRecordedSecondCallFingerprints(`${decoy}secondS: { system: 'aa', schema: 'bb' },
secondX: { system: 'aa', schema: 'bb' },`), /the recorded tier fingerprint cannot be read/);
});

test('assertArmXNamesReadable accepts the real builders and refuses a builder whose schema has no readable names list (review patch)', () => {
  assert.doesNotThrow(() => assertArmXNamesReadable(workingTreeSecondCall(), 'the working tree'));
  assert.equal(eventNamesOf(workingTreeSecondCall().buildSchemaX(['A', 'B'])).join(','), 'A,B');
  const noPath = { ...workingTreeSecondCall(), buildSchemaX: () => ({ properties: { events: { items: { properties: {} } } } }) };
  assert.throws(() => assertArmXNamesReadable(noPath, 'the ref'), (error: Error) => error instanceof SecondCallBaselineError && /^the ref: an arm X request carries no readable list/.test(error.message));
  const other = { ...workingTreeSecondCall(), buildSchemaX: () => ({ properties: { events: { items: { properties: { event: { enum: ['other'] } } } } } }) };
  assert.throws(() => assertArmXNamesReadable(other, 'the ref'), /does not list the event names it was built over/);
});
