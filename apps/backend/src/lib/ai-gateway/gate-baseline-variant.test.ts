import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FINGERPRINTS_FILE,
  LOCK_FIXTURE_DIR,
  REPO_ROOT,
  buildBaselineVariant,
  parseFixtureTemplate,
  proveBaselineIsLastGate,
  readFileAtGitRef,
  readRecordedMainFingerprint,
  renderBaselineInstruction,
  type ReadAtRef,
} from './gate-baseline-variant.js';
import { checkExtractionVariant } from '../ai-processor/extraction-variant-checks.js';

// Offline: the working tree's own fixtures stand in for `git show <ref>:<path>`. No git runs in these tests except the two explicit ones.
// A Windows checkout may hold CRLF; git itself holds LF, which is what `git show` returns.
const fromWorkingTree: ReadAtRef = (_ref, repoPath) => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');
const fixture = (name: string): string => fromWorkingTree('x', `${LOCK_FIXTURE_DIR}/${name}`);
const withOverride = (name: string, change: (text: string) => string): ReadAtRef => (ref, repoPath) => {
  const text = fromWorkingTree(ref, repoPath);
  return repoPath.endsWith(`/${name}`) ? change(text) : text;
};

test('rendering with each fixture\'s own context reproduces the fixture byte for byte', () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  assert.equal(baseline.template.date, '2026-08-10');
  assert.equal(baseline.template.maxEvents, 10);
  assert.equal(renderBaselineInstruction(baseline.template, '2026-08-10', 10), fixture('instruction-default.txt'));
  assert.equal(renderBaselineInstruction(baseline.template, '2027-01-05', 3), fixture('instruction-L2.txt'));
  assert.equal(baseline.variant.buildSystemInstruction({ publishDate: '2027-01-05', maxEvents: 3, categoryGlossary: 'IGNORED' }), fixture('instruction-L2.txt'));
});

test('arm A carries the released response schema and cap, as a fresh copy per call, and the working-tree validator', () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  assert.equal(baseline.variant.id, 'baseline@ref');
  assert.equal(baseline.variant.maxOutputTokens, 8192);
  const first = baseline.variant.buildResponseSchema() as { type: string };
  const second = baseline.variant.buildResponseSchema();
  assert.notEqual(first, second);
  assert.deepEqual(first, JSON.parse(fixture('response-schema.json')));
  first.type = 'CHANGED';
  assert.notEqual((baseline.variant.buildResponseSchema() as { type: string }).type, 'CHANGED');
  assert.equal(baseline.schemaText, JSON.stringify(JSON.parse(fixture('response-schema.json'))));
});

test('the check view splices the context glossary where the released one sits, so the glossary-before-date order is checkable', () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  assert.deepEqual(checkExtractionVariant(baseline.checkView, { maxExtractedEventsPerPost: 10 }), []);
  const text = baseline.checkView.buildSystemInstruction({ publishDate: '2099-12-31', maxEvents: 4, categoryGlossary: '<<G>>' });
  assert.ok(text.includes('single event entry:\n<<G>>\n4. schedules: '));
  assert.ok(text.includes('published on 2099-12-31.'));
  assert.ok(text.includes('more than 4 events total'));
});

test('a fixture with a date or cap occurrence the renderer does not know about makes the builder throw', () => {
  const template = fixture('instruction-default.txt');
  const date = '2026-08-10';
  assert.throws(() => parseFixtureTemplate(template.replace('published on', `published on ${date}. Also published on`), 'f.txt'), /expected exactly one "published on/);
  assert.throws(() => parseFixtureTemplate(template.replace(/published on \d{4}-\d{2}-\d{2}\./, 'published on a day.'), 'f.txt'), /found 0/);
  assert.throws(() => parseFixtureTemplate(`${template}\nSee also ${date}.`, 'f.txt'), /the date 2026-08-10 occurs outside/);
  assert.throws(() => parseFixtureTemplate(`${template}\nNever return more than 10 events total.`, 'f.txt'), /expected exactly one "more than/);
  assert.throws(() => parseFixtureTemplate(`${template}\nNo more than 10 events per slide.`, 'f.txt'), /event-cap phrase the renderer does not know about/);
  assert.throws(() => buildBaselineVariant(withOverride('instruction-default.txt', (t) => `${t}\nSee also 2026-08-10.`), 'ref'), /occurs outside/);
});

test('the builder refuses a drifted pair of fixtures, an unlocatable glossary and a request with no cap', () => {
  assert.throws(() => buildBaselineVariant(withOverride('instruction-L2.txt', (t) => `${t} extra`), 'ref'), /differ beyond the publish date and the event cap/);
  const reader: ReadAtRef = (ref, path) => (path.endsWith('.txt') ? fromWorkingTree(ref, path).replace('single event entry:\n', 'single event entry: ') :fromWorkingTree(ref, path));
  assert.throws(() => buildBaselineVariant(reader, 'ref'), /glossary block cannot be located/);
  assert.throws(() => buildBaselineVariant(withOverride('request-L1.json', (t) => t.replace('8192', '"x"')), 'ref'), /maxOutputTokens must be a number/);
});

test('the fingerprint proof: the fixtures at the working tree hash to the recorded main fingerprint', async () => {
  const baseline = buildBaselineVariant(fromWorkingTree, 'ref');
  const source = fromWorkingTree('ref', FINGERPRINTS_FILE);
  const proof = await proveBaselineIsLastGate(baseline, source);
  assert.equal(proof.ok, true, `${proof.actual} vs ${proof.recorded}`);
  // A one-character change of the recorded value is a difference, with both values reported.
  const wrong = await proveBaselineIsLastGate(baseline, source.replace(/(main:\s*\{\s*system:\s*')[0-9a-f]/, (_m, head: string) => `${head}0`));
  assert.equal(wrong.ok, wrong.actual === wrong.recorded);
  const changed = buildBaselineVariant((ref, path) => (path.endsWith('.txt') ? fromWorkingTree(ref, path).replace('Strictly adhere', 'Strictly Adhere') : fromWorkingTree(ref, path)), 'ref');
  const mismatch = await proveBaselineIsLastGate(changed, source);
  assert.equal(mismatch.ok, false);
  assert.notEqual(mismatch.actual, mismatch.recorded);
});

test('the recorded main fingerprint is read from the source text, and a source without it is an error', () => {
  assert.deepEqual(readRecordedMainFingerprint("main: { system: '85f1129049f7bb5d', schema: '7df66da1030dea3f' },"), { system: '85f1129049f7bb5d', schema: '7df66da1030dea3f' });
  assert.throws(() => readRecordedMainFingerprint('nothing here'), /cannot be read/);
});

test('readFileAtGitRef reads a file at a ref, and an unreadable ref names the ref and the file and nothing else', () => {
  const text = readFileAtGitRef('HEAD', `${LOCK_FIXTURE_DIR}/request-L1.json`);
  assert.match(text, /maxOutputTokens/);
  assert.throws(() => readFileAtGitRef('no-such-ref-for-the-gate', 'some/file.txt'), (err: Error) => err.message === 'cannot read some/file.txt at git ref no-such-ref-for-the-gate');
  assert.throws(() => readFileAtGitRef('--upload-pack=x', 'f'), /not a usable git ref/);
  assert.throws(() => readFileAtGitRef('a b', 'f'), /not a usable git ref/);
});
