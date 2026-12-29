import test from 'node:test';
import assert from 'node:assert/strict';
import { inArray } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { buildUserLimitKey, takeUserBudget, USER_LIMIT_KEY_PREFIX } from './user-budget.js';
import { EXTRACT_FROM_URL_LIMIT, SUBMIT_CORRECTION_LIMIT } from './user-action-limits.js';

// Story 17.3: the per-user budget against real Postgres. Random user ids and an operation unique to the run; every row is deleted at the end
// (row-count ratchet, Story 0.51). A fixed clock drives the window.
const uuid = (n: number) => `a1b2c3d4-0000-4000-8000-${String(n).padStart(8, '0')}${Math.floor(Math.random() * 1e4).toString().padStart(4, '0')}`;

test('takeUserBudget (real Postgres)', async (t) => {
  const run = `t${Date.now().toString(36)}`.slice(0, 12);
  const operation = `op-${run}`;
  const limits = { maxRequests: 3, windowMinutes: 60 };
  const keys: string[] = [];
  const keyOf = (op: string, user: string) => {
    const key = buildUserLimitKey(op, user);
    keys.push(key);
    return key;
  };
  t.after(async () => {
    await db.delete(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, keys));
  });
  const t0 = new Date('2026-12-29T10:00:00Z');

  await t.test('the first max calls are allowed, the next is refused; own budget per user and per operation', async () => {
    const userA = uuid(1);
    const userB = uuid(2);
    keyOf(operation, userA);
    keyOf(operation, userB);
    keyOf(`${operation}-x`, userA);
    const clock = () => t0;
    for (let i = 0; i < 3; i += 1) assert.deepEqual(await takeUserBudget({ operation, userId: userA, limits, clock }), { allowed: true });
    assert.deepEqual(await takeUserBudget({ operation, userId: userA, limits, clock }), { allowed: false });
    assert.deepEqual(await takeUserBudget({ operation, userId: userB, limits, clock }), { allowed: true });
    assert.deepEqual(await takeUserBudget({ operation: `${operation}-x`, userId: userA, limits, clock }), { allowed: true });
  });

  await t.test('after the window (fixed clock) the budget starts again', async () => {
    const user = uuid(3);
    keyOf(operation, user);
    for (let i = 0; i < 3; i += 1) await takeUserBudget({ operation, userId: user, limits, clock: () => t0 });
    assert.equal((await takeUserBudget({ operation, userId: user, limits, clock: () => new Date(t0.getTime() + 59 * 60_000) })).allowed, false);
    assert.equal((await takeUserBudget({ operation, userId: user, limits, clock: () => new Date(t0.getTime() + 61 * 60_000) })).allowed, true);
  });

  await t.test('the key is user-limit:<operation>:<uuid lower-case>', () => {
    assert.equal(USER_LIMIT_KEY_PREFIX, 'user-limit:');
    assert.equal(buildUserLimitKey('extract-url', 'ABCDEF01-0000-4000-8000-000000000000'), 'user-limit:extract-url:abcdef01-0000-4000-8000-000000000000');
  });

  await t.test('an upper-case id and a lower-case id share one budget', async () => {
    const user = uuid(4).replace(/a/g, 'a');
    keyOf(operation, user);
    const one = { maxRequests: 1, windowMinutes: 60 };
    assert.equal((await takeUserBudget({ operation, userId: user.toUpperCase(), limits: one, clock: () => t0 })).allowed, true);
    assert.equal((await takeUserBudget({ operation, userId: user, limits: one, clock: () => t0 })).allowed, false);
  });

  await t.test('invalid operation, user id and limits throw', async () => {
    const user = uuid(5);
    await assert.rejects(takeUserBudget({ operation: 'Bad_Op', userId: user, limits }), /operation/);
    await assert.rejects(takeUserBudget({ operation: '', userId: user, limits }), /operation/);
    await assert.rejects(takeUserBudget({ operation, userId: 'not-a-uuid', limits }), /userId/);
    await assert.rejects(takeUserBudget({ operation, userId: user, limits: { maxRequests: 0, windowMinutes: 60 } }), /maxRequests/);
    await assert.rejects(takeUserBudget({ operation, userId: user, limits: { maxRequests: 10_001, windowMinutes: 60 } }), /maxRequests/);
    await assert.rejects(takeUserBudget({ operation, userId: user, limits: { maxRequests: 1, windowMinutes: 0 } }), /windowMinutes/);
    await assert.rejects(takeUserBudget({ operation, userId: user, limits: { maxRequests: 1, windowMinutes: 1_441 } }), /windowMinutes/);
    await assert.rejects(takeUserBudget({ operation, userId: user, limits: { maxRequests: 1.5, windowMinutes: 60 } }), /maxRequests/);
  });

  await t.test('the two named limits are the start values', () => {
    assert.deepEqual(EXTRACT_FROM_URL_LIMIT, { maxRequests: 5, windowMinutes: 1440 });
    assert.deepEqual(SUBMIT_CORRECTION_LIMIT, { maxRequests: 10, windowMinutes: 1440 });
  });
});
