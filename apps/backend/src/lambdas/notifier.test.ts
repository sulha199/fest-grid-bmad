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
      deleteExpiredScoutFilters: async () => 0,
      deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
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
      deleteExpiredScoutFilters: async () => 0,
      deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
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
        deleteExpiredScoutFilters: async () => 0,
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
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
        deleteExpiredScoutFilters: async () => 0,
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
      })
    );

    assert.strictEqual(scraperAlertCallCount, 1, 'sendScraperProviderDownAlerts should still run even though the other sweep threw first');
  });

  // Story 15.3 (AD-67 rule 6, contracts 2.7): the 90-day delete is the last step, runs after a failure of another step, and its own failure fails the run.
  await t.test('deleteExpiredEventViews runs once, after the two mail sweeps, with a pinned-able now, and after a failure of an earlier sweep', async () => {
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
        deleteExpiredScoutFilters: async () => 0,
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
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
        deleteExpiredScoutFilters: async () => {
          order.push('scout');
          return 0;
        },
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
      }),
      /one or more notification sweeps threw/
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views', 'scout'], 'the Scout step still runs after the views step threw');
  });

  // Story 16.6 (AD-73 rule 6, contracts 7.2 and 12.1): the 30-day delete of Scout filters is the LAST step, runs once with a Date, runs after a failure
  // of every earlier step, and its own failure fails the run only after every step ran.
  await t.test('deleteExpiredScoutFilters runs once, with a now, after failures of all earlier steps', async () => {
    const order: string[] = [];
    let receivedNow: unknown;
    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => { order.push('quota'); throw new Error('quota boom'); },
        sendScraperProviderDownAlerts: async () => { order.push('scraper'); throw new Error('scraper boom'); },
        deleteExpiredEventViews: async () => { order.push('views'); throw new Error('views boom'); },
        deleteExpiredScoutFilters: async (args: { now: Date }) => { order.push('scout'); receivedNow = args.now; return 0; },
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
      })
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views', 'scout']);
    assert.ok(receivedNow instanceof Date);
  });

  await t.test('a failure of deleteExpiredScoutFilters fails the run, after every step ran, and stops none', async () => {
    const order: string[] = [];
    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => { order.push('quota'); },
        sendScraperProviderDownAlerts: async () => { order.push('scraper'); },
        deleteExpiredEventViews: async () => { order.push('views'); return { deleted: 0 }; },
        deleteExpiredScoutFilters: async () => { order.push('scout'); throw new Error('scout boom'); },
        deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
      }),
      /one or more notification sweeps threw/
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views', 'scout']);
  });

  await t.test('with every step healthy the handler resolves and the Scout step ran exactly once', async () => {
    let scout = 0;
    await handler({} as any, {} as any, {
      sendQuotaWarningEmails: async () => {},
      sendScraperProviderDownAlerts: async () => {},
      deleteExpiredEventViews: async () => ({ deleted: 0 }),
      deleteExpiredScoutFilters: async () => { scout++; return 0; },
      deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
    });
    assert.strictEqual(scout, 1);
  });

  // FIND-261227-emq, BUG-261220-zhp: the collection-copy clearing is the last step.
  await t.test('deleteExpiredCollectionCopies runs last with a now, after failures of earlier steps, and its failure fails the run', async () => {
    const order: string[] = [];
    let receivedNow: unknown;
    await assert.rejects(
      handler({} as any, {} as any, {
        sendQuotaWarningEmails: async () => { order.push('quota'); },
        sendScraperProviderDownAlerts: async () => { order.push('scraper'); },
        deleteExpiredEventViews: async () => { order.push('views'); return { deleted: 0 }; },
        deleteExpiredScoutFilters: async () => { order.push('scout'); throw new Error('scout boom'); },
        deleteExpiredCollectionCopies: async (args: { now: Date }) => { order.push('copies'); receivedNow = args.now; throw new Error('copies boom'); },
      }),
      /one or more notification sweeps threw/
    );
    assert.deepStrictEqual(order, ['quota', 'scraper', 'views', 'scout', 'copies']);
    assert.ok(receivedNow instanceof Date);
  });

  // Story 15.11 (AD-67 rule 5, AC 3 and 6b): the discovery-rebuild branch returns before the sweeps and never throws.
  await t.test('jobType discovery-rebuild runs the tick once, passes the clock and the remaining time, and calls neither sweep', async () => {
    const calls: Array<{ now: Date; remaining: number }> = [];
    let sweeps = 0;
    await handler({ jobType: 'discovery-rebuild' }, { getRemainingTimeInMillis: () => 123_456 }, {
      runDiscoveryRebuildTick: async (args: { now: Date; getRemainingTimeInMillis: () => number }) => {
        calls.push({ now: args.now, remaining: args.getRemainingTimeInMillis() });
        return { state: 'RAN' as const, anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 };
      },
      sendQuotaWarningEmails: async () => { sweeps++; },
      sendScraperProviderDownAlerts: async () => { sweeps++; },
      deleteExpiredEventViews: async () => { sweeps++; return { deleted: 0 }; },
      deleteExpiredScoutFilters: async () => { sweeps++; return 0; },
      deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
    });
    assert.strictEqual(calls.length, 1);
    assert.ok(calls[0].now instanceof Date);
    assert.strictEqual(calls[0].remaining, 123_456);
    assert.strictEqual(sweeps, 0, 'no sweep runs for a rebuild tick');
  });

  await t.test('a tick that throws does not make the handler throw (so no Lambda retry runs it twice); the error is logged by name only', async () => {
    const realError = console.error;
    const lines: string[] = [];
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try {
      await handler({ jobType: 'discovery-rebuild' }, {}, {
        runDiscoveryRebuildTick: async () => { throw new TypeError('secret text'); },
      });
    } finally {
      console.error = realError;
    }
    assert.ok(lines.some((l) => l.includes('discovery_rebuild_tick_failed') && l.includes('TypeError')));
    assert.ok(!lines.join(' ').includes('secret text'));
  });

  await t.test('an event without jobType never calls the tick (the daily rule and a manual invoke keep the sweeps)', async () => {
    let ticks = 0;
    let quota = 0;
    await handler({ source: 'aws.events' }, {}, {
      runDiscoveryRebuildTick: async () => { ticks++; return { state: 'RAN' as const, anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 }; },
      sendQuotaWarningEmails: async () => { quota++; },
      sendScraperProviderDownAlerts: async () => {},
      deleteExpiredEventViews: async () => ({ deleted: 0 }),
      deleteExpiredScoutFilters: async () => 0,
      deleteExpiredCollectionCopies: async () => ({ clearedRunOutputs: 0, deletedPayloads: 0 }),
    });
    assert.deepStrictEqual([ticks, quota], [0, 1]);
  });

  await t.test('the Notifier module graph loads with only the Notifier\'s environment variables', async () => {
    const { spawnSync } = await import('node:child_process');
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '', STAGE: 'dev', BACKEND_PORT: '4000', DATABASE_URL: process.env.DATABASE_URL ?? '',
      DISCOVERY_PERSONALIZATION_ENABLED: 'false', DATA_INGESTION_QUEUE_URL: 'https://sqs.test/q', SES_FROM_EMAIL_ADDRESS: 'a@example.test',
      WEB_APP_BASE_URL: 'http://localhost:3000', AWS_REGION: 'us-east-1',
    };
    const result = spawnSync(process.execPath, ['--import', 'tsx', '-e', "import('./src/lambdas/notifier.ts').then(() => process.exit(0), (e) => { console.error(e?.name); process.exit(1); })"], { env, cwd: process.cwd(), encoding: 'utf8', timeout: 60_000 });
    assert.strictEqual(result.status, 0, `notifier import failed: ${result.stderr}`);
  });
});
