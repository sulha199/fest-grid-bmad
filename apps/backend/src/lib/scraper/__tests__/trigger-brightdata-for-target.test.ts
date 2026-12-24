// apps/backend/src/lib/scraper/__tests__/trigger-brightdata-for-target.test.ts
import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../../../db/client.js';
import { scraperProviderUsage } from '@festgrid/database';
import { eq } from 'drizzle-orm';
import { attemptBrightDataTrigger, setAttemptBrightDataTrigger } from '../trigger-brightdata-for-target.js';

const BRIGHTDATA_TEST_PROVIDER = 'brightdata';

test('trigger-brightdata-for-target', async (t) => {
  const originalAttemptBrightDataTrigger = attemptBrightDataTrigger;

  t.after(async () => {
    await db.delete(scraperProviderUsage).where(eq(scraperProviderUsage.provider, BRIGHTDATA_TEST_PROVIDER));
    setAttemptBrightDataTrigger(originalAttemptBrightDataTrigger);
  });

  await t.test('attemptBrightDataTrigger function exists', async () => {
    // Basic test to verify the function exists and is callable
    assert.ok(typeof attemptBrightDataTrigger === 'function');
    // Full mocking requires additional setup; integration tests should cover detailed behavior
  });

  await t.test('returns CAPACITY_EXHAUSTED when capacity unavailable', async (st) => {
    // The 10,000 items below exhaust the budget only at these prices (FIND-261109-lwy). Set, not deleted: loadBackendEnv() reads the root
    // `.env` again and would refill a deleted name with a developer's own, cheaper values.
    const pinned = {
      BRIGHTDATA_PRICE_PER_1000_ITEMS_USD: '1.50',
      BRIGHTDATA_MONTHLY_BUDGET_USD: '7.50',
      SCRAPER_CAPACITY_THRESHOLD_RATIO: '0.9',
    };
    const before = Object.fromEntries(Object.keys(pinned).map((name) => [name, process.env[name]]));
    Object.assign(process.env, pinned);
    st.after(() => {
      for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    });
    // Exhaust capacity for the real brightdata provider (real-DB technique, no HTTP mocking --
    // mirrors trigger-apify-for-target.test.ts's own approach).
    await db.delete(scraperProviderUsage).where(eq(scraperProviderUsage.provider, BRIGHTDATA_TEST_PROVIDER));
    await db.insert(scraperProviderUsage).values({
      provider: BRIGHTDATA_TEST_PROVIDER,
      itemsUsedThisCycle: 10000,
      usageCycleResetAt: new Date(),
    });

    const result = await attemptBrightDataTrigger(
      { profileId: 'test-brightdata-profile', username: 'test_user' },
      '2026-08-01T00:00:00Z'
    );

    assert.deepStrictEqual(result, { success: false, failureReason: 'CAPACITY_EXHAUSTED' });
  });

  await t.test('maps VendorDpaNotConfirmedError to DPA_NOT_CONFIRMED (AC6, real DPA gate via callVendor)', async () => {
    // Restore the real implementation (a prior sub-test may have replaced it via the seam).
    setAttemptBrightDataTrigger(originalAttemptBrightDataTrigger);
    await db.delete(scraperProviderUsage).where(eq(scraperProviderUsage.provider, BRIGHTDATA_TEST_PROVIDER));

    const original = process.env.BRIGHTDATA_SCRAPING_CONFIRMED;
    process.env.BRIGHTDATA_SCRAPING_CONFIRMED = 'false';
    try {
      const result = await attemptBrightDataTrigger(
        { profileId: randomUUID(), username: 'test_user' },
        '2026-08-01T00:00:00Z'
      );

      assert.deepStrictEqual(result, { success: false, failureReason: 'DPA_NOT_CONFIRMED' });
    } finally {
      if (original === undefined) {
        delete process.env.BRIGHTDATA_SCRAPING_CONFIRMED;
      } else {
        process.env.BRIGHTDATA_SCRAPING_CONFIRMED = original;
      }
    }
  });
});

