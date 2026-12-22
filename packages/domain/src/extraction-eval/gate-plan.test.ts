import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_GATE_RUNS, armOrder, planGate, remainingCells, runCountProblem } from './index.js';

test('planGate is run-major: every post of run 1, then every post of run 2', () => {
  const plan = planGate(3, 2);
  assert.equal(plan.cells.length, 12);
  assert.deepEqual(
    plan.cells.map((c) => [c.run, c.postIndex]),
    [[0, 0], [0, 0], [0, 1], [0, 1], [0, 2], [0, 2], [1, 0], [1, 0], [1, 1], [1, 1], [1, 2], [1, 2]]
  );
});

test('the arm order alternates with (run + post index), so each arm goes first equally often', () => {
  assert.deepEqual(armOrder(0, 0), ['A', 'B']);
  assert.deepEqual(armOrder(0, 1), ['B', 'A']);
  assert.deepEqual(armOrder(1, 0), ['B', 'A']);
  assert.deepEqual(armOrder(1, 1), ['A', 'B']);
  const plan = planGate(5, 6);
  const first = plan.cells.filter((c) => c.position === 0);
  assert.equal(first.length, 30);
  assert.equal(first.filter((c) => c.arm === 'A').length, 15);
  // per post, over consecutive runs the first arm alternates
  const post0 = first.filter((c) => c.postIndex === 0).map((c) => c.arm);
  assert.deepEqual(post0, ['A', 'B', 'A', 'B', 'A', 'B']);
});

test('the request ceiling is two main calls per post per run plus four second-call requests per post', () => {
  const plan = planGate(60, 6);
  assert.equal(plan.mainRequests, 720);
  assert.equal(plan.secondRequestsMax, 240);
  assert.equal(plan.ceiling, 960);
});

test('planGate refuses an empty set and a run count that is not a positive whole number', () => {
  assert.throws(() => planGate(0, 6), /at least one post/);
  assert.throws(() => planGate(1.5, 6), /at least one post/);
  assert.throws(() => planGate(2, 0), /--runs/);
  assert.throws(() => planGate(2, 2.5), /--runs/);
});

test('remainingCells keeps plan order and skips what is done (resume offsets)', () => {
  const plan = planGate(2, 2);
  const done = new Set(['0|0|A', '0|0|B', '0|1|B']);
  const left = remainingCells(plan, (c) => done.has(`${c.run}|${c.postIndex}|${c.arm}`));
  assert.deepEqual(
    left.map((c) => `${c.run}|${c.postIndex}|${c.arm}`),
    ['0|1|A', '1|0|B', '1|0|A', '1|1|A', '1|1|B']
  );
});

test('runCountProblem refuses fewer than six runs unless it is a rehearsal', () => {
  assert.equal(runCountProblem(6, false), null);
  assert.match(runCountProblem(5, false) ?? '', /below the 6/);
  assert.equal(runCountProblem(2, true), null);
  assert.equal(MIN_GATE_RUNS, 6);
});
