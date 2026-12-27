import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GATE_ARMS, GATE_OUTCOMES, parseGateRecording } from './index.js';

const valid = {
  version: 1,
  freezeId: 'f',
  model: 'm',
  armAId: 'a',
  armBId: 'b',
  promptHashA: 'x',
  promptHashB: 'y',
  runsPlanned: 6,
  rehearsal: false,
  stageWrites: 'off',
  startedAt: '2026-12-02T00:00:00Z',
  recordedAt: '2026-12-02T01:00:00Z',
  requests: { total: 1, perDay: { '2026-12-02': 1 } },
  secondCallProblems: [],
  cells: [{ postId: 'p', arm: 'A', runIndex: 0, outcome: 'answered' }],
};

test('the arms and outcomes are the closed lists', () => {
  assert.deepEqual([...GATE_ARMS], ['A', 'B']);
  assert.deepEqual([...GATE_OUTCOMES], ['answered', 'unavailable', 'rejected', 'capped', 'invalid']);
});

test('parseGateRecording accepts a recording and names the source of a bad one without quoting it', () => {
  assert.equal(parseGateRecording(valid, 'r.json').cells.length, 1);
  assert.throws(() => parseGateRecording(null, 'r.json'), /r\.json: a gate recording must be a JSON object/);
  const canary = 'CANARY-RAW-TEXT';
  let message = '';
  try {
    parseGateRecording({ ...valid, version: 2, freezeId: 5, runsPlanned: 'x', rehearsal: 1, stageWrites: canary, requests: 1, secondCallProblems: 1, cells: [{ postId: 'p', arm: canary }] }, 'r.json');
  } catch (err) {
    message = (err as Error).message;
  }
  for (const part of ['freezeId must be a string', 'version must be 1', 'runsPlanned', 'rehearsal', 'stageWrites', 'requests needs', 'secondCallProblems', 'cells[0] needs']) assert.ok(message.includes(part), part);
  assert.ok(!message.includes(canary));
  assert.throws(() => parseGateRecording({ ...valid, cells: 'x' }, 'r.json'), /cells must be an array/);
});

test('parseGateRecording refuses a second call without incomplete or events, and keeps accepting a whole one', () => {
  const cellWith = (secondCall: unknown) => ({ ...valid, cells: [{ postId: 'p', arm: 'A', runIndex: 0, outcome: 'answered', secondCall }] });
  const whole = { arm: null, requests: 0, locations: 'none', naming: 'none', tiers: 'none', incomplete: false, events: [] };
  assert.equal(parseGateRecording(cellWith(whole), 'r.json').cells.length, 1);
  for (const broken of [{}, { ...whole, incomplete: 'no' }, { ...whole, events: 'x' }, { arm: null, requests: 0, events: [] }, null]) {
    assert.throws(() => parseGateRecording(cellWith(broken), 'r.json'), /cells\[0\]\.secondCall needs incomplete \(true or false\) and events \(a list\)/);
  }
  assert.throws(() => parseGateRecording(cellWith({ ...whole, capHits: -1 }), 'r.json'), /capHits and rejections/);
});
