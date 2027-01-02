import test from 'node:test';
import * as assert from 'node:assert';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTaxonomyArgs, runTaxonomyReport, TaxonomyRefusal } from './taxonomy-gate-recording-command.js';

// Story 11.27 (AC 18). A fictional recording and labels written to a temp folder OUTSIDE the checkout.
const answer = (types: string[], categories: string[]) => JSON.stringify({ isEvent: true, events: [{ eventName: 'x', types, categories }] });

function fixtureFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'taxonomy-report-'));
  const cell = (postId: string, arm: 'A' | 'B', runIndex: number, text: string) => ({ postId, arm, runIndex, requestIndex: runIndex, pacificDay: '2026-12-22', at: '2026-12-22T00:00:00Z', outcome: 'answered', text });
  const recording = {
    version: 1, freezeId: 'f', model: 'm', armAId: 'a', armBId: 'b', promptHashA: 'h1', promptHashB: 'h2', runsPlanned: 1, rehearsal: false, stageWrites: 'off',
    startedAt: 's', recordedAt: 'r', requests: { total: 4, perDay: {} }, secondCallProblems: [],
    cells: [
      cell('p-one', 'A', 0, answer([], [])),
      cell('p-one', 'B', 0, answer(['ACTIVITY'], [])),
      cell('p-two', 'A', 0, answer([], ['PARENTING'])),
      cell('p-two', 'B', 0, answer([], [])),
    ],
  };
  writeFileSync(join(dir, 'gate-recording.json'), JSON.stringify(recording));
  writeFileSync(join(dir, 'rehearsal-recording.json'), JSON.stringify({ ...recording, rehearsal: true }));
  writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'f', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
  writeFileSync(join(dir, 'taxonomy-labels.json'), JSON.stringify({ 'p-one': { kind: 'fun-run', expectedTypes: ['ACTIVITY'] }, 'p-two': { kind: 'parenting', expectedCategories: ['PARENTING'] } }));
  return dir;
}

test('parseTaxonomyArgs needs both paths and refuses anything else', () => {
  assert.deepStrictEqual(parseTaxonomyArgs(['--recording', 'a.json', '--labels', 'b.json']), { recording: 'a.json', labels: 'b.json' });
  assert.throws(() => parseTaxonomyArgs([]), TaxonomyRefusal);
  assert.throws(() => parseTaxonomyArgs(['--recording', 'a.json']), TaxonomyRefusal);
  assert.throws(() => parseTaxonomyArgs(['--recording', 'a.json', '--labels']), TaxonomyRefusal);
  assert.throws(() => parseTaxonomyArgs(['--recording', '--labels', 'b.json']), TaxonomyRefusal);
  assert.throws(() => parseTaxonomyArgs(['--set', 'x']), /unexpected argument: --set/);
  assert.throws(() => parseTaxonomyArgs(['--recording', 'a.json', '--recording', 'c.json', '--labels', 'b.json']), /--recording is given twice/);
});

test('runTaxonomyReport prints counts and #n only, and writes nothing', () => {
  const dir = fixtureFolder();
  try {
    const before = readdirSync(dir).sort();
    const text = runTaxonomyReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'taxonomy-labels.json') }).join('\n');
    assert.match(text, /### ACTIVITY\nLabelled posts: 1 \(#1\); kinds: fun-run 1\./);
    assert.match(text, /- Arm A: runs 1, carry it 0, misses 1 \(posts #1\)/);
    assert.match(text, /- Arm B: runs 1, carry it 1, misses 0 \(posts none\)/);
    assert.match(text, /### PARENTING\nLabelled posts: 1 \(#2\)/);
    assert.ok(!text.includes('p-one') && !text.includes('p-two'), 'no post id in the output');
    assert.ok(!text.includes('REHEARSAL'));
    assert.deepStrictEqual(readdirSync(dir).sort(), before);
    assert.match(runTaxonomyReport({ recording: join(dir, 'rehearsal-recording.json'), labels: join(dir, 'taxonomy-labels.json') })[0]!, /REHEARSAL recording, not a gate/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runTaxonomyReport refuses a path inside the checkout and a missing file', () => {
  const dir = fixtureFolder();
  try {
    const inside = join(process.cwd(), 'package.json');
    assert.throws(() => runTaxonomyReport({ recording: inside, labels: join(dir, 'taxonomy-labels.json') }), /must be outside the git checkout/);
    assert.throws(() => runTaxonomyReport({ recording: join(dir, 'gate-recording.json'), labels: inside }), /must be outside the git checkout/);
    assert.throws(() => runTaxonomyReport({ recording: join(dir, 'nope.json'), labels: join(dir, 'taxonomy-labels.json') }), /the gate recording does not exist/);
    assert.throws(() => runTaxonomyReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'nope.json') }), /the taxonomy labels file does not exist/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runTaxonomyReport needs the frozen set beside the labels, and the recording must belong to it', () => {
  const dir = fixtureFolder();
  try {
    const args = { recording: join(dir, 'gate-recording.json'), labels: join(dir, 'taxonomy-labels.json') };
    writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'other', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
    assert.throws(() => runTaxonomyReport(args), /another frozen set/);
    rmSync(join(dir, 'frozen.json'));
    assert.throws(() => runTaxonomyReport(args), /no frozen.json beside/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
