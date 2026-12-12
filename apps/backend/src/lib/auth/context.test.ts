/* eslint-disable @typescript-eslint/no-explicit-any */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GraphQLError } from 'graphql';
import { createContext, requireAuth, requireModerator, __deps } from './context.js';
import { reportProxyTrustProblem, resetProxyTrustReportForTests } from '../client-ip/report-proxy-trust-problem.js';

const NO_IP = { address: null, source: 'none' } as const;
const PROXY_SECRET = 'test-proxy-secret-0123456789-abcdefghijklmnop'; // made up, 45 characters
const GATEWAY_EVENT = { requestContext: { identity: { sourceIp: '198.51.100.7' } } };

test('Auth Context Layer', async (t) => {
  let verifyMock: any = null;
  let getOrCreateMock: any = null;

  const originalVerify = __deps.verifySupabaseJwt;
  const originalGetOrCreate = __deps.getOrCreateUser;

  __deps.verifySupabaseJwt = async (token: string) => verifyMock ? verifyMock(token) : originalVerify(token);
  __deps.getOrCreateUser = async (payload: any) => getOrCreateMock ? getOrCreateMock(payload) : originalGetOrCreate(payload);

  t.afterEach(() => {
    verifyMock = null;
    getOrCreateMock = null;
  });


  await t.test('createContext', async (t2) => {
    await t2.test('returns user: null if no Authorization header', async () => {
      const req = new Request('http://localhost');
      const ctx = await createContext({ request: req });
      assert.deepEqual(ctx, { user: null, clientIp: NO_IP });
      // Not calling mock count directly, just relying on return values for now
    });

    await t2.test('returns user: null and skips getOrCreateUser if verification fails', async () => {
      let called = false;
      verifyMock = async () => { called = true; return null; };
      
      const req = new Request('http://localhost', {
        headers: { authorization: 'Bearer bad.token' },
      });
      const ctx = await createContext({ request: req });
      
      assert.deepEqual(ctx, { user: null, clientIp: NO_IP });
      assert.equal(called, true);
    });

    await t2.test('returns user context for valid token', async () => {
      const payload = { sub: 'test-user', email: 'test@example.com' };
      const dbUser = { id: 'test-user', role: 'user' as const };
      
      let verifyCalled = false;
      let getOrCreateCalledWith: any = null;
      
      verifyMock = async () => { verifyCalled = true; return payload; };
      getOrCreateMock = async (p: any) => { getOrCreateCalledWith = p; return dbUser; };
      
      const req = new Request('http://localhost', {
        headers: { authorization: 'Bearer good.token' },
      });
      const ctx = await createContext({ request: req });
      
      assert.deepEqual(ctx, { user: { userId: 'test-user', role: 'user' }, clientIp: NO_IP });
      assert.equal(verifyCalled, true);
      assert.deepEqual(getOrCreateCalledWith, payload);
    });
  });

  await t.test('createContext client IP (Story 0.57)', async (t2) => {
    const originalReporter = __deps.reportProxyTrustProblem;
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    let reported: string[] = [];
    __deps.reportProxyTrustProblem = async (problem) => { reported.push(problem); };
    t2.beforeEach(() => { reported = []; process.env.GRAPHQL_PROXY_SECRET = PROXY_SECRET; });
    t2.after(() => {
      __deps.reportProxyTrustProblem = originalReporter;
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET; else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    });

    await t2.test('no forwarding header: the gateway IP, no report', async () => {
      const ctx = await createContext({ request: new Request('http://localhost'), event: GATEWAY_EVENT });
      assert.deepEqual(ctx.clientIp, { address: '198.51.100.7', source: 'gateway' });
      assert.deepEqual(reported, []);
    });

    await t2.test('right secret: the forwarded IP (source proxy), no report', async () => {
      const request = new Request('http://localhost', { headers: { 'x-festgrid-client-ip': '192.0.2.10', 'x-festgrid-proxy-secret': PROXY_SECRET } });
      const ctx = await createContext({ request, event: GATEWAY_EVENT });
      assert.deepEqual(ctx.clientIp, { address: '192.0.2.10', source: 'proxy' });
      assert.deepEqual(reported, []);
    });

    await t2.test('AC 1: a forged IP header without the secret is ignored and reported', async () => {
      const request = new Request('http://localhost', { headers: { 'x-festgrid-client-ip': '192.0.2.99' } });
      const ctx = await createContext({ request, event: GATEWAY_EVENT });
      assert.deepEqual(ctx.clientIp, { address: '198.51.100.7', source: 'gateway' });
      assert.deepEqual(reported, ['secret_missing']);
    });

    await t2.test('AC 6: a wrong secret falls back to the gateway IP and raises the report once', async () => {
      const request = new Request('http://localhost', { headers: { 'x-festgrid-client-ip': '192.0.2.99', 'x-festgrid-proxy-secret': 'x'.repeat(PROXY_SECRET.length) } });
      const ctx = await createContext({ request, event: GATEWAY_EVENT });
      assert.deepEqual(ctx.clientIp, { address: '198.51.100.7', source: 'gateway' });
      assert.deepEqual(reported, ['secret_wrong']);
    });

    await t2.test('AC 6: a wrong secret goes through the real reporter to one log line and one mail call (no secret, no IP)', async () => {
      resetProxyTrustReportForTests();
      const mails: Array<[string, string, string]> = [];
      const lines: string[] = [];
      const originalError = console.error;
      console.error = (...args: unknown[]) => { lines.push(args.join(' ')); };
      // The real reporter, with only the budget and the mail call injected (no database, no email).
      __deps.reportProxyTrustProblem = (problem) => reportProxyTrustProblem(problem, { takeBudget: async () => true, report: async (...args) => { mails.push(args); } });
      try {
        const request = new Request('http://localhost', { headers: { 'x-festgrid-client-ip': '192.0.2.99', 'x-festgrid-proxy-secret': 'x'.repeat(PROXY_SECRET.length) } });
        const ctx = await createContext({ request, event: GATEWAY_EVENT });
        assert.deepEqual(ctx.clientIp, { address: '198.51.100.7', source: 'gateway' });
      } finally {
        console.error = originalError;
        __deps.reportProxyTrustProblem = async (problem) => { reported.push(problem); };
        resetProxyTrustReportForTests();
      }
      assert.deepEqual(lines.filter((l) => l.includes('proxy_trust_problem')), [JSON.stringify({ event: 'proxy_trust_problem', reason: 'secret_wrong' })]);
      assert.equal(mails.length, 1);
      assert.equal(mails[0][0], 'proxy-trust');
      assert.ok(mails[0].every((part) => !part.includes(PROXY_SECRET) && !part.includes('192.0.2.99') && !part.includes('198.51.100.7')));
      assert.ok(lines.every((l) => !l.includes('192.0.2.99') && !l.includes('xxxx')));
    });

    await t2.test('an API with no proxy secret treats a forwarding header as untrusted', async () => {
      delete process.env.GRAPHQL_PROXY_SECRET;
      const request = new Request('http://localhost', { headers: { 'x-festgrid-client-ip': '192.0.2.99', 'x-festgrid-proxy-secret': PROXY_SECRET } });
      const ctx = await createContext({ request, event: GATEWAY_EVENT });
      assert.equal(ctx.clientIp.source, 'gateway');
      assert.deepEqual(reported, ['server_secret_unconfigured']);
    });

    await t2.test('every branch carries clientIp (bad token, good token)', async () => {
      verifyMock = async () => null;
      const bad = await createContext({ request: new Request('http://localhost', { headers: { authorization: 'Bearer bad' } }), event: GATEWAY_EVENT });
      assert.deepEqual(bad.clientIp, { address: '198.51.100.7', source: 'gateway' });
      verifyMock = async () => ({ sub: 'u' });
      getOrCreateMock = async () => ({ id: 'u', role: 'user' });
      const good = await createContext({ request: new Request('http://localhost', { headers: { authorization: 'Bearer good' } }), event: GATEWAY_EVENT });
      assert.deepEqual(good.clientIp, { address: '198.51.100.7', source: 'gateway' });
    });
  });

  await t.test('requireAuth', async (t2) => {
    await t2.test('throws UNAUTHENTICATED if user is null', () => {
      assert.throws(
        () => requireAuth({ user: null, clientIp: NO_IP }),
        (err: any) => err instanceof GraphQLError && err.extensions.code === 'UNAUTHENTICATED'
      );
    });

    await t2.test('returns user if authenticated', () => {
      const user = { userId: '1', role: 'user' as const };
      const result = requireAuth({ user, clientIp: NO_IP });
      assert.deepEqual(result, user);
    });
  });

  await t.test('requireModerator', async (t2) => {
    await t2.test('throws UNAUTHENTICATED if user is null', () => {
      assert.throws(
        () => requireModerator({ user: null, clientIp: NO_IP }),
        (err: any) => err instanceof GraphQLError && err.extensions.code === 'UNAUTHENTICATED'
      );
    });

    await t2.test('throws FORBIDDEN if user is not a moderator', () => {
      const user = { userId: '1', role: 'user' as const };
      assert.throws(
        () => requireModerator({ user, clientIp: NO_IP }),
        (err: any) => err instanceof GraphQLError && err.extensions.code === 'FORBIDDEN'
      );
    });

    await t2.test('returns user if authenticated as moderator', () => {
      const user = { userId: '1', role: 'moderator' as const };
      const result = requireModerator({ user, clientIp: NO_IP });
      assert.deepEqual(result, user);
    });
  });
});
