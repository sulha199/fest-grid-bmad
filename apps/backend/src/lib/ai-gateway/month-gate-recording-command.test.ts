import test from 'node:test';
import * as assert from 'node:assert';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseMonthReportArgs, runMonthReport, MonthReportRefusal } from './month-gate-recording-command.js';

// Story 11.34 (AC 9). A fictional recording and labels written to a temp folder OUTSIDE the checkout.
const answer = (name: string, schedule: Record<string, unknown>) =>
  JSON.stringify({ isEvent: true, events: [{ eventName: name, types: [], categories: [], schedules: [{ isMainSchedule: true, ...schedule }], confidenceScore: 0.9 }] });

function fixtureFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'month-report-'));
  const cell = (postId: string, arm: 'A' | 'B', runIndex: number, text: string) => ({ postId, arm, runIndex, requestIndex: runIndex, pacificDay: '2026-12-25', at: '2026-12-25T00:00:00Z', outcome: 'answered', text });
  const recording = {
    version: 1, freezeId: 'f', model: 'm', armAId: 'a', armBId: 'b', promptHashA: 'h1', promptHashB: 'h2', runsPlanned: 1, rehearsal: false, stageWrites: 'off',
    startedAt: 's', recordedAt: 'r', requests: { total: 4, perDay: {} }, secondCallProblems: [],
    cells: [
      cell('p-one', 'A', 0, answer('Fictional Spring Fair', { eventStartDate: '2027-05-09', datePrecision: 'month' })),
      cell('p-one', 'B', 0, answer('Fictional Spring Fair', { eventStartDate: '2027-05-09' })),
      cell('p-two', 'A', 0, answer('Fictional Day Fair', { eventStartDate: '2027-06-01' })),
      cell('p-two', 'B', 0, answer('Fictional Day Fair', { eventStartDate: '2027-06-01', datePrecision: 'month' })),
    ],
  };
  writeFileSync(join(dir, 'gate-recording.json'), JSON.stringify(recording));
  writeFileSync(join(dir, 'rehearsal-recording.json'), JSON.stringify({ ...recording, rehearsal: true }));
  writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'f', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
  writeFileSync(join(dir, 'month-labels.json'), JSON.stringify({ 'p-one': [{ name: 'Fictional Spring Fair', kind: 'month-only' }], 'p-two': [{ name: 'Fictional Day Fair', kind: 'exact-day' }] }));
  return dir;
}

test('parseMonthReportArgs needs both paths and refuses anything else, a repeated flag included', () => {
  assert.deepStrictEqual(parseMonthReportArgs(['--recording', 'a.json', '--labels', 'b.json']), { recording: 'a.json', labels: 'b.json' });
  assert.throws(() => parseMonthReportArgs([]), MonthReportRefusal);
  assert.throws(() => parseMonthReportArgs(['--recording', 'a.json']), MonthReportRefusal);
  assert.throws(() => parseMonthReportArgs(['--recording', 'a.json', '--labels']), MonthReportRefusal);
  assert.throws(() => parseMonthReportArgs(['--recording', '--labels', 'b.json']), MonthReportRefusal);
  assert.throws(() => parseMonthReportArgs(['--set', 'x']), /unexpected argument: --set/);
  assert.throws(() => parseMonthReportArgs(['--recording', 'a.json', '--recording', 'c.json', '--labels', 'b.json']), /--recording is given twice/);
});

test('runMonthReport prints counts and #n only, scores the gated figure for arm B, and writes nothing', () => {
  const dir = fixtureFolder();
  try {
    const before = readdirSync(dir).sort();
    const text = runMonthReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'month-labels.json') }).join('\n');
    assert.match(text, /- #2 item 1: returned as month in 1 of 1 runs \(100%\) MAJORITY; reported, after the code: 1; no event matched in 0 run\(s\)/);
    assert.match(text, /\nEXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: 1 item\(s\)/);
    assert.match(text, /ARM A, FOR COMPARISON: EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: 0 item\(s\)/);
    assert.match(text, /Month-only items returned as month by the model: 1 of 1 item-runs \(100%\); still month after the code: 1; with no matched model event: 0\./);
    assert.match(text, /Month-only items returned as month by the model: 0 of 1 item-runs \(0%\); still month after the code: 0; with no matched model event: 0\./);
    assert.ok(!text.includes('p-one') && !text.includes('p-two') && !text.includes('Fictional'), 'no post id and no name in the output');
    assert.ok(!text.includes('REHEARSAL'));
    assert.deepStrictEqual(readdirSync(dir).sort(), before);
    assert.match(runMonthReport({ recording: join(dir, 'rehearsal-recording.json'), labels: join(dir, 'month-labels.json') })[0]!, /REHEARSAL recording, not a gate/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runMonthReport refuses a path inside the checkout and a missing file', () => {
  const dir = fixtureFolder();
  try {
    const inside = join(process.cwd(), 'package.json');
    assert.throws(() => runMonthReport({ recording: inside, labels: join(dir, 'month-labels.json') }), /must be outside the git checkout/);
    assert.throws(() => runMonthReport({ recording: join(dir, 'gate-recording.json'), labels: inside }), /must be outside the git checkout/);
    assert.throws(() => runMonthReport({ recording: join(dir, 'nope.json'), labels: join(dir, 'month-labels.json') }), /the gate recording does not exist/);
    assert.throws(() => runMonthReport({ recording: join(dir, 'gate-recording.json'), labels: join(dir, 'nope.json') }), /the month labels file does not exist/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runMonthReport needs the frozen set beside the labels, and the recording must belong to it', () => {
  const dir = fixtureFolder();
  try {
    const args = { recording: join(dir, 'gate-recording.json'), labels: join(dir, 'month-labels.json') };
    writeFileSync(join(dir, 'frozen.json'), JSON.stringify({ version: 1, freezeId: 'other', frozenAt: '2026-12-21T00:00:00Z', postCount: 2, posts: { 'p-one': 'h', 'p-two': 'h' } }));
    assert.throws(() => runMonthReport(args), /another frozen set/);
    rmSync(join(dir, 'frozen.json'));
    assert.throws(() => runMonthReport(args), /no frozen.json beside/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
