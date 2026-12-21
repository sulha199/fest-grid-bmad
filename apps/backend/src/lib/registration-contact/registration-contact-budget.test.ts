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
  getRegistrationContactBudgetLimits,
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
  const originalMax = process.env.REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS;
  const originalWindow = process.env.REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES;
  t.beforeEach(() => {
    process.env.CLIENT_IP_HMAC_SECRET = SECRET;
    resetClientIpSecretLogForTests();
  });
  t.after(async () => {
    const restore = (name: string, value: string | undefined) => (value === undefined ? delete process.env[name] : (process.env[name] = value));
    restore('CLIENT_IP_HMAC_SECRET', originalSecret);
    restore('REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS', originalMax);
    restore('REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES', originalWindow);
    await deleteRegistrationContactBudgetRowsCreatedSince(before);
  });

  await t.test('the operation name matches the limiter pattern and the default limits are 30 per 60 minutes', () => {
    assert.match(REGISTRATION_CONTACT_BUDGET_OPERATION, /^[a-z0-9-]{1,40}$/);
    delete process.env.REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS;
    delete process.env.REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES;
    assert.deepStrictEqual(getRegistrationContactBudgetLimits(), { maxRequests: 30, windowMinutes: 60 });
    process.env.REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS = '5';
    process.env.REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES = '15';
    assert.deepStrictEqual(getRegistrationContactBudgetLimits(), { maxRequests: 5, windowMinutes: 15 });
  });

  await t.test('call 31 of one IP is refused and a second IP has its own budget; the stored key is hashed, never the raw IP', async () => {
    const limits = { maxRequests: 30, windowMinutes: 60 };
    for (let i = 0; i < 30; i += 1) {
      assert.strictEqual(await takeRegistrationContactSlot(ip('192.0.2.31'), { limits, clock: () => NOW }), true, `call ${i + 1}`);
    }
    assert.strictEqual(await takeRegistrationContactSlot(ip('192.0.2.31'), { limits, clock: () => NOW }), false);
    assert.strictEqual(await takeRegistrationContactSlot(ip('192.0.2.32'), { limits, clock: () => NOW }), true);
    const keys = (await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, 'ip-limit:registration-contact:%'))).map((r) => r.key);
    assert.ok(keys.length >= 2);
    assert.ok(!keys.some((key) => key.includes('192.0.2.')), 'no raw IP in a key');
  });

  await t.test('a new window starts after the window length (fixed clock)', async () => {
    const limits = { maxRequests: 1, windowMinutes: 10 };
    const address = ip('192.0.2.33');
    assert.strictEqual(await takeRegistrationContactSlot(address, { limits, clock: () => NOW }), true);
    assert.strictEqual(await takeRegistrationContactSlot(address, { limits, clock: () => new Date(NOW.getTime() + 9 * 60_000) }), false);
    assert.strictEqual(await takeRegistrationContactSlot(address, { limits, clock: () => new Date(NOW.getTime() + 10 * 60_000) }), true);
  });

  await t.test('an unknown address uses the shared strict bucket, and a missing secret denies a call that has an address', async () => {
    const limits = { maxRequests: 1, windowMinutes: 60 };
    // A window no other test of this file uses, so the first call meets an empty bucket (the rows are deleted at the end).
    const clock = () => new Date('2099-07-01T00:00:00Z');
    const first = await takeRegistrationContactSlot(ip(null), { limits, clock });
    const second = await takeRegistrationContactSlot(ip(null), { limits, clock });
    assert.strictEqual(first, true, 'the first null-address call takes the only slot of an empty bucket');
    assert.strictEqual(second, false, 'the second null-address call shares the bucket');
    delete process.env.CLIENT_IP_HMAC_SECRET;
    resetClientIpSecretLogForTests();
    const originalError = console.error;
    console.error = () => undefined;
    try {
      assert.strictEqual(await takeRegistrationContactSlot(ip('192.0.2.34'), { limits, clock }), false);
    } finally {
      console.error = originalError;
    }
  });
});
