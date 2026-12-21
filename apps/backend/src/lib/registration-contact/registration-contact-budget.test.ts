import test from 'node:test';
import * as assert from 'node:assert';
import { like } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { resetClientIpSecretLogForTests } from '../client-ip/client-ip-hash.js';
import {
  deleteRegistrationContactBudgetRowsCreatedSince,
  snapshotRegistrationContactBudgetKeys
} from '../test-support/registration-contact-budget-cleanup.js';
import {
  REGISTRATION_CONTACT_BUDGET_OPERATION,
  getRegistrationContactBudgetTiers,
  takeRegistrationContactSlot
} from './registration-contact-budget.js';

// Story 12.10 (AC 4): the shared budget on the real limiter and the real local database, a made-up secret, documentation addresses and a
// fixed clock. Rows created here are deleted at the end (row-count ratchet).

const SECRET = 'made-up-registration-contact-hmac-0123456789';
const ip = (address: string | null) => ({ address, source: address ? ('proxy' as const) : ('none' as const) });
const NOW = new Date('2099-06-03T12:00:00Z');

test('registration-contact budget (real Postgres)', async (t) => {
  const before = await snapshotRegistrationContactBudgetKeys();
  const originalSecret = process.env.CLIENT_IP_HMAC_SECRET;
  const originalTiers = process.env.REGISTRATION_CONTACT_BUDGET_TIERS;
  t.beforeEach(() => {
    process.env.CLIENT_IP_HMAC_SECRET = SECRET;
    resetClientIpSecretLogForTests();
  });
  t.after(async () => {
    const restore = (name: string, value: string | undefined) => (value === undefined ? delete process.env[name] : (process.env[name] = value));
    restore('CLIENT_IP_HMAC_SECRET', originalSecret);
    restore('REGISTRATION_CONTACT_BUDGET_TIERS', originalTiers);
    await deleteRegistrationContactBudgetRowsCreatedSince(before);
  });
  const keysOf = async () =>
    (await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, 'ip-limit:registration-contact%'))).map((r) => r.key);

  await t.test('the operation name matches the limiter pattern and the default tiers are 10/5, 30/60, 120/720, 200/1440', () => {
    assert.match(REGISTRATION_CONTACT_BUDGET_OPERATION, /^[a-z0-9-]{1,40}$/);
    delete process.env.REGISTRATION_CONTACT_BUDGET_TIERS;
    assert.deepStrictEqual(getRegistrationContactBudgetTiers(), [
      { maxRequests: 10, windowMinutes: 5 },
      { maxRequests: 30, windowMinutes: 60 },
      { maxRequests: 120, windowMinutes: 720 },
      { maxRequests: 200, windowMinutes: 1440 }
    ]);
    process.env.REGISTRATION_CONTACT_BUDGET_TIERS = '5/15';
    assert.deepStrictEqual(getRegistrationContactBudgetTiers(), [{ maxRequests: 5, windowMinutes: 15 }]);
  });

  await t.test('call 31 of one IP over the hourly tier is refused with the wait of that tier; a second IP has its own budget; keys are hashed', async () => {
    // The 5 minute tier is spread out so that only the hourly tier fills: 30 calls, 4 minutes apart would cross it, so use 3 calls per 5 minutes.
    const tiers = [{ maxRequests: 10, windowMinutes: 5 }, { maxRequests: 30, windowMinutes: 60 }];
    const address = ip('192.0.2.31');
    for (let i = 0; i < 30; i += 1) {
      const at = new Date(NOW.getTime() + Math.floor(i / 6) * 5 * 60_000 + (i % 6) * 1_000);
      assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => at }), { allowed: true }, `call ${i + 1}`);
    }
    const at = new Date(NOW.getTime() + 25 * 60_000);
    // The window of the hourly tier opened at NOW; at 25 minutes 35 minutes (2100 s) remain. The last 5 minute window opened at 20 minutes and ends exactly at 25, so that tier has reset and has room.
    assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => at }), { allowed: false, retryAfterSeconds: 2100 });
    assert.deepStrictEqual(await takeRegistrationContactSlot(ip('192.0.2.32'), { tiers, clock: () => NOW }), { allowed: true });
    const keys = (await keysOf()).filter((key) => /-(5|60)m:/.test(key));
    assert.ok(keys.length >= 4);
    assert.ok(!keys.some((key) => key.includes('192.0.2.')), 'no raw IP in a key');
  });

  await t.test('a new window starts after the window length (fixed clock) and the refusal names the exact remaining seconds', async () => {
    const tiers = [{ maxRequests: 1, windowMinutes: 10 }];
    const address = ip('192.0.2.33');
    assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => NOW }), { allowed: true });
    assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => new Date(NOW.getTime() + 9 * 60_000) }), { allowed: false, retryAfterSeconds: 60 });
    assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => new Date(NOW.getTime() + 10 * 60_000 - 1_000) }), { allowed: false, retryAfterSeconds: 1 });
    assert.deepStrictEqual(await takeRegistrationContactSlot(address, { tiers, clock: () => new Date(NOW.getTime() + 10 * 60_000) }), { allowed: true });
  });

  await t.test('an unknown address uses the shared strict bucket, and a missing secret denies a call that has an address with no wait', async () => {
    const tiers = [{ maxRequests: 1, windowMinutes: 60 }];
    // A window no other test of this file uses, so the first call meets an empty bucket (the rows are deleted at the end).
    const clock = () => new Date('2099-07-01T00:00:00Z');
    assert.deepStrictEqual(await takeRegistrationContactSlot(ip(null), { tiers, clock }), { allowed: true }, 'the only slot of an empty bucket');
    assert.deepStrictEqual(await takeRegistrationContactSlot(ip(null), { tiers, clock }), { allowed: false, retryAfterSeconds: 3600 }, 'the bucket is shared');
    delete process.env.CLIENT_IP_HMAC_SECRET;
    resetClientIpSecretLogForTests();
    const originalError = console.error;
    console.error = () => undefined;
    try {
      assert.deepStrictEqual(await takeRegistrationContactSlot(ip('192.0.2.34'), { tiers, clock }), { allowed: false, retryAfterSeconds: null });
    } finally {
      console.error = originalError;
    }
  });

  await t.test('a limiter database error is a generic SERVICE_UNAVAILABLE error with no tier, IP or number', async () => {
    const originalError = console.error;
    const logged: string[] = [];
    console.error = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
    try {
      await assert.rejects(
        takeRegistrationContactSlot(ip('192.0.2.35'), { take: async () => { throw new Error('connection to 192.0.2.35 lost'); } }),
        (error: any) => error.extensions?.code === 'SERVICE_UNAVAILABLE' && !/192\.0\.2|tier/i.test(error.message)
      );
    } finally {
      console.error = originalError;
    }
    assert.ok(!logged.join('').includes('192.0.2'), 'no IP in the log');
  });
});
