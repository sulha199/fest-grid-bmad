import test, { mock } from 'node:test';
import assert from 'node:assert';
import { isAdapterRegistered } from '@festgrid/domain';
import { createYoga } from 'graphql-yoga';
import { __deps } from '../lib/auth/context.js';

// BUG-100 (2026-10-31 prod incident): the API Lambda's entry (api.ts) only imported
// `buildServer`. The scraper adapters are registered by lib/scraper/register-adapters.ts, which
// only local dev (src/index.ts) and the scraper Lambda (lambdas/scraper.ts) imported -- so a
// moderator re-extract rescrape (and the same registry's extract-by-URL resolver and
// lookupAccountProfile) threw `No scraper adapter registered for platform "instagram"` whenever
// it actually ran in the API Lambda. PR #133's tests register adapters themselves and local dev
// imports them directly, which is why nothing caught this before.
//
// This test deliberately imports ONLY the Lambda's own entry module -- never
// register-adapters.js directly -- so it exercises the exact module graph AWS loads on cold
// start. It must fail on the pre-fix code and pass once api.ts's dependency graph (directly or,
// preferably, via server.ts's shared buildServer path) registers the adapters.
test('API Lambda entry (lambdas/api.ts) registers scraper adapters on module load', async () => {
  await import('./api.js');

  for (const platform of ['instagram', 'twitter']) {
    assert.ok(
      isAdapterRegistered(platform),
      `expected importing lambdas/api.ts to register a scraper adapter for "${platform}", but none was found`
    );
  }
});

// Story 0.57 (AC 6): the Lambda `event` must reach `createContext`. If this call shape changed, every request would get `source: 'none'` and
// share the `unknown` IP bucket, unnoticed. The event and the headers are made up; `resolveClientIp` is wrapped only to see its input.
// The forged header may raise a trust problem; `reportProxyTrustProblem` is replaced by a no-op so the test claims no `proxy-trust-problem`
// budget row (the row-count ratchet, testing.md) and sends no mail. Both seams are restored in `finally`.
test('API Lambda handler passes the Lambda event (gateway source IP) and the request headers to createContext', async () => {
  const { handler } = await import('./api.js');
  const original = __deps.resolveClientIp;
  const originalReporter = __deps.reportProxyTrustProblem;
  __deps.reportProxyTrustProblem = async () => {};
  const seen: Array<Parameters<typeof original>[0]> = [];
  __deps.resolveClientIp = (input) => { seen.push(input); return original(input); };
  try {
    const event = {
      path: '/graphql',
      httpMethod: 'POST',
      headers: { 'content-type': 'application/json', 'x-festgrid-client-ip': '192.0.2.10' },
      body: JSON.stringify({ query: '{ __typename }' }),
      isBase64Encoded: false,
      queryStringParameters: null,
      requestContext: { domainName: 'api.example.test', identity: { sourceIp: '198.51.100.7' } },
    };
    const result = await handler(event as never, {} as never);
    assert.equal(result.statusCode, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].sourceIp, '198.51.100.7');
    assert.equal(seen[0].headers.get('x-festgrid-client-ip'), '192.0.2.10');
  } finally {
    __deps.resolveClientIp = original;
    __deps.reportProxyTrustProblem = originalReporter;
  }
});

// A made-up request whose context creation hangs until released, so the handler stays running while the fake clock moves.
function watchdogEvent() {
  return {
    path: '/graphql',
    httpMethod: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer made-up-token' },
    body: JSON.stringify({ query: 'query Slow { __typename }' }),
    isBase64Encoded: false,
    queryStringParameters: null,
    requestContext: { domainName: 'api.example.test', identity: { sourceIp: '198.51.100.7' } },
  } as never;
}

test('API Lambda handler: the watchdog fires while a request is stuck and is cleared when it returns or throws', async (t) => {
  const { handler } = await import('./api.js');
  const original = __deps.verifySupabaseJwt;
  const lines: Array<Record<string, unknown>> = [];
  mock.method(console, 'log', (line: string) => lines.push(JSON.parse(line)));
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  t.after(() => {
    __deps.verifySupabaseJwt = original;
    mock.timers.reset();
    mock.restoreAll();
  });

  let release: () => void = () => {};
  let entered: () => void = () => {};
  const isStuck = new Promise<void>((resolve) => (entered = resolve));
  __deps.verifySupabaseJwt = () =>
    new Promise((resolve) => {
      release = () => resolve(null);
      entered();
    });
  const context = { awsRequestId: 'req-stuck', getRemainingTimeInMillis: () => 28_000 } as never;
  const watchdogLines = () => lines.filter((line) => line.log === 'request_watchdog');

  const running = handler(watchdogEvent(), context);
  await isStuck;
  mock.timers.tick(25_000);
  assert.equal(watchdogLines().length, 1);
  assert.equal(watchdogLines()[0].operationName, 'Slow');
  release();
  assert.equal((await running).statusCode, 200);

  lines.length = 0;
  __deps.verifySupabaseJwt = async () => null;
  await handler(watchdogEvent(), context);
  mock.timers.tick(60_000);
  assert.deepEqual(lines.map((line) => [line.log, line.phase]), [['request', 'start'], ['request', 'end']]);

  lines.length = 0;
  // The handler reads Yoga's own Response class, which is not necessarily the global one.
  mock.method(createYoga({}).fetchAPI.Response.prototype, 'text', async () => {
    throw new Error('made-up failure');
  });
  await assert.rejects(handler(watchdogEvent(), context), /made-up failure/);
  mock.timers.tick(60_000);
  assert.deepEqual(watchdogLines(), []);
});
