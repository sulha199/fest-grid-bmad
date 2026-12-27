import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSteps, retainManualExtractionAndPruneIpBudgets, runJobEngineSweep, type JobEngineSweepSteps } from './run-job-engine-sweep.js';

// Story 10.1a Task 4 + Story 10.3 Task 6 -- the 5-minute sweep runs every step in order, each in its own try/catch.

const ORDER = ['expire', 'expireQueued', 'settleFollowers', 'readmit', 'promote', 'reinvoke', 'lateResults', 'deleteRegistrationPhones', 'blankCaptions', 'healDisplayFlags', 'recomputeHighlights', 'compactCatalogue', 'retention', 'announce'];

function steps(calls: string[], fail: string[] = [], counts: number = 0): JobEngineSweepSteps {
  const counted = (name: string) => async () => {
    calls.push(name);
    if (fail.includes(name)) throw new Error(`${name} blip`);
    return counts;
  };
  return {
    expireJobs: counted('expire'),
    expireQueuedJobs: counted('expireQueued'),
    settleFollowers: counted('settleFollowers'),
    readmitWaitingJobs: counted('readmit'),
    promoteQueuedJobs: counted('promote'),
    reinvokeStranded: counted('reinvoke'),
    collectLateResults: counted('lateResults'),
    deleteExpiredRegistrationPhones: counted('deleteRegistrationPhones'),
    blankExpiredPostCaptions: counted('blankCaptions'),
    healDisplayFlags: counted('healDisplayFlags'),
    recomputeHighlights: counted('recomputeHighlights'),
    compactCatalogue: counted('compactCatalogue'),
    retention: async () => {
      calls.push('retention');
      if (fail.includes('retention')) throw new Error('retention blip');
    },
    announceEnded: counted('announce'),
  };
}

test('runJobEngineSweep runs every step in order: expiries, followers, re-admission, promotion, retention, then the announcer last', async () => {
  const calls: string[] = [];
  await runJobEngineSweep(steps(calls, [], 2));
  assert.deepEqual(calls, ORDER);
});

test('any one step failing does not skip the others and the sweep does not throw', async () => {
  for (const failing of ORDER) {
    const calls: string[] = [];
    await runJobEngineSweep(steps(calls, [failing]));
    assert.deepEqual(calls, ORDER, `${failing} failing`);
  }
});

// Story 0.57 (AC 3): the retention step also prunes IP budget rows; one failing never skips the other.
test('the retention step runs the manual-extraction retention and the IP prune', async () => {
  const calls: string[] = [];
  await retainManualExtractionAndPruneIpBudgets({ retain: async () => { calls.push('retain'); }, pruneIp: async () => { calls.push('pruneIp'); } });
  assert.deepEqual(calls, ['retain', 'pruneIp']);
});

test('a failing retention still prunes, and its failure still reaches the sweep', async () => {
  const calls: string[] = [];
  await assert.rejects(
    retainManualExtractionAndPruneIpBudgets({ retain: async () => { calls.push('retain'); throw new Error('blip'); }, pruneIp: async () => { calls.push('pruneIp'); } }),
    /blip/
  );
  assert.deepEqual(calls, ['retain', 'pruneIp']);
});

test('the default steps include the highlight recompute, and the real sweep runs it after the late results and before retention and the announcer', async () => {
  assert.equal(typeof defaultSteps.recomputeHighlights, 'function');
  // The order is read from what `runJobEngineSweep` actually calls, not from the test's own list.
  const calls: string[] = [];
  await runJobEngineSweep(steps(calls));
  assert.equal(calls.indexOf('deleteRegistrationPhones'), calls.indexOf('lateResults') + 1);
  assert.equal(calls.indexOf('blankCaptions'), calls.indexOf('deleteRegistrationPhones') + 1);
  assert.equal(calls.indexOf('healDisplayFlags'), calls.indexOf('blankCaptions') + 1);
  assert.equal(typeof defaultSteps.blankExpiredPostCaptions, 'function');
  assert.equal(calls.indexOf('recomputeHighlights'), calls.indexOf('healDisplayFlags') + 1);
  assert.equal(typeof defaultSteps.healDisplayFlags, 'function');
  assert.equal(typeof defaultSteps.deleteExpiredRegistrationPhones, 'function');
  assert.ok(calls.indexOf('recomputeHighlights') < calls.indexOf('retention'));
  // Story 16.3 (AC 4): the catalogue fold is a counted step, after the highlight recompute and before retention.
  assert.equal(typeof defaultSteps.compactCatalogue, 'function');
  assert.equal(calls.indexOf('compactCatalogue'), calls.indexOf('recomputeHighlights') + 1);
  assert.ok(calls.indexOf('compactCatalogue') < calls.indexOf('retention'));
  assert.ok(calls.indexOf('retention') < calls.indexOf('announce'));
});

test('the default retention step of the sweep is the combined retention and IP prune function', () => {
  // Pins the wiring (AC 3): replacing it with the manual-extraction retention alone fails here. The prune itself runs against Postgres in `ip-budget.test.ts`.
  assert.equal(defaultSteps.retention, retainManualExtractionAndPruneIpBudgets);
});

test('the caption step logs a count only: no caption, post id or URL reaches the log', async () => {
  const logs: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
  try {
    const calls: string[] = [];
    const base = steps(calls);
    await runJobEngineSweep({ ...base, blankExpiredPostCaptions: async () => 3 });
  } finally {
    console.log = original;
  }
  assert.deepEqual(logs, ['[job-engine-sweep] blanked 3 post caption(s) past their retention']);
});

test('a throwing catalogue fold does not stop retention or the announcer, and a count is logged', async () => {
  const calls: string[] = [];
  const errors = { n: 0 };
  const originalError = console.error;
  console.error = () => { errors.n++; };
  try {
    await runJobEngineSweep(steps(calls, ['compactCatalogue']));
  } finally {
    console.error = originalError;
  }
  assert.equal(errors.n, 1);
  assert.deepEqual(calls.slice(-3), ['compactCatalogue', 'retention', 'announce']);
  const logs: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
  try {
    await runJobEngineSweep({ ...steps([]), compactCatalogue: async () => 4 });
  } finally {
    console.log = original;
  }
  assert.deepEqual(logs, ['[job-engine-sweep] folded 4 catalogue change row(s) into the base row']);
});

