import test from 'node:test';
import assert from 'node:assert/strict';
import { eq, like, inArray } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { takeAlertEmailBudget, REPORT_SYSTEM_ERROR_ALERT_KEY, MODERATOR_NOTIFY_KEY_PREFIX } from '../alerts/alert-email-budget-store.js';
import { resetClientIpSecretLogForTests } from '../client-ip/client-ip-hash.js';
import { takeFixedWindowSlot } from './fixed-window-budget.js';
import { IP_LIMIT_KEY_PREFIX, takeIpBudget } from './ip-budget.js';
import { pruneIpRateLimitRows } from './prune-ip-budget.js';
import { USER_LIMIT_KEY_PREFIX } from './user-budget.js';
import { retainManualExtractionAndPruneIpBudgets } from '../job-engine/run-job-engine-sweep.js';

// Story 0.57: the limiter and the IP budget against real Postgres, made-up documentation addresses and a made-up secret. Every row this run
// writes carries an operation unique to the run and is deleted at the end (row-count ratchet, Story 0.51).
const SECRET = 'made-up-ip-hmac-secret-0123456789-abcdefghij';
const ip = (address: string | null) => ({ address, source: address ? ('proxy' as const) : ('none' as const) });

test('takeIpBudget and takeFixedWindowSlot (real Postgres)', async (t) => {
  const run = `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const operation = `op-${run}`;
  const originalSecret = process.env.CLIENT_IP_HMAC_SECRET;
  const originalError = console.error;
  const logged: string[] = [];
  const createdKeys: string[] = [];
  const limits = { maxRequests: 3, windowMinutes: 60 };

  t.beforeEach(() => {
    process.env.CLIENT_IP_HMAC_SECRET = SECRET;
    resetClientIpSecretLogForTests();
    logged.length = 0;
    console.error = (...args: unknown[]) => { logged.push(args.join(' ')); };
  });
  const extraOps: string[] = [];
  t.afterEach(async () => {
    console.error = originalError;
    // Rows of a case are removed here, so a failed assertion cannot leak them into the row-count ratchet.
    for (const op of extraOps.splice(0)) await db.delete(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${op}%`));
  });
  t.after(async () => {
    console.error = originalError;
    if (originalSecret === undefined) delete process.env.CLIENT_IP_HMAC_SECRET; else process.env.CLIENT_IP_HMAC_SECRET = originalSecret;
    await db.delete(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${operation}%`));
    if (createdKeys.length > 0) await db.delete(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, createdKeys));
  });

  const rowsOf = () => db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${operation}%`));

  await t.test('AC 6: concurrent calls from one IP never exceed the maximum', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => takeIpBudget({ operation, clientIp: ip('192.0.2.1'), limits })));
    assert.equal(results.filter((r) => r.allowed).length, 3);
  });

  await t.test('AC 6: two IPs have separate budgets', async () => {
    const other = `${operation}-b`;
    extraOps.push(other);
    for (let i = 0; i < 3; i += 1) assert.equal((await takeIpBudget({ operation: other, clientIp: ip('192.0.2.2'), limits })).allowed, true);
    assert.equal((await takeIpBudget({ operation: other, clientIp: ip('192.0.2.2'), limits })).allowed, false);
    assert.equal((await takeIpBudget({ operation: other, clientIp: ip('192.0.2.3'), limits })).allowed, true);
  });

  await t.test('the stored key holds no raw IP', async () => {
    const op = `${operation}-c`;
    extraOps.push(op);
    await takeIpBudget({ operation: op, clientIp: ip('2001:db8:1:2::77'), limits });
    const rows = await db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${op}%`));
    assert.equal(rows.length, 1);
    assert.match(rows[0].key, new RegExp(`^ip-limit:${op}:[A-Za-z0-9_-]{22}$`));
    assert.ok(!rows[0].key.includes('2001') && !rows[0].key.includes('db8'));
  });

  await t.test('one IPv6 /64 and the IPv4-mapped form share budgets; other /64s do not', async () => {
    const op = `${operation}-d`;
    extraOps.push(op);
    const one = { maxRequests: 1, windowMinutes: 60 };
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('2001:db8:1:2::1'), limits: one })).allowed, true);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('2001:db8:1:2:ffff::9'), limits: one })).allowed, false);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('2001:db8:1:3::1'), limits: one })).allowed, true);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('192.0.2.50'), limits: one })).allowed, true);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('::ffff:192.0.2.50'), limits: one })).allowed, false);
  });

  await t.test('a null address uses the shared unknown bucket', async () => {
    const op = `${operation}-e`;
    extraOps.push(op);
    const one = { maxRequests: 1, windowMinutes: 60 };
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip(null), limits: one })).allowed, true);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip(null), limits: one })).allowed, false);
    const rows = await db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${op}%`));
    assert.equal(rows[0].key, `ip-limit:${op}:unknown`);
  });

  await t.test('a non-null address that is not an IP is denied and writes no row', async () => {
    const op = `${operation}-n`;
    extraOps.push(op);
    assert.equal((await takeIpBudget({ operation: op, clientIp: ip('not-an-ip'), limits })).allowed, false);
    const rows = await db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${op}%`));
    assert.equal(rows.length, 0);
  });

  await t.test('the window rolls over after windowMinutes (fixed clock)', async () => {
    const key = `${IP_LIMIT_KEY_PREFIX}${operation}-f:fixed`;
    createdKeys.push(key);
    const start = new Date('2030-01-01T00:00:00.000Z');
    const one = { maxRequests: 1, windowMinutes: 10 };
    assert.equal(await takeFixedWindowSlot(key, one, () => start), true);
    assert.equal(await takeFixedWindowSlot(key, one, () => new Date(start.getTime() + 9 * 60_000)), false);
    assert.equal(await takeFixedWindowSlot(key, one, () => new Date(start.getTime() + 11 * 60_000)), true);
  });

  await t.test('a missing and a 31-character CLIENT_IP_HMAC_SECRET fail closed with one log line', async () => {
    delete process.env.CLIENT_IP_HMAC_SECRET;
    assert.deepEqual(await takeIpBudget({ operation, clientIp: ip('192.0.2.9'), limits }), { allowed: false });
    process.env.CLIENT_IP_HMAC_SECRET = 'z'.repeat(31);
    assert.deepEqual(await takeIpBudget({ operation, clientIp: ip('192.0.2.9'), limits }), { allowed: false });
    assert.equal(logged.filter((l) => l.includes('client_ip_hmac_secret_missing')).length, 1);
    assert.ok(logged.every((l) => !l.includes('zzzz') && !l.includes('192.0.2.9')));
  });

  await t.test('invalid operation and out-of-range limits throw', async () => {
    const bad = [
      { operation: 'Bad_Op', limits },
      { operation: '', limits },
      { operation: 'a'.repeat(41), limits },
      { operation, limits: { maxRequests: 0, windowMinutes: 5 } },
      { operation, limits: { maxRequests: 10_001, windowMinutes: 5 } },
      { operation, limits: { maxRequests: 1.5, windowMinutes: 5 } },
      { operation, limits: { maxRequests: 1, windowMinutes: 0 } },
      { operation, limits: { maxRequests: 1, windowMinutes: 1_441 } },
    ];
    for (const input of bad) await assert.rejects(takeIpBudget({ ...input, clientIp: ip('192.0.2.1') }));
  });

  await t.test('AC 4: takeAlertEmailBudget with no limits still allows exactly the env default and IP budgets leave other key families alone', async () => {
    // Everything here uses private keys: the shared `reportSystemError` row is never read or written, so another test file writing it cannot fail this one.
    const key = `${MODERATOR_NOTIFY_KEY_PREFIX}t57-${run}`;
    const standIn = `t57-${run}-system-stand-in`;
    createdKeys.push(key, standIn);
    const standInRow = { key: standIn, sendCount: 4, windowStartAt: new Date('2030-01-01T00:00:00.000Z'), updatedAt: new Date('2030-01-01T00:00:00.000Z') };
    await db.insert(alertEmailRateLimits).values(standInRow);
    const standInBefore = await db.select().from(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, standIn));
    assert.equal(standInBefore.length, 1);
    // No limits argument reads the env defaults (10 per 10 minutes unless overridden); proven on a private key.
    const results: boolean[] = [];
    for (let i = 0; i < 12; i += 1) results.push(await takeAlertEmailBudget(key));
    const max = Number(process.env.SYSTEM_ERROR_ALERT_MAX_EMAILS ?? 10);
    assert.equal(results.filter(Boolean).length, max);
    await takeIpBudget({ operation, clientIp: ip('192.0.2.77'), limits });
    const after = await db.select().from(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, standIn));
    assert.deepEqual(after, standInBefore, 'a row of another key family is not touched by the limiter or an IP budget');
  });

  await t.test('an error thrown while taking a slot propagates (clock, select and insert)', async () => {
    await assert.rejects(takeFixedWindowSlot('k', { maxRequests: 1, windowMinutes: 1 }, () => { throw new Error('clock blip'); }), /clock blip/);

    // A failing database call must reach the caller, not be swallowed into a "denied" or "allowed" answer.
    const key = `${IP_LIMIT_KEY_PREFIX}${operation}-h:dberr`;
    const handle = db as unknown as { select: unknown; insert: unknown };
    const originalSelect = handle.select;
    const originalInsert = handle.insert;
    try {
      handle.select = () => { throw new Error('select blip'); };
      await assert.rejects(takeFixedWindowSlot(key, { maxRequests: 1, windowMinutes: 1 }), /select blip/);
      handle.select = originalSelect;
      handle.insert = () => { throw new Error('insert blip'); };
      await assert.rejects(takeFixedWindowSlot(key, { maxRequests: 1, windowMinutes: 1 }), /insert blip/);
    } finally {
      handle.select = originalSelect;
      handle.insert = originalInsert;
    }
  });

  await t.test('AC 3: prune swallows a database error, logs a fixed text without an IP and does not throw', async () => {
    const originalDelete = db.delete;
    (db as { delete: unknown }).delete = () => { throw new Error('db blip'); };
    try {
      await assert.doesNotReject(pruneIpRateLimitRows());
    } finally {
      (db as { delete: unknown }).delete = originalDelete;
    }
    assert.ok(logged.some((l) => l.includes('Failed to prune old ip-limit rows')));
    assert.ok(logged.every((l) => !/\d+\.\d+\.\d+\.\d+/.test(l)), 'no IP-like string in the output');
  });

  await t.test('AC 3: prune removes only an old ip-limit row (and never a non-ip-limit row)', async () => {
    const old = `${IP_LIMIT_KEY_PREFIX}${operation}-g:old`;
    const recent = `${IP_LIMIT_KEY_PREFIX}${operation}-g:recent`;
    const notify = `${MODERATOR_NOTIFY_KEY_PREFIX}t57-${run}-prune`;
    createdKeys.push(old, recent, notify);
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600_000);
    // A private stand-in for the system-error row, made old on purpose: the prune must leave it alone. The shared real row is never touched.
    const system = `t57-${run}-system-error`;
    createdKeys.push(system);
    try {
      await db.insert(alertEmailRateLimits).values([
        { key: old, sendCount: 1, windowStartAt: threeDaysAgo },
        { key: recent, sendCount: 1, windowStartAt: new Date() },
        { key: notify, sendCount: 1, windowStartAt: threeDaysAgo },
      ]);
      await db.insert(alertEmailRateLimits).values({ key: system, sendCount: 1, windowStartAt: threeDaysAgo, updatedAt: threeDaysAgo });
      await pruneIpRateLimitRows();
      const left = (await db.select().from(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, [old, recent, notify, system]))).map((r) => r.key).sort();
      assert.deepEqual(left, [notify, recent, system].sort());
      assert.equal((await rowsOf()).filter((r) => r.key === old).length, 0);
    } finally {
      // the afterAll cleanup deletes createdKeys
    }
  });

  await t.test('Story 17.3: prune also removes a 3-day-old user-limit row, keeps a 1-day-old one and never matches another prefix', async () => {
    const old = `${USER_LIMIT_KEY_PREFIX}${operation}:00000000-0000-4000-8000-000000000001`;
    const recent = `${USER_LIMIT_KEY_PREFIX}${operation}:00000000-0000-4000-8000-000000000002`;
    const other = `user-limits-${run}:old`;
    createdKeys.push(old, recent, other);
    await db.insert(alertEmailRateLimits).values([
      { key: old, sendCount: 1, windowStartAt: new Date(Date.now() - 3 * 24 * 3600_000) },
      { key: recent, sendCount: 1, windowStartAt: new Date(Date.now() - 24 * 3600_000) },
      { key: other, sendCount: 1, windowStartAt: new Date(Date.now() - 3 * 24 * 3600_000) },
    ]);
    await pruneIpRateLimitRows();
    const left = (await db.select().from(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, [old, recent, other]))).map((r) => r.key).sort();
    assert.deepEqual(left, [other, recent].sort());
  });

  await t.test('AC 3: the retention step prunes an old ip-limit row with its default prune, even when the retain part is stubbed', async () => {
    const old = `${IP_LIMIT_KEY_PREFIX}${operation}-i:old`;
    createdKeys.push(old);
    await db.insert(alertEmailRateLimits).values({ key: old, sendCount: 1, windowStartAt: new Date(Date.now() - 3 * 24 * 3600_000) });
    // Only `retain` is stubbed: the real one (`sweepStaleManualExtractionRetention`) can blank or delete rows other tests own in the shared database.
    // The prune is the default one, so removing it from the function's defaults leaves the row and fails this test.
    await retainManualExtractionAndPruneIpBudgets({ retain: async () => {} });
    assert.equal((await db.select().from(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, old))).length, 0);
  });
});
