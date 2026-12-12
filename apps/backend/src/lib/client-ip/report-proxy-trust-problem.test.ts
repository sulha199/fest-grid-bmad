import test from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { takeAlertEmailBudget, REPORT_SYSTEM_ERROR_ALERT_KEY } from '../alerts/alert-email-budget-store.js';
import { PROXY_TRUST_ALERT_KEY, PROXY_TRUST_ALERT_LIMITS, reportProxyTrustProblem, resetProxyTrustReportForTests } from './report-proxy-trust-problem.js';

// Real Postgres for the budget row; the mail call is injected. The proxy-trust row is the only row written and is deleted at the end
// (row-count ratchet, Story 0.51). The `reportSystemError` row is never written.
test('reportProxyTrustProblem (real Postgres for the budget)', async (t) => {
  const originalError = console.error;
  const lines: string[] = [];
  const cleanKeys = async () => {
    await db.delete(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, [PROXY_TRUST_ALERT_KEY]));
  };
  t.beforeEach(async () => {
    await cleanKeys();
    resetProxyTrustReportForTests();
    lines.length = 0;
    console.error = (...args: unknown[]) => { lines.push(args.join(' ')); };
  });
  t.afterEach(() => { console.error = originalError; });
  t.after(async () => { console.error = originalError; await cleanKeys(); });

  await t.test('logs one line per reason per process, with no secret and no IP, and sends one mail per hour', async () => {
    const sent: string[] = [];
    const madeUpSecret = 'made-up-proxy-secret-0123456789-abcdefghij';
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    process.env.GRAPHQL_PROXY_SECRET = madeUpSecret;
    t.after(() => {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET; else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    });
    let at = 1_000_000;
    const report = (async (source: string, message: string, context: string) => { sent.push(`${source}|${message}|${context}`); }) as never;
    await reportProxyTrustProblem('secret_wrong', { now: () => at, report });
    at += 61_000;
    await reportProxyTrustProblem('secret_wrong', { now: () => at, report });
    at += 61_000;
    await reportProxyTrustProblem('secret_missing', { now: () => at, report });
    assert.equal(lines.filter((l) => l.includes('proxy_trust_problem')).length, 2);
    assert.equal(sent.length, 1, 'the one-mail-per-hour budget');
    for (const output of [...lines, ...sent]) assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(output), 'no IP in any output');
    assert.ok(sent[0].includes('secret_wrong'));
    for (const output of [...lines, ...sent]) assert.ok(!output.includes(madeUpSecret), 'no secret value in any output');
  });

  await t.test('the in-process throttle: a second call within a minute does not touch the budget', async () => {
    let tries = 0;
    const takeBudget = (async () => { tries += 1; return false; }) as never;
    await reportProxyTrustProblem('secret_wrong', { now: () => 5_000, takeBudget });
    await reportProxyTrustProblem('secret_wrong', { now: () => 5_000 + 59_000, takeBudget });
    assert.equal(tries, 1);
    await reportProxyTrustProblem('secret_wrong', { now: () => 5_000 + 61_000, takeBudget });
    assert.equal(tries, 2);
  });

  await t.test('a database error and a mail error are swallowed', async () => {
    await reportProxyTrustProblem('secret_wrong', { takeBudget: (async () => { throw new Error('db blip'); }) as never });
    resetProxyTrustReportForTests();
    await reportProxyTrustProblem('secret_wrong', { report: (async () => { throw new Error('mail blip'); }) as never });
    assert.ok(lines.some((l) => l.includes('db blip')));
    assert.ok(lines.some((l) => l.includes('mail blip')));
  });

  await t.test('unset SYSTEM_ERROR_ALERT_EMAIL: the default path logs that nothing was alerted, mails nothing and does not throw', async () => {
    const original = process.env.SYSTEM_ERROR_ALERT_EMAIL;
    delete process.env.SYSTEM_ERROR_ALERT_EMAIL;
    try {
      await assert.doesNotReject(reportProxyTrustProblem('secret_wrong'));
    } finally {
      if (original !== undefined) process.env.SYSTEM_ERROR_ALERT_EMAIL = original;
    }
    assert.ok(lines.some((l) => l.includes('SYSTEM_ERROR_ALERT_EMAIL not configured; error not alerted')), 'the reporter logs instead of mailing');
    assert.ok(lines.every((l) => !/\d+\.\d+\.\d+\.\d+/.test(l)), 'no IP in the output');
  });

  const systemErrorRow = () => db.select().from(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, REPORT_SYSTEM_ERROR_ALERT_KEY));

  await t.test("its budget key is its own: a spent proxy-trust budget never changes reportSystemError's row", async () => {
    assert.notEqual(PROXY_TRUST_ALERT_KEY, REPORT_SYSTEM_ERROR_ALERT_KEY);
    const before = await systemErrorRow();
    assert.equal(await takeAlertEmailBudget(PROXY_TRUST_ALERT_KEY, PROXY_TRUST_ALERT_LIMITS), true);
    assert.equal(await takeAlertEmailBudget(PROXY_TRUST_ALERT_KEY, PROXY_TRUST_ALERT_LIMITS), false);
    assert.deepEqual(await systemErrorRow(), before);
  });

  await t.test("and a spent budget of another key never blocks the proxy-trust alert", async () => {
    // A private stand-in for the reportSystemError budget: the shared real row is never written by this test.
    const other = `t57-${Date.now().toString(36)}-spent`;
    const sent: string[] = [];
    const report = (async (source: string) => { sent.push(source); }) as never;
    try {
      const spent = { key: other, sendCount: 1_000_000, windowStartAt: new Date(), updatedAt: new Date() };
      await db.insert(alertEmailRateLimits).values(spent);
      assert.equal(await takeAlertEmailBudget(other), false, 'the other budget is spent');
      await reportProxyTrustProblem('secret_wrong', { report });
      assert.deepEqual(sent, ['proxy-trust']);
    } finally {
      await db.delete(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, other));
    }
  });
});
