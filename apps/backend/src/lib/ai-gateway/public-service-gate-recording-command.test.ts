import test from 'node:test';
import * as assert from 'node:assert';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePublicServiceArgs, runPublicServiceReport, PublicServiceRefusal } from './public-service-gate-recording-command.js';

// Story 11.39 (AC 10). A fictional recording and labels written to a temp folder OUTSIDE the checkout. No real data.
const second = (flagged: boolean) => ({ arm: 'S', requests: 1, locations: 'none', naming: 'ok', tiers: 'none', incomplete: false, events: [{ eventName: 'x', types: flagged ? ['PUBLIC_SERVICE'] : ['OTHER'] }] });

function fixtureFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'public-service-report-'));
  const cell = (postId: string, arm: 'A' | 'B', runIndex: number, flagged: boolean) => ({
    postId, arm, runIndex, requestIndex: runIndex, pacificDay: '2026-12-27', at: '2026-12-27T00:00:00Z', outcome: 'answered', text: '{}', secondCall: second(flagged),
  });
  const recording = {
    version: 1, freezeId: 'f', model: 'm', armAId: 'a', armBId: 'b', promptHashA: 'h1', promptHashB: 'h2', runsPlanned: 1, rehearsal: false, stageWrites: 'off',
    startedAt: 's', recordedAt: 'r', requests: { total: 4, perDay: {} }, secondCallProblems: [],
    secondCallCandidate: { sharedMain: true, A: { secondS: 'a+a', secondX: 'b+b' }, B: { secondS: 'c+c', secondX: 'd+d' } },
    cells: [
      cell('p-one', 'A', 0, false), cell('p-one', 'B', 0, true), // a positive the candidate finds
      cell('p-two', 'A', 0, false), cell('p-two', 'B', 0, false), // a control left alone
      { postId: 'p-two', arm: 'B', runIndex: 1, outcome: 'answered', text: '{}' }, // no second call: counted apart
    ],
  };
  writeFileSync(join(dir, 'gate-recording.json'), JSON.stringify(recording));
  writeFileSync(join(dir, 'rehearsal-recording.json'), JSON.stringify({ ...recording, rehearsal: true }));
  writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'f', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
  writeFileSync(join(dir, 'public-service-labels.json'), JSON.stringify({ 'p-one': { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' }, 'p-two': { label: 'NOT', group: 'control', set: 'fresh' } }));
  return dir;
}

test('parsePublicServiceArgs needs both paths and refuses anything else, including a repeated flag', () => {
  assert.deepStrictEqual(parsePublicServiceArgs(['--recording', 'a.json', '--labels', 'b.json']), { recording: 'a.json', labels: 'b.json' });
  assert.throws(() => parsePublicServiceArgs([]), PublicServiceRefusal);
  assert.throws(() => parsePublicServiceArgs(['--recording', 'a.json']), PublicServiceRefusal);
  assert.throws(() => parsePublicServiceArgs(['--recording', 'a.json', '--labels']), PublicServiceRefusal);
  assert.throws(() => parsePublicServiceArgs(['--recording', '--labels', 'b.json']), PublicServiceRefusal);
  assert.throws(() => parsePublicServiceArgs(['--set', 'x']), /unexpected argument: --set/);
  assert.throws(() => parsePublicServiceArgs(['--recording', 'a.json', '--recording', 'c.json', '--labels', 'b.json']), /--recording is given twice/);
  assert.throws(() => parsePublicServiceArgs(['--labels', 'a.json', '--labels', 'c.json', '--recording', 'b.json']), /--labels is given twice/);
});

test('runPublicServiceReport prints counts and #n only, and writes nothing', () => {
  const dir = fixtureFolder();
  try {
    const before = readdirSync(dir).sort();
    const sizes = before.map((name) => readFileSync(join(dir, name), 'utf8').length);
    const text = runPublicServiceReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'public-service-labels.json') }).join('\n');
    assert.match(text, /## Arm B, both sets/);
    assert.match(text, /- positives: 1 post\(s\); detected by majority 1 \(100\.0%; #1\)/);
    assert.match(text, /- controls: 1 post\(s\); flagged by majority 0 \(0\.0%; none\)/);
    assert.match(text, /Arm B: answered runs with no usable second call \(counted nowhere below\): 1\./);
    assert.match(text, /INSUFFICIENT LABELS/);
    assert.ok(!text.includes('ALARM'));
    assert.ok(!text.includes('p-one') && !text.includes('p-two'), 'no post id in the output');
    assert.ok(!text.includes('REHEARSAL'));
    assert.deepStrictEqual(readdirSync(dir).sort(), before);
    assert.deepStrictEqual(before.map((name) => readFileSync(join(dir, name), 'utf8').length), sizes);
    assert.match(runPublicServiceReport({ recording: join(dir, 'rehearsal-recording.json'), labels: join(dir, 'public-service-labels.json') })[0]!, /REHEARSAL recording, not a gate/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runPublicServiceReport raises the arm A alarm when the old second call shows the type', () => {
  const dir = fixtureFolder();
  try {
    const recording = JSON.parse(readFileSync(join(dir, 'gate-recording.json'), 'utf8'));
    recording.cells[0].secondCall = second(true);
    writeFileSync(join(dir, 'gate-recording.json'), JSON.stringify(recording));
    const text = runPublicServiceReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'public-service-labels.json') }).join('\n');
    assert.match(text, /ALARM: arm A carries PUBLIC_SERVICE in 1 run\(s\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runPublicServiceReport refuses a path inside the checkout and a missing file', () => {
  const dir = fixtureFolder();
  try {
    const inside = join(process.cwd(), 'package.json');
    assert.throws(() => runPublicServiceReport({ recording: inside, labels: join(dir, 'public-service-labels.json') }), /must be outside the git checkout/);
    assert.throws(() => runPublicServiceReport({ recording: join(dir, 'gate-recording.json'), labels: inside }), /must be outside the git checkout/);
    assert.throws(() => runPublicServiceReport({ recording: join(dir, 'nope.json'), labels: join(dir, 'public-service-labels.json') }), /the gate recording does not exist/);
    assert.throws(() => runPublicServiceReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'nope.json') }), /the public-service labels file does not exist/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runPublicServiceReport needs the frozen set beside the labels, and the recording must belong to it', () => {
  const dir = fixtureFolder();
  try {
    const args = { recording: join(dir, 'gate-recording.json'), labels: join(dir, 'public-service-labels.json') };
    writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'other', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
    assert.throws(() => runPublicServiceReport(args), /another frozen set/);
    rmSync(join(dir, 'frozen.json'));
    assert.throws(() => runPublicServiceReport(args), /no frozen.json beside/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runPublicServiceReport refuses a recording made without --second-call-candidate (Story 11.39a: the second call of run 1 only)', () => {
  const dir = fixtureFolder();
  try {
    const recording = JSON.parse(readFileSync(join(dir, 'gate-recording.json'), 'utf8'));
    delete recording.secondCallCandidate;
    writeFileSync(join(dir, 'gate-recording.json'), JSON.stringify(recording));
    assert.throws(() => runPublicServiceReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'public-service-labels.json') }), /not made with --second-call-candidate/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the script is a thin wrapper: no database, no key, no gateway client, no file write', () => {
  const script = readFileSync(join(process.cwd(), 'scripts', 'score-public-service-from-gate-recording.ts'), 'utf8');
  const library = readFileSync(join(process.cwd(), 'src', 'lib', 'ai-gateway', 'public-service-gate-recording-command.ts'), 'utf8');
  for (const source of [script, library]) {
    assert.doesNotMatch(source, /writeFile|appendFile|mkdirSync|process\.env|@festgrid\/database|gemini-client|fetch\(/);
  }
});
