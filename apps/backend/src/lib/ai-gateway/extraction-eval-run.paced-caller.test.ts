import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPacedCaller, type CallGemini, type EvalRequest } from './extraction-eval-run.js';

// Story 11.2 (AC 7): the one paced, retried call shared by `recordLive` and the replay gate. A stub stands in for the gateway.
const request = {} as EvalRequest;
function paced(call: CallGemini, over: Partial<Parameters<typeof createPacedCaller>[0]> = {}) {
  const sleeps: number[] = [];
  const lines: string[] = [];
  let clock = 1_000_000;
  const caller = createPacedCaller({
    intervalMs: 5000,
    callGemini: call,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    log: (l) => lines.push(l),
    ...over,
  });
  return { caller, sleeps, lines };
}

test('an answer comes back with its finish reason; calls are spaced by the interval', async () => {
  const { caller, sleeps } = paced(async () => ({ text: 'a', finishReason: 'STOP' }));
  assert.deepEqual(await caller('k', request, 'x'), { kind: 'answered', text: 'a', finishReason: 'STOP' });
  assert.deepEqual(await caller('k', request, 'x'), { kind: 'answered', text: 'a', finishReason: 'STOP' });
  assert.equal(sleeps.length, 1);
  assert.ok(sleeps[0]! > 0 && sleeps[0]! <= 5000);
  const none = paced(async () => ({ text: 'b' }));
  assert.deepEqual(await none.caller('k', request, 'x'), { kind: 'answered', text: 'b' });
});

test('a 503 is retried after a pause and logged with its label; the same text as recordLive prints', async () => {
  let n = 0;
  const { caller, lines } = paced(async () => {
    n += 1;
    if (n < 3) throw new Error('503 UNAVAILABLE high demand');
    return { text: 'ok' };
  });
  assert.equal((await caller('k', request, '#1 run 1 arm A')).kind, 'answered');
  assert.equal(n, 3);
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /^#1 run 1 arm A: unavailable, retry 1 in \d+s$/);
});

test('retries run out: unavailable with the situation and the attempts; a daily quota is not retried', async () => {
  const exhausted = paced(async () => {
    throw new Error('503 UNAVAILABLE');
  });
  const result = await exhausted.caller('k', request, 'x');
  assert.equal(result.kind, 'unavailable');
  assert.deepEqual(result.kind === 'unavailable' && [result.situation, result.dailyQuota, result.attempts], ['unavailable', false, 6]);
  assert.match(exhausted.lines.at(-1)!, /^x: unavailable \(unavailable\) after 6 attempt\(s\)$/);
  let calls = 0;
  const daily = paced(async () => {
    calls += 1;
    throw new Error('429 RESOURCE_EXHAUSTED Quota exceeded for metric requests per day (PerDay)');
  });
  const quota = await daily.caller('k', request, 'x');
  assert.deepEqual(quota.kind === 'unavailable' && [quota.dailyQuota, quota.attempts], [true, 1]);
  assert.equal(calls, 1);
});

test('a hard error (bad key, a 400) is rethrown for the caller to decide', async () => {
  const { caller } = paced(async () => {
    throw new Error('400 INVALID_ARGUMENT');
  });
  await assert.rejects(() => caller('k', request, 'x'), /INVALID_ARGUMENT/);
});

test('the request budget is asked before every attempt, a retry included, and counted when sent', async () => {
  let sent = 0;
  let n = 0;
  const { caller } = paced(
    async () => {
      n += 1;
      throw new Error('503 UNAVAILABLE');
    },
    { canRequest: () => sent < 2, onRequest: () => void (sent += 1) }
  );
  assert.deepEqual(await caller('k', request, 'x'), { kind: 'budget' });
  assert.equal(n, 2);
  assert.equal(sent, 2);
});
