import test from 'node:test';
import assert from 'node:assert/strict';
import { like } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { resetClientIpSecretLogForTests } from '../client-ip/client-ip-hash.js';
import { IP_LIMIT_KEY_PREFIX, takeIpBudgetTiers } from './ip-budget.js';
import { takeFixedWindowSlots } from './fixed-window-budget.js';
import { pruneIpRateLimitRows } from './prune-ip-budget.js';

// Story 12.10 part A2 (A2.3, A2.8 c, d): the tiered per-IP limiter on real Postgres, a fixed clock, documentation addresses, a made-up secret.
// Every row carries an operation unique to this run and is deleted at the end (row-count ratchet).
const SECRET = 'made-up-ip-hmac-secret-tiers-0123456789-abcdefgh';
const ip = (address: string | null) => ({ address, source: address ? ('proxy' as const) : ('none' as const) });
const T0 = new Date('2099-03-01T00:00:00Z');
const at = (seconds: number) => () => new Date(T0.getTime() + seconds * 1000);
const TIERS = [
  { maxRequests: 10, windowMinutes: 5 },
  { maxRequests: 30, windowMinutes: 60 },
  { maxRequests: 120, windowMinutes: 720 },
  { maxRequests: 200, windowMinutes: 1440 }
];

test('takeIpBudgetTiers (real Postgres)', async (t) => {
  const run = `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const originalSecret = process.env.CLIENT_IP_HMAC_SECRET;
  let counter = 0;
  const operations: string[] = [];
  // A fresh operation per case, so a case meets empty rows whatever ran before it.
  const nextOperation = () => {
    const operation = `tr-${run}-${counter++}`;
    operations.push(operation);
    return operation;
  };
  const rowsOf = (operation: string) =>
    db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${operation}-%`));
  t.beforeEach(() => {
    process.env.CLIENT_IP_HMAC_SECRET = SECRET;
    resetClientIpSecretLogForTests();
  });
  t.after(async () => {
    if (originalSecret === undefined) delete process.env.CLIENT_IP_HMAC_SECRET;
    else process.env.CLIENT_IP_HMAC_SECRET = originalSecret;
    for (const operation of operations) await db.delete(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}${operation}-%`));
  });

  // Fills one tier alone: calls spaced so that every other tier stays below its maximum, then checks the (max+1)-th call.
  const cases = [
    // [tier index, spacing in seconds between calls, wait expected for a call made right after the last one]
    { name: '5 minute tier', tier: 0, calls: 10, spacing: 1, probeAt: 10, expectedWait: 300 - 10 },
    { name: 'hourly tier', tier: 1, calls: 30, spacing: 100, probeAt: 2_950, expectedWait: 3_600 - 2_950 },
    { name: '12 hour tier', tier: 2, calls: 120, spacing: 300, probeAt: 35_900, expectedWait: 43_200 - 35_900 },
    { name: 'day tier', tier: 3, calls: 200, spacing: 430, probeAt: 85_980, expectedWait: 86_400 - 85_980 }
  ];
  for (const c of cases) {
    await t.test(`${c.name}: the maximum-th request is allowed, the next is refused and names this tier's remaining seconds`, async () => {
      const operation = nextOperation();
      const address = ip('192.0.2.10');
      // Only the tested tier gets its real maximum; the shorter tiers keep their window but are never the ones that fill.
      // To fill ONE tier alone, the other tiers are given a maximum above the number of calls.
      const tiers = TIERS.map((tier, index) => (index === c.tier ? tier : { ...tier, maxRequests: 10_000 }));
      for (let i = 0; i < c.calls; i += 1) {
        assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(i * c.spacing) }), { allowed: true }, `call ${i + 1}`);
      }
      const refused = await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(c.probeAt) });
      assert.deepEqual(refused, { allowed: false, retryAfterSeconds: c.expectedWait });
    });
  }

  await t.test('only the hourly tier is full: the 5 minute tier does not trip; every allowed call raises every tier by one; a refusal changes no row', async () => {
    const operation = nextOperation();
    const address = ip('192.0.2.11');
    // 30 calls: 6 windows of 5 calls, the calls of a window 10 s apart and the windows 300 s apart, so the 5 minute tier never exceeds 5.
    for (let i = 0; i < 30; i += 1) {
      const seconds = Math.floor(i / 5) * 300 + (i % 5) * 10;
      assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers: TIERS, clock: at(seconds) }), { allowed: true }, `call ${i + 1}`);
    }
    const rows = await rowsOf(operation);
    assert.equal(rows.length, 4, 'exactly one row per tier');
    assert.deepEqual(rows.map((row) => row.sendCount).sort((a, b) => a - b), [5, 30, 30, 30]);
    const refused = await takeIpBudgetTiers({ operation, clientIp: address, tiers: TIERS, clock: at(1_790) });
    assert.deepEqual(refused, { allowed: false, retryAfterSeconds: 3_600 - 1_790 });
    const after = await rowsOf(operation);
    assert.deepEqual(
      after.map((row) => [row.key, row.sendCount, row.windowStartAt.toISOString()]).sort(),
      rows.map((row) => [row.key, row.sendCount, row.windowStartAt.toISOString()]).sort(),
      'a refused request writes nothing in any tier'
    );
  });

  await t.test('two tiers tripped at once give the longest wait', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 2, windowMinutes: 5 }, { maxRequests: 3, windowMinutes: 60 }];
    const address = ip('192.0.2.12');
    for (let i = 0; i < 3; i += 1) {
      // Calls at 0 s, 1 s fill the 5 minute tier (2); the third call is made after it rolled over, at 301 s, and fills the hourly tier (3).
      assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(i === 2 ? 301 : i) }), { allowed: true });
    }
    // At 302 s: the hourly tier is full (3 of 3, 3298 s left); the 5 minute tier holds 1 of 2 (a window opened at 301 s). Fill it to trip both.
    const fullSecondTier = await takeIpBudgetTiers({ operation, clientIp: address, tiers: [{ maxRequests: 1, windowMinutes: 5 }, tiers[1]!], clock: at(302) });
    assert.deepEqual(fullSecondTier, { allowed: false, retryAfterSeconds: 3_600 - 302 }, 'both tiers tripped: the longer wait (the hour)');
  });

  await t.test('the boundary: one second before the window ends the call is refused with 1; at the end the tier resets and counts 1', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 1, windowMinutes: 5 }];
    const address = ip('192.0.2.13');
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(0) }), { allowed: true });
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(299) }), { allowed: false, retryAfterSeconds: 1 });
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(300) }), { allowed: true });
    const rows = await rowsOf(operation);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.sendCount, 1);
  });

  await t.test('two IPs are separate; address null uses the shared unknown bucket; keys never hold a raw IP', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 1, windowMinutes: 5 }];
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: ip('192.0.2.14'), tiers, clock: at(0) }), { allowed: true });
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: ip('192.0.2.15'), tiers, clock: at(0) }), { allowed: true });
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: ip(null), tiers, clock: at(0) }), { allowed: true });
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: ip(null), tiers, clock: at(0) }), { allowed: false, retryAfterSeconds: 300 });
    const keys = (await rowsOf(operation)).map((row) => row.key);
    assert.equal(keys.length, 3);
    assert.ok(keys.some((key) => key.endsWith(':unknown')));
    assert.ok(!keys.some((key) => key.includes('192.0.2.')));
    assert.ok(keys.every((key) => key.startsWith(`${IP_LIMIT_KEY_PREFIX}${operation}-5m:`)), 'the window is in the key');
  });

  await t.test('a missing secret denies a call that has an address, writes no row and names no wait', async () => {
    const operation = nextOperation();
    delete process.env.CLIENT_IP_HMAC_SECRET;
    resetClientIpSecretLogForTests();
    const originalError = console.error;
    console.error = () => undefined;
    try {
      assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: ip('192.0.2.16'), tiers: TIERS, clock: at(0) }), { allowed: false, retryAfterSeconds: null });
    } finally {
      console.error = originalError;
    }
    assert.equal((await rowsOf(operation)).length, 0);
  });

  await t.test('a parallel burst from one IP never admits more than the smallest tier maximum', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 3, windowMinutes: 5 }, { maxRequests: 50, windowMinutes: 60 }];
    const results = await Promise.all(
      Array.from({ length: 10 }, () => takeIpBudgetTiers({ operation, clientIp: ip('192.0.2.17'), tiers, clock: at(0) }))
    );
    // Owner answer 23 accepts a rare extra slot under parallel calls (a retry re-writes an earlier tier), so fewer than 3 may be admitted; never more.
    const admitted = results.filter((result) => result.allowed).length;
    assert.ok(admitted >= 1 && admitted <= 3, `admitted ${admitted}`);
  });

  await t.test('a burst of first inserts from one IP admits exactly one slot of a one-slot tier and refuses the rest with the wait of the window', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 1, windowMinutes: 5 }];
    const results = await Promise.all(Array.from({ length: 6 }, () => takeIpBudgetTiers({ operation, clientIp: ip('192.0.2.18'), tiers, clock: at(0) })));
    assert.equal(results.filter((result) => result.allowed).length, 1);
    for (const result of results.filter((entry) => !entry.allowed)) {
      assert.deepEqual(result, { allowed: false, retryAfterSeconds: 300 });
    }
    assert.equal((await rowsOf(operation)).length, 1);
  });

  await t.test('exhausting the bounded rounds (every compare-and-swap lost) fails closed with a null wait and writes nothing further', async () => {
    const operation = nextOperation();
    const tiers = [{ maxRequests: 2, windowMinutes: 5 }];
    const address = ip('192.0.2.21');
    assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(0) }), { allowed: true });
    const before = await rowsOf(operation);
    const originalUpdate = db.update;
    let attempts = 0;
    // A writer that always wins the race: the update of this call never matches the row it read.
    (db as unknown as { update: unknown }).update = () => ({
      set: () => ({ where: () => ({ returning: async () => { attempts += 1; return []; } }) })
    });
    try {
      assert.deepEqual(await takeIpBudgetTiers({ operation, clientIp: address, tiers, clock: at(1) }), { allowed: false, retryAfterSeconds: null });
    } finally {
      (db as unknown as { update: unknown }).update = originalUpdate;
    }
    assert.equal(attempts, 2 + 2, 'the largest maximum plus the two spare rounds, no more');
    assert.deepEqual((await rowsOf(operation)).map((row) => row.sendCount), before.map((row) => row.sendCount));
  });

  await t.test('row count: N allowed calls leave exactly four rows for the IP, a refused request adds none', async () => {
    const operation = nextOperation();
    const address = ip('192.0.2.19');
    for (let i = 0; i < 3; i += 1) await takeIpBudgetTiers({ operation, clientIp: address, tiers: TIERS, clock: at(i) });
    assert.equal((await rowsOf(operation)).length, 4);
    const tight = [{ maxRequests: 1, windowMinutes: 5 }];
    const other = nextOperation();
    await takeIpBudgetTiers({ operation: other, clientIp: address, tiers: tight, clock: at(0) });
    await takeIpBudgetTiers({ operation: other, clientIp: address, tiers: tight, clock: at(1) });
    assert.equal((await rowsOf(other)).length, 1);
  });

  await t.test('the existing prune removes a tier row whose window opened over 2 days ago and keeps a recent one', async () => {
    const operation = nextOperation();
    const old = `${IP_LIMIT_KEY_PREFIX}${operation}-1440m:old`;
    const recent = `${IP_LIMIT_KEY_PREFIX}${operation}-1440m:recent`;
    await db.insert(alertEmailRateLimits).values([
      { key: old, sendCount: 1, windowStartAt: new Date(Date.now() - 3 * 86_400_000) },
      { key: recent, sendCount: 1, windowStartAt: new Date() }
    ]);
    await pruneIpRateLimitRows();
    assert.deepEqual((await rowsOf(operation)).map((row) => row.key), [recent]);
  });

  await t.test('input validation: the operation pattern, 1 to 6 tiers, strictly increasing windows, the ranges', async () => {
    const clientIp = ip('192.0.2.20');
    const operation = nextOperation();
    await assert.rejects(takeIpBudgetTiers({ operation: 'Bad Op', clientIp, tiers: TIERS }), /operation must match/);
    await assert.rejects(takeIpBudgetTiers({ operation, clientIp, tiers: [] }), /1 to 6 tiers/);
    await assert.rejects(takeIpBudgetTiers({ operation, clientIp, tiers: Array.from({ length: 7 }, (_, i) => ({ maxRequests: i + 1, windowMinutes: i + 1 })) }), /1 to 6 tiers/);
    await assert.rejects(takeIpBudgetTiers({ operation, clientIp, tiers: [{ maxRequests: 1, windowMinutes: 5 }, { maxRequests: 2, windowMinutes: 5 }] }), /strictly increasing/);
    await assert.rejects(takeIpBudgetTiers({ operation, clientIp, tiers: [{ maxRequests: 0, windowMinutes: 5 }] }), /maxRequests/);
    await assert.rejects(takeIpBudgetTiers({ operation, clientIp, tiers: [{ maxRequests: 1, windowMinutes: 1441 }] }), /windowMinutes/);
    await assert.rejects(takeIpBudgetTiers({ operation: 'x'.repeat(38), clientIp, tiers: [{ maxRequests: 1, windowMinutes: 1440 }] }), /window suffix/);
    assert.equal((await rowsOf(operation)).length, 0);
  });

  await t.test('takeFixedWindowSlots orders its writes shortest window first whatever the order given', async () => {
    const operation = nextOperation();
    const keys = [`${IP_LIMIT_KEY_PREFIX}${operation}-60m:order`, `${IP_LIMIT_KEY_PREFIX}${operation}-5m:order`];
    const originalInsert = db.insert;
    const written: string[] = [];
    // Records the key of every first insert, then delegates to the real insert.
    (db as unknown as { insert: unknown }).insert = (table: unknown) => {
      const builder = (originalInsert as unknown as (t: unknown) => { values: (v: { key: string }) => unknown }).call(db, table);
      const realValues = builder.values.bind(builder);
      builder.values = (values: { key: string }) => {
        written.push(values.key);
        return realValues(values);
      };
      return builder;
    };
    let result;
    try {
      result = await takeFixedWindowSlots(
        [
          { key: keys[0]!, limits: { maxRequests: 5, windowMinutes: 60 } },
          { key: keys[1]!, limits: { maxRequests: 2, windowMinutes: 5 } }
        ],
        at(0)
      );
    } finally {
      (db as unknown as { insert: unknown }).insert = originalInsert;
    }
    assert.deepEqual(result, { allowed: true });
    assert.deepEqual(written, [keys[1], keys[0]], 'the 5 minute tier is written before the 60 minute tier');
    assert.equal((await rowsOf(operation)).length, 2);
  });
});
