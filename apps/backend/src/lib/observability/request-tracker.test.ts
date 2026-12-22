import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { beginRequest, endRequest, noteDbQueryStart, setRequestOperation, startWatchdog, trackExternalCall } from './request-tracker.js';

function fakeClock(t: import('node:test').TestContext) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const lines: string[] = [];
  mock.method(console, 'log', (line: string) => lines.push(line));
  t.after(() => {
    mock.timers.reset();
    mock.restoreAll();
  });
  return lines;
}

test('fires once, 3 s before the limit, with the pending calls and the last query start', async (t) => {
  const lines = fakeClock(t);
  const request = beginRequest('req-1');
  setRequestOperation({ operationName: 'Greet', operationType: 'query', rootFields: ['hello'] });
  startWatchdog(request, 28_000);

  noteDbQueryStart();
  mock.timers.tick(5000);
  void trackExternalCall('oembed', new Promise(() => {}));
  await trackExternalCall('geoapify_search', Promise.resolve('done'));
  await assert.rejects(trackExternalCall('geoapify_place', Promise.reject(new Error('no'))));

  mock.timers.tick(19_999);
  assert.equal(lines.length, 0);
  mock.timers.tick(1);
  mock.timers.tick(60_000);

  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), {
    log: 'request_watchdog',
    awsRequestId: 'req-1',
    operationName: 'Greet',
    operationType: 'query',
    rootFields: ['hello'],
    elapsedMs: 25_000,
    pendingCalls: [{ name: 'oembed', ageMs: 20_000 }],
    lastDbQueryStartedMsAgo: 25_000,
  });
  endRequest(request);
});

test('does not fire once cancelled, or with less than 3 s left', (t) => {
  const lines = fakeClock(t);
  const request = beginRequest('req-2');

  startWatchdog(request, 28_000)();
  startWatchdog(request, 2999);
  startWatchdog(request, Number.NaN);
  mock.timers.tick(60_000);

  assert.deepEqual(lines, []);
  endRequest(request);
});

test('without a current request, tracking passes the outcome through', async () => {
  noteDbQueryStart();
  assert.equal(await trackExternalCall('oembed', Promise.resolve(7)), 7);
});
