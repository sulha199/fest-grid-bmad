import test from 'node:test';
import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { decodeWire, encodeWire, type PortRequest } from '@festgrid/domain/port-contract';
import { beginPortInvocation, flushPortComparisons, portCallsAreBudgeted, RemotePortError, setPortInvoker, wrapPort, type PortInvoker } from './remote.js';
import type { DedupPort } from './dedup.js';
import type { ExtractionPort } from './extraction.js';

// The wrapper with a fake invoke: nothing here reaches AWS. Names, captions and the function name are made up.

const FUNCTION = 'fictional-worker';
const MARKER_NAME = 'Quokka Lantern Parade';

type Args = unknown[];

/** The fields a pair decision needs to be accepted from a remote answer. */
const DECIDED = {
  today: { score: 0, scoredTier: 'low', tier: 'low', promotedByRule: false, promotionRule: null, stubRepeat: false, venueMatch: false, venueConflict: false },
  withClue: { tier: 'low', score: 0 },
  coreGate: null,
  coreLift: false,
};

/** An in-process dedup port of the test's own, so that no test depends on a rule: each pair is answered with itself. */
function fakeDedup(log: string[] = []): DedupPort {
  return {
    async decidePairs(inputs: Args) {
      log.push('decidePairs');
      return inputs.map((input) => ({ ...DECIDED, seen: input }));
    },
    async decideMonthPlaceholders(inputs: Args) {
      log.push('decideMonthPlaceholders');
      return inputs.map(() => 'month');
    },
    async pickMonthCandidate() {
      log.push('pickMonthCandidate');
      return null;
    },
    async decideStubRepeats(inputs: Args) {
      return inputs.map(() => 'none');
    },
    async mergePostTiers(events: Args) {
      log.push('mergePostTiers');
      return { decision: { outcome: 'none' }, merged: events, builtTiers: [] };
    },
  } as unknown as DedupPort;
}

const wrapped = (log?: string[]) => wrapPort<DedupPort>('dedup', fakeDedup(log));
const pairs = (...values: unknown[]) => values as never;

const ok = (result: unknown) => ({ Payload: Buffer.from(encodeWire({ result })) });
const request = (payload: string) => decodeWire(payload) as PortRequest;
const equalAnswer: PortInvoker = async (_fn, payload) => ok((request(payload).args[0] as Args).map((input) => ({ ...DECIDED, seen: input })));
const hang: PortInvoker = () => new Promise(() => {});

function setMode(mode: string | undefined, functionName: string | null = FUNCTION) {
  if (mode === undefined) delete process.env.PORTS_MODE;
  else process.env.PORTS_MODE = mode;
  if (functionName === null) delete process.env.PORTS_FN;
  else process.env.PORTS_FN = functionName;
}

async function flushedLines(t: test.TestContext): Promise<string[]> {
  const lines: string[] = [];
  const mock = t.mock.method(console, 'log', (line: unknown) => lines.push(String(line)));
  await flushPortComparisons();
  mock.mock.restore();
  return lines.filter((line) => line.startsWith('[portCompare]'));
}

const COUNTS = /^\[portCompare\] fn=(\S+) method=(\S+) calls=(\d+) diff=(\d+) timeout=(\d+) stalled=(\d+) failed=(\d+) unfinished=(\d+) ms_sum=(\d+) ms_max=(\d+)$/;

function counts(line: string) {
  const match = COUNTS.exec(line);
  assert.ok(match, `unexpected line: ${line}`);
  const [, fn, name, calls, diff, timeout, stalled, failed, unfinished] = match;
  return { fn, name, calls: +calls!, diff: +diff!, timeout: +timeout!, stalled: +stalled!, failed: +failed!, unfinished: +unfinished! };
}

const NONE = { diff: 0, timeout: 0, stalled: 0, failed: 0, unfinished: 0 };

const saved = { mode: process.env.PORTS_MODE, fn: process.env.PORTS_FN };
test.after(() => {
  setMode(saved.mode, saved.fn ?? null);
  setPortInvoker(undefined);
});
test.beforeEach(async () => {
  setPortInvoker(undefined);
  beginPortInvocation({ fn: 'test' });
  await flushPortComparisons();
});

test('off (unset, empty, off or unknown): the in-process answer, nothing asked, nothing logged', async (t) => {
  const asked: string[] = [];
  setPortInvoker(async (_fn, payload) => {
    asked.push(payload);
    return ok(null);
  });
  for (const mode of [undefined, '', 'off', 'COMPARE', 'on']) {
    setMode(mode);
    assert.deepStrictEqual(await wrapped().decidePairs(pairs(1)), [{ ...DECIDED, seen: 1 }], String(mode));
  }
  assert.deepStrictEqual(asked, []);
  assert.deepStrictEqual(await flushedLines(t), []);
});

test('an empty batch or candidate list is answered in-process in both other modes and is not counted', async (t) => {
  const asked: string[] = [];
  setPortInvoker(async (_fn, payload) => {
    asked.push(payload);
    return ok(null);
  });
  for (const mode of ['compare', 'remote']) {
    setMode(mode);
    const port = wrapped();
    assert.deepStrictEqual(await port.decidePairs(pairs()), []);
    assert.deepStrictEqual(await port.decideMonthPlaceholders(pairs()), []);
    assert.strictEqual(await port.pickMonthCandidate(pairs()), null);
  }
  assert.deepStrictEqual(asked, []);
  assert.deepStrictEqual(await flushedLines(t), []);
});

test('compare, equal: the in-process answer is used and one call is counted; the request is in wire form', async (t) => {
  setMode('compare');
  const seen: Array<{ fn: string; request: PortRequest }> = [];
  setPortInvoker(async (fn, payload, signal) => {
    seen.push({ fn, request: request(payload) });
    return equalAnswer(fn, payload, signal);
  });
  beginPortInvocation({ fn: 'ingestor' });
  // Both values plain JSON would lose.
  const input = { minDayDiff: Infinity, createdAt: new Date('2033-02-03T04:05:06Z'), name: MARKER_NAME };
  const answer = await wrapped().decidePairs(pairs(input));
  assert.deepStrictEqual(answer, [{ ...DECIDED, seen: input }]);
  const lines = await flushedLines(t);
  assert.strictEqual(seen[0]!.fn, FUNCTION);
  assert.deepStrictEqual(seen[0]!.request, { version: 1, port: 'dedup', method: 'decidePairs', args: [[input]] });
  assert.strictEqual(lines.length, 1);
  assert.deepStrictEqual(counts(lines[0]!), { fn: 'ingestor', name: 'dedup.decidePairs', calls: 1, ...NONE });
  assert.ok(!lines[0]!.includes(MARKER_NAME) && !lines[0]!.includes('2033'), 'a line holds no argument value');
});

test('compare: what the caller changes, before or after, does not change the comparison', async (t) => {
  setMode('compare');
  let answer!: (response: Awaited<ReturnType<PortInvoker>>) => void;
  setPortInvoker(() => new Promise((resolve) => (answer = resolve)));
  const impl = {
    ...fakeDedup(),
    async decidePairs(inputs: Array<{ n: number }>) {
      const result = inputs.map(({ n }) => ({ n }));
      inputs[0]!.n = 99;
      return result;
    },
  } as unknown as DedupPort;
  const input = [{ n: 1 }];
  const result = (await wrapPort<DedupPort>('dedup', impl).decidePairs(pairs(...input))) as unknown as Array<{ n: number }>;
  result[0]!.n = 42;
  await new Promise((resolve) => setImmediate(resolve));
  answer(ok([{ n: 1 }]));
  assert.deepStrictEqual(counts((await flushedLines(t))[0]!), { fn: 'test', name: 'dedup.decidePairs', calls: 1, ...NONE });
});

test('compare, different: the in-process answer is used, diff is counted and no value is logged', async (t) => {
  setMode('compare');
  setPortInvoker(async () => ok([{ seen: 'another answer' }]));
  assert.deepStrictEqual(await wrapped().decidePairs(pairs(MARKER_NAME)), [{ ...DECIDED, seen: MARKER_NAME }]);
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'test', name: 'dedup.decidePairs', calls: 1, ...NONE, diff: 1 });
  assert.ok(!line!.includes(MARKER_NAME) && !line!.includes('another answer'));
});

test('compare: the key order counts for an extraction request and not for a decision', async (t) => {
  setMode('compare');
  setPortInvoker(async () => ok({ b: 2, a: 1 }));
  const extraction = wrapPort('extraction', { mainRequestParts: async (_context: unknown) => ({ a: 1, b: 2 }) });
  const dedup = wrapPort('dedup', { mergePostTiers: async (_events: unknown) => ({ a: 1, b: 2 }) });
  await extraction.mainRequestParts({});
  await dedup.mergePostTiers([1]);
  const byName = new Map((await flushedLines(t)).map((line) => [counts(line).name, counts(line).diff]));
  assert.deepStrictEqual([...byName], [['extraction.mainRequestParts', 1], ['dedup.mergePostTiers', 0]]);
});

test('compare, failure: function error, transport error, codec error, short batch and no name are counted, never thrown', async (t) => {
  setMode('compare');
  const failures: PortInvoker[] = [
    async () => ({ FunctionError: 'Unhandled', Payload: Buffer.from('{}') }),
    async () => {
      throw new Error('socket hang up');
    },
    () => {
      throw new Error('thrown before a promise');
    },
    async () => ({ Payload: Buffer.from('not json') }),
    async () => ({ Payload: Buffer.from('{}') }),
    async () => ok([]),
  ];
  for (const invoker of failures) {
    setPortInvoker(invoker);
    assert.deepStrictEqual(await wrapped().decidePairs(pairs(1)), [{ ...DECIDED, seen: 1 }]);
  }
  // An argument the wire cannot carry, and no function name.
  setPortInvoker(equalAnswer);
  assert.strictEqual((await wrapped().decidePairs(pairs(new Map()))).length, 1);
  setMode('compare', null);
  await wrapped().decidePairs(pairs(1));
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'test', name: 'dedup.decidePairs', calls: 8, ...NONE, failed: 8 });
});

test('compare, in-process throws: the same error, the call is not counted and is aborted', async (t) => {
  setMode('compare');
  let signal: AbortSignal | undefined;
  setPortInvoker((_fn, _payload, abortSignal) => {
    signal = abortSignal;
    return new Promise(() => {});
  });
  const error = new Error('in-process failure');
  const port = wrapPort('dedup', {
    decidePairs: async (_inputs: unknown[]): Promise<unknown[]> => {
      await new Promise((resolve) => setImmediate(resolve));
      throw error;
    },
  });
  await assert.rejects(port.decidePairs([1]), (thrown) => thrown === error);
  assert.strictEqual(signal?.aborted, true);
  assert.deepStrictEqual(await flushedLines(t), []);
});

test('compare, slow: no answer 2 s after sending counts as a timeout and the call is aborted', async (t) => {
  setMode('compare');
  let signal: AbortSignal | undefined;
  setPortInvoker((_fn, _payload, abortSignal) => {
    signal = abortSignal;
    return new Promise(() => {});
  });
  assert.deepStrictEqual(await wrapped().decidePairs(pairs(1)), [{ ...DECIDED, seen: 1 }]);
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'test', name: 'dedup.decidePairs', calls: 1, ...NONE, timeout: 1 });
  assert.strictEqual(signal?.aborted, true);
});

test('compare, process busy: a timer that fires late with no answer counts as stalled', async (t) => {
  setMode('compare');
  setPortInvoker(hang);
  await wrapped().decidePairs(pairs(1));
  await new Promise((resolve) => setImmediate(resolve));
  const until = Date.now() + 2_500;
  while (Date.now() < until) {
    // Hold the event loop past the timer.
  }
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'test', name: 'dedup.decidePairs', calls: 1, ...NONE, stalled: 1 });
});

test('flush: a call still open one second before the end of the invocation is aborted as unfinished; the counts start over', async (t) => {
  setMode('compare');
  setPortInvoker(hang);
  beginPortInvocation({ fn: 'api', context: { getRemainingTimeInMillis: () => 1_050 } });
  await wrapped().decidePairs(pairs(1));
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'api', name: 'dedup.decidePairs', calls: 1, ...NONE, unfinished: 1 });
  assert.deepStrictEqual(await flushedLines(t), []);
});

test('remote, answer: the decoded answer is used and the in-process method is not called', async () => {
  setMode('remote');
  const result = [{ ...DECIDED, at: new Date('2033-01-01T00:00:00Z'), minDayDiff: Infinity }];
  setPortInvoker(async () => ok(result));
  const called: string[] = [];
  assert.deepStrictEqual(await wrapped(called).decidePairs(pairs(1)), result);
  assert.deepStrictEqual(called, []);
});

function assertRemoteError(kind: string) {
  return (error: unknown) => {
    assert.ok(error instanceof RemotePortError);
    assert.deepStrictEqual([error.name, error.port, error.method, error.kind], ['RemotePortError', 'dedup', 'decidePairs', kind]);
    assert.strictEqual(error.cause, undefined);
    assert.ok(!`${error.message}${error.stack}${JSON.stringify(error)}`.includes(MARKER_NAME), 'no argument value on the error');
    return true;
  };
}

const passing = (status: number) => Object.assign(new Error('refused'), { $metadata: { httpStatusCode: status } });

test('remote, failure: the kind and the number of attempts', async () => {
  setMode('remote');
  const cases: Array<[string, number, () => ReturnType<PortInvoker>]> = [
    ['function', 1, async () => ({ FunctionError: 'Unhandled' })],
    ['codec', 1, async () => ({ Payload: Buffer.from('nonsense') })],
    ['short-batch', 1, async () => ok([])],
    ['rejected', 1, async () => Promise.reject(passing(403))],
    ['transport', 2, async () => Promise.reject(new Error(MARKER_NAME))],
    ['transport', 2, async () => Promise.reject(passing(429))],
    ['transport', 2, async () => Promise.reject(passing(502))],
  ];
  for (const [kind, attempts, invoke] of cases) {
    let tried = 0;
    setPortInvoker(() => {
      tried++;
      return invoke();
    });
    await assert.rejects(wrapped().decidePairs(pairs(MARKER_NAME)), assertRemoteError(kind));
    assert.strictEqual(tried, attempts, `${kind}: attempts`);
  }

  setPortInvoker(equalAnswer);
  await assert.rejects(wrapped().decidePairs(pairs(new Set())), assertRemoteError('codec'));
  setMode('remote', null);
  await assert.rejects(wrapped().decidePairs(pairs(1)), assertRemoteError('config'));
});

test('remote: a passing failure is tried again and the answer is used', async () => {
  setMode('remote');
  let tried = 0;
  setPortInvoker(async (...input) => {
    if (++tried === 1) throw new Error('reset');
    return equalAnswer(...input);
  });
  assert.deepStrictEqual(await wrapped().decidePairs(pairs(1)), [{ ...DECIDED, seen: 1 }]);
  assert.strictEqual(tried, 2);
});

test('remote, time budget: calls share it, an unanswered one times out within it, and past it a call fails at once', async () => {
  setMode('remote');
  let tried = 0;
  setPortInvoker(() => {
    tried++;
    return new Promise(() => {});
  });
  beginPortInvocation({ fn: 'api', budgetMs: 60 });
  await assert.rejects(wrapped().decidePairs(pairs(1)), (error) => error instanceof RemotePortError && ['timeout', 'budget'].includes(error.kind));
  assert.ok(tried >= 1);
  const before = tried;
  await assert.rejects(wrapped().decidePairs(pairs(1)), assertRemoteError('budget'));
  assert.strictEqual(tried, before, 'nothing is sent once the budget is used up');

  // The last 5 s of an invocation are never used.
  beginPortInvocation({ fn: 'ingestor', context: { getRemainingTimeInMillis: () => 4_999 } });
  await assert.rejects(wrapped().decidePairs(pairs(1)), assertRemoteError('budget'));
  assert.strictEqual(tried, before);
});

// One test for both, because the SDK client is made once per process, with the endpoint of its first use.
test('the SDK client does not retry on its own: compare sends one request, remote two; also when a 200 response drops', async (t) => {
  let received = 0;
  let drop = false;
  const server = createServer((incoming, response) => {
    received++;
    if (drop) {
      incoming.resume();
      incoming.on('end', () => {
        response.writeHead(200, { 'content-length': '500' });
        response.write('{"result":', () => setImmediate(() => response.destroy()));
      });
      return;
    }
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ message: 'unavailable' }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const names = ['AWS_ENDPOINT_URL_LAMBDA', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'NO_PROXY', 'no_proxy'];
  const before = names.map((name) => [name, process.env[name]] as const);
  t.after(async () => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  Object.assign(process.env, {
    AWS_ENDPOINT_URL_LAMBDA: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    NO_PROXY: '127.0.0.1',
    no_proxy: '127.0.0.1',
  });
  delete process.env.AWS_SESSION_TOKEN;

  setMode('compare');
  await wrapped().decidePairs(pairs(1));
  const [line] = await flushedLines(t);
  assert.strictEqual(counts(line!).failed, 1);
  assert.strictEqual(received, 1);

  setMode('remote');
  await assert.rejects(wrapped().decidePairs(pairs(1)), assertRemoteError('transport'));
  assert.strictEqual(received, 3);

  drop = true;
  await assert.rejects(wrapped().decidePairs(pairs(1)), assertRemoteError('transport'));
  assert.strictEqual(received, 5);
});

test('calls are budgeted only in remote mode and only where a budget is set, so compare still makes every call in the API', (t) => {
  t.after(() => beginPortInvocation({ fn: 'test' }));
  beginPortInvocation({ fn: 'api', budgetMs: 8_000 });
  for (const [mode, expected] of [[undefined, false], ['off', false], ['compare', false], ['remote', true]] as const) {
    setMode(mode);
    assert.strictEqual(portCallsAreBudgeted(), expected, String(mode));
  }
  beginPortInvocation({ fn: 'ingestor' });
  assert.strictEqual(portCallsAreBudgeted(), false, 'no budget');
});

test('the extraction port keeps its call names when wrapped', () => {
  const port = wrapPort<ExtractionPort>('extraction', {
    mainRequestParts: async () => ({}) as never,
    mainUserText: async () => '',
    postCallRequest: async () => ({}) as never,
  });
  assert.deepStrictEqual(Object.keys(port), ['mainRequestParts', 'mainUserText', 'postCallRequest']);
});

const turn = () => new Promise((resolve) => setImmediate(resolve));

/** An invoke that hangs until the test answers it, with the clock and the timers in the test's hands. */
function heldInvoke(t: test.TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const sent: Array<(response: Awaited<ReturnType<PortInvoker>>) => void> = [];
  setPortInvoker(() => new Promise((resolve) => sent.push(resolve)));
  return sent;
}

function track(call: Promise<unknown>) {
  const state: { done: boolean; value?: unknown; error?: unknown } = { done: false };
  void call.then(
    (value) => Object.assign(state, { done: true, value }),
    (error) => Object.assign(state, { done: true, error })
  );
  return state;
}

test('remote: one attempt waits 5 s, and there are two', async (t) => {
  setMode('remote');
  const sent = heldInvoke(t);
  const call = track(wrapped().decidePairs(pairs(1)));
  await turn();
  for (const attempts of [1, 2]) {
    t.mock.timers.tick(4_999);
    await turn();
    await turn();
    assert.deepStrictEqual([sent.length, call.done], [attempts, false], 'still waiting just before 5 s');
    t.mock.timers.tick(1);
    await turn();
    await turn();
  }
  assert.strictEqual(sent.length, 2);
  assert.ok(call.done);
  assertRemoteError('timeout')(call.error);
});

test('remote: an answer that arrives in the same event-loop turn, after the timer, is used', async (t) => {
  setMode('remote');
  const sent = heldInvoke(t);
  const call = track(wrapped().decidePairs(pairs(1)));
  await turn();
  t.mock.timers.tick(5_000);
  sent[0]!(ok([{ ...DECIDED, seen: 'late' }]));
  await turn();
  await turn();
  assert.deepStrictEqual(call.value, [{ ...DECIDED, seen: 'late' }]);
  assert.strictEqual(sent.length, 1);
});

test('flush: it stops waiting one second before the end of the invocation', async (t) => {
  setMode('compare');
  heldInvoke(t);
  beginPortInvocation({ fn: 'api', context: { getRemainingTimeInMillis: () => 1_500 } });
  await wrapped().decidePairs(pairs(1));
  await turn();
  t.mock.method(console, 'log', () => {});
  const flush = track(flushPortComparisons());
  t.mock.timers.tick(499);
  await turn();
  assert.strictEqual(flush.done, false);
  t.mock.timers.tick(1);
  await turn();
  assert.strictEqual(flush.done, true, 'the comparison has 2 s, the flush only 500 ms');
});

test('off loads no Lambda SDK', () => {
  // A child process, because this one has loaded it already. The hook reports each module the child resolves.
  const script = `
    import { registerHooks } from 'node:module';
    let loaded = false;
    registerHooks({ resolve(specifier, context, next) { if (specifier === '@aws-sdk/client-lambda') loaded = true; return next(specifier, context); } });
    const { wrapPort, flushPortComparisons } = await import(${JSON.stringify(pathToFileURL(join(__dirname, 'remote.ts')).href)});
    const port = wrapPort('dedup', { pickMonthCandidate: async () => null });
    await port.pickMonthCandidate([{}]);
    await flushPortComparisons();
    process.stdout.write('loaded=' + loaded);
  `;
  const run = (mode: string) =>
    spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: __dirname,
      encoding: 'utf8',
      timeout: 60_000,
      env: {
        PATH: process.env.PATH,
        PORTS_MODE: mode,
        PORTS_FN: FUNCTION,
        // Nothing leaves the machine: a closed local port.
        AWS_ENDPOINT_URL_LAMBDA: 'http://127.0.0.1:9',
        AWS_REGION: 'us-east-1',
        AWS_ACCESS_KEY_ID: 'test',
        AWS_SECRET_ACCESS_KEY: 'test',
      },
    });
  for (const [mode, expected] of [['off', 'loaded=false'], ['', 'loaded=false'], ['compare', 'loaded=true']] as const) {
    const child = run(mode);
    assert.strictEqual(child.status, 0, child.stderr);
    assert.ok(child.stdout.endsWith(expected), `${mode}: ${child.stdout}`);
  }
});

test('remote: a badly shaped answer is a shape error, asked once; compare counts it as a difference', async (t) => {
  setMode('remote');
  const merge = { decision: { outcome: 'no_merge', failed: null, eventCount: 2, groups: [], mergingGroups: 0, mergedEvents: 0, half: { counted: 0, total: 2 }, modeCounts: [] }, merged: null, builtTiers: [] };
  const parts = { systemInstruction: 's', responseSchema: {}, maxOutputTokens: 1 };
  const bad: Array<[string, string, unknown[]]> = [
    ['dedup', 'mergePostTiers', [null, {}, { ...merge, decision: {} }, { ...merge, merged: {} }, { ...merge, builtTiers: null }]],
    ['dedup', 'pickMonthCandidate', [7, {}]],
    ['dedup', 'decidePairs', [[null], [{}]]],
    ['dedup', 'decideMonthPlaceholders', [[{}]]],
    ['dedup', 'decideStubRepeats', [[1]]],
    ['extraction', 'mainRequestParts', [null, { ...parts, maxOutputTokens: '1' }]],
    ['extraction', 'mainUserText', [{}]],
    ['extraction', 'postCallRequest', [parts]],
    ['eventGroups', 'seriesKeys', [[null]]],
    ['eventGroups', 'planGroup', [{}, { action: 'attach' }, { action: 'create', memberEventIds: 'x' }]],
  ];
  for (const [port, method, results] of bad) {
    for (const result of results) {
      let asked = 0;
      setPortInvoker(async () => {
        asked++;
        return ok(result);
      });
      const call = wrapPort(port as 'dedup', { [method]: async (_input: unknown[]) => null });
      await assert.rejects(
        (call as Record<string, (input: unknown[]) => Promise<unknown>>)[method]!([1]),
        (error) => error instanceof RemotePortError && error.kind === 'shape',
        `${port}.${method} ${JSON.stringify(result)}`
      );
      assert.strictEqual(asked, 1);
    }
  }
  setPortInvoker(async () => ok(merge));
  assert.deepStrictEqual(await wrapped().mergePostTiers([1] as never, null), merge);

  setMode('compare');
  setPortInvoker(async () => ok({}));
  await wrapped().mergePostTiers([1] as never, null);
  const [line] = await flushedLines(t);
  assert.deepStrictEqual(counts(line!), { fn: 'test', name: 'dedup.mergePostTiers', calls: 1, ...NONE, diff: 1 });
});
