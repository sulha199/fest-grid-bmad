import test from 'node:test';
import * as assert from 'node:assert';
import { handler } from './notifier.js';

test('notifier lambda handler tests', async (t) => {
  await t.test('invokes sendQuotaWarningEmails exactly once', async () => {
    let callCount = 0;

    const mockSendQuotaWarningEmails = async () => {
      callCount++;
    };
    const mockSendScraperProviderDownAlerts = async () => {};

    // Invoke handler with injected mock
    await handler({} as any, {} as any, {
      sendQuotaWarningEmails: mockSendQuotaWarningEmails,
      sendScraperProviderDownAlerts: mockSendScraperProviderDownAlerts,
      deleteExpiredEventViews: async () => ({ deleted: 0 }),
    });

    // Verify it was invoked exactly once
    assert.strictEqual(callCount, 1, 'Should have invoked sendQuotaWarningEmails exactly once');
  });

  await t.test('invokes sendScraperProviderDownAlerts exactly once, alongside the quota sweep', async () => {
    let quotaCallCount = 0;
    let scraperAlertCallCount = 0;

    await handler({} as any, {} as any, {
      sendQuotaWarningEmails: async () => {
        quotaCallCount++;
      },
      sendScraperProviderDownAlerts: async () => {
        scraperAlertCallCount++;
      },
      deleteExpiredEventViews: async () => ({ deleted: 0 }),
    });

    assert.strictEqual(quotaCallCount, 1, 'Should have invoked sendQuotaWarningEmails exactly once');
    assert.strictEqual(scraperAlertCallCount, 1, 'Should have invoked sendScraperProviderDownAlerts exactly once');
  });

  await t.test('a failure in sendScraperProviderDownAlerts does not prevent sendQuotaWarningEmails from running', async () => {
    let quotaCallCount = 0;

    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => {
          quotaCallCount++;
        },
        sendScraperProviderDownAlerts: async () => {
          throw new Error('scraper alert boom');
        },
        deleteExpiredEventViews: async () => ({ deleted: 0 }),
      })
    );

    assert.strictEqual(quotaCallCount, 1, 'sendQuotaWarningEmails should still run even though the other sweep threw');
  });

  await t.test('a failure in sendQuotaWarningEmails does not prevent sendScraperProviderDownAlerts from running', async () => {
    let scraperAlertCallCount = 0;

    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => {
          throw new Error('quota warning boom');
        },
        sendScraperProviderDownAlerts: async () => {
          scraperAlertCallCount++;
        },
        deleteExpiredEventViews: async () => ({ deleted: 0 }),
      })
    );

    assert.strictEqual(scraperAlertCallCount, 1, 'sendScraperProviderDownAlerts should still run even though the other sweep threw first');
  });

  // Story 15.3 (AD-67 rule 6, contracts 2.7): the 90-day delete is the last step, runs after a failure of another step, and its own failure fails the run.
  await t.test('deleteExpiredEventViews runs once, last, with a pinned-able now, and after a failure of an earlier sweep', async () => {
    const order: string[] = [];
    let receivedNow: unknown;
    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => {
          order.push('quota');
          throw new Error('quota boom');
        },
        sendScraperProviderDownAlerts: async () => {
          order.push('scraper');
        },
        deleteExpiredEventViews: async (args: { now: Date }) => {
          order.push('views');
          receivedNow = args.now;
          return { deleted: 0 };
        },
      })
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views']);
    assert.ok(receivedNow instanceof Date);
  });

  await t.test('a failure of deleteExpiredEventViews fails the run only after every step ran', async () => {
    const order: string[] = [];
    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => {
          order.push('quota');
        },
        sendScraperProviderDownAlerts: async () => {
          order.push('scraper');
        },
        deleteExpiredEventViews: async () => {
          order.push('views');
          throw new Error('views boom');
        },
      }),
      /one or more notification sweeps threw/
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views']);
  });
});
