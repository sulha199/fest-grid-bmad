import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { eventMatchCandidates, eventPosts, eventSlugAliases, events, manualExtractionJobs, posts, schedules, socialMediaAccountProfiles, users } from '@festgrid/database';
import type { ExtractedEventMessage, GeminiEventPayload } from '@festgrid/domain';
import type { ManualExtractionRequestPayload, ProcessingJobMessage } from '@festgrid/domain/posts';
import { EventCategory, EventType } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import { handler as aiProcessorHandler } from '../../lambdas/ai-processor.js';
import { handler as apiHandler } from '../../lambdas/api.js';
import { handler as ingestorHandler } from '../../lambdas/ingestor.js';
import { runPostExtractionCall } from '../ai-processor/post-extraction-call.js';
import { processAiJob } from '../ai-processor/process-ai-job.js';
import { processManualExtractionJob } from '../ai-processor/process-manual-extraction-job.js';
import { detectGroupsAfterIngestion } from '../event-groups/detect-event-groups.js';
import { processIngestionJob } from '../ingestor/process-ingestion-job.js';
import { dedupPort } from './dedup.js';
import { beginPortInvocation, RemotePortError, setPortInvoker } from './remote.js';

// What each caller does with a remote answer that never comes, and with a comparison that never ends. Fake invoke, local Postgres,
// made-up names; every row is deleted at the end.

const ENV = ['PORTS_MODE', 'PORTS_FN', 'BLUR_FACES_BEFORE_AI', 'EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT'] as const;

test('the ports seen from their callers', async (t) => {
  const suffix = Date.now().toString(36);
  const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));
  const postIds: string[] = [];
  const jobIds: string[] = [];

  const [user] = await db.select().from(users).limit(1);
  assert.ok(user, 'Must have at least one seeded user');
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-ports-' + suffix, platform: 'instagram', displayName: 'Ports', username: 'ports_' + suffix })
    .returning();

  t.beforeEach(() => {
    process.env.PORTS_FN = 'fictional-worker';
    process.env.BLUR_FACES_BEFORE_AI = 'false';
  });
  t.afterEach(() => {
    setPortInvoker(undefined);
    delete process.env.PORTS_MODE;
    delete process.env.EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT;
  });
  t.after(async () => {
    for (const key of ENV) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    const eventIds = postIds.length
      ? (await db.select({ id: eventPosts.eventId }).from(eventPosts).where(inArray(eventPosts.postId, postIds))).map((row) => row.id)
      : [];
    if (jobIds.length) await db.delete(manualExtractionJobs).where(inArray(manualExtractionJobs.id, jobIds));
    if (eventIds.length) {
      await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, eventIds));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, eventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  });

  const claim = new Date('2033-01-01T00:00:00Z');
  async function makePost(values: Partial<typeof posts.$inferInsert> = {}) {
    const [post] = await db
      .insert(posts)
      .values({
        accountId: account.id,
        platform: 'instagram',
        content: 'Fictional caption',
        postUrl: `https://instagram.example/p/ports-${postIds.length}-${suffix}`,
        publishedAt: new Date('2033-01-01T00:00:00Z'),
        ...values,
      })
      .returning();
    postIds.push(post.id);
    return post;
  }

  const message = (postId: string, eventName: string): ExtractedEventMessage => ({
    postId,
    sourceSocialMediaAccountId: account.accountId,
    eventName,
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    schedules: [{ isMainSchedule: true, eventStartDate: '2033-06-05', title: 'Day' } as never],
  });
  const linked = (postId: string) => db.select({ eventId: eventPosts.eventId }).from(eventPosts).where(eq(eventPosts.postId, postId));

  function fail(): { asked: () => number } {
    let asked = 0;
    process.env.PORTS_MODE = 'remote';
    setPortInvoker(async () => {
      asked++;
      return { FunctionError: 'Unhandled' };
    });
    return { asked: () => asked };
  }

  const name = `Quokka Lantern Parade ${suffix}`;
  const first = await makePost();
  await processIngestionJob(message(first.id, name));
  const [{ eventId: firstEventId }] = await linked(first.id);

  await t.test('ingestion, remote: a dedup failure writes nothing and the message is handed back to the queue', async (t) => {
    t.mock.method(console, 'error', () => {});
    const post = await makePost();
    const remote = fail();
    await assert.rejects(processIngestionJob(message(post.id, name)), RemotePortError);
    assert.strictEqual(remote.asked(), 1);
    assert.deepStrictEqual(await linked(post.id), []);
    const result = await ingestorHandler({ Records: [{ messageId: 'm-1', body: JSON.stringify(message(post.id, name)) }] } as never, {} as never);
    assert.deepStrictEqual(result, { batchItemFailures: [{ itemIdentifier: 'm-1' }] });
    assert.deepStrictEqual(await linked(post.id), []);
  });

  await t.test('ingestion, compare: the job ends while the comparison is still open, and the handler flushes it', async (t) => {
    const post = await makePost();
    let asked = 0;
    process.env.PORTS_MODE = 'compare';
    setPortInvoker(() => {
      asked++;
      return new Promise(() => {});
    });
    const lines: string[] = [];
    t.mock.method(console, 'log', (line: unknown) => lines.push(String(line)));
    // It returns, so nothing inside the transaction waits for the comparison. The same decision as with the mode off: one event.
    await ingestorHandler({ Records: [{ messageId: 'm-2', body: JSON.stringify(message(post.id, name)) }] } as never, {
      getRemainingTimeInMillis: () => 1_100,
    } as never);
    assert.ok(asked > 0);
    assert.strictEqual((await linked(post.id)).length, 1);
    assert.ok(lines.some((line) => /^\[portCompare\] fn=ingestor method=dedup\.decidePairs calls=(\d+) diff=0 timeout=0 stalled=0 failed=0 unfinished=\1 /.test(line)), lines.join('\n'));
  });

  await t.test('the API and AI processor handlers flush too', async (t) => {
    const lines: string[] = [];
    t.mock.method(console, 'log', (line: unknown) => lines.push(String(line)));
    process.env.PORTS_MODE = 'compare';
    setPortInvoker(async () => ({ FunctionError: 'Unhandled' }));
    const apiEvent = {
      httpMethod: 'POST',
      path: '/graphql',
      headers: { 'content-type': 'application/json' },
      requestContext: { domainName: 'localhost' },
      queryStringParameters: null,
      body: JSON.stringify({ query: '{ __typename }' }),
      isBase64Encoded: false,
    };
    const runs = [
      { fn: 'api', run: () => apiHandler(apiEvent as never, { awsRequestId: 'r-1' } as never) },
      { fn: 'ai-processor', run: () => aiProcessorHandler({ Records: [] } as never, {} as never) },
    ];
    for (const { fn, run } of runs) {
      await dedupPort.pickMonthCandidate([{ id: 'a', createdAt: claim, decision: { case: null } as never }]);
      lines.length = 0;
      await run();
      assert.ok(lines.some((line) => line.startsWith(`[portCompare] fn=${fn} method=dedup.pickMonthCandidate calls=1 `)), lines.join('\n'));
    }
  });

  await t.test('queue extraction, remote: the job throws before any model cost; the post stays unextracted with its watchdog', async (t) => {
    t.mock.method(console, 'error', () => {});
    const watchdog = new Date('2033-01-02T00:00:00Z');
    const post = await makePost({ queuedForExtractionAt: claim, extractionNextAttemptAt: watchdog });
    fail();
    const job: ProcessingJobMessage = {
      postId: post.id,
      accountId: account.id,
      content: 'Fictional caption',
      postUrl: post.postUrl,
      publishedAt: '2033-01-01T00:00:00Z',
    };
    await assert.rejects(processAiJob(job), (error) => error instanceof RemotePortError && error.method === 'mainRequestParts');
    const [after] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(after.isExtracted, false);
    // Left as they were: the claim expires and the resume pass then counts the timeout and retries.
    assert.deepStrictEqual(after.extractionNextAttemptAt, watchdog);
    assert.deepStrictEqual(after.queuedForExtractionAt, claim);
  });

  await t.test('manual extraction and re-extract preview, remote: the job ends FAILED after one request, with no retry', async (t) => {
    t.mock.method(console, 'error', () => {});
    for (const mode of [undefined, 'REEXTRACT_PREVIEW'] as const) {
      const payload: ManualExtractionRequestPayload = {
        message: { postId: first.id, accountId: '', content: 'Fictional caption', postUrl: first.postUrl, publishedAt: '2033-01-01T00:00:00Z' },
        ...(mode ? { mode } : {}),
      };
      const [job] = await db.insert(manualExtractionJobs).values({ requestedByUserId: user.id, sourceUrl: first.postUrl, requestPayload: payload }).returning();
      jobIds.push(job.id);
      const remote = fail();
      await processManualExtractionJob(job.id);
      await processManualExtractionJob(job.id);
      const [ended] = await db.select().from(manualExtractionJobs).where(eq(manualExtractionJobs.id, job.id));
      assert.deepStrictEqual([ended.status, ended.errorCode], ['FAILED', 'EXTRACTION_FAILED']);
      assert.strictEqual(remote.asked(), 1);
    }
  });

  await t.test('the API gives all remote calls of a request 8 s together', async (t) => {
    await apiHandler(
      {
        httpMethod: 'POST',
        path: '/graphql',
        headers: { 'content-type': 'application/json' },
        requestContext: { domainName: 'localhost' },
        queryStringParameters: null,
        body: JSON.stringify({ query: '{ __typename }' }),
        isBase64Encoded: false,
      } as never,
      { awsRequestId: 'r-2', getRemainingTimeInMillis: () => 28_000 } as never
    );
    let asked = 0;
    process.env.PORTS_MODE = 'remote';
    setPortInvoker(() => {
      asked++;
      return new Promise(() => {});
    });
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const turn = () => new Promise((resolve) => setImmediate(resolve));
    const candidates = [{ id: 'a', createdAt: claim, decision: { case: null } as never }];
    let failed: unknown;
    void dedupPort.pickMonthCandidate(candidates).catch((error) => (failed = error));
    await turn();
    // 5 s for the first attempt, 3 s for the second.
    for (const ms of [5_000, 2_999]) {
      t.mock.timers.tick(ms);
      await turn();
      await turn();
    }
    assert.deepStrictEqual([asked, failed], [2, undefined], 'still waiting just before 8 s');
    t.mock.timers.tick(1);
    await turn();
    await turn();
    assert.ok(failed instanceof RemotePortError);
    await assert.rejects(dedupPort.pickMonthCandidate(candidates), (error) => error instanceof RemotePortError && error.kind === 'budget');
    assert.strictEqual(asked, 2);
    // The invocation outlives this test, with its budget used up.
    beginPortInvocation({ fn: 'test' });
  });

  await t.test('the post-extraction call and event group detection stay best-effort', async (t) => {
    t.mock.method(console, 'warn', () => {});
    t.mock.method(console, 'error', () => {});
    const remote = fail();
    let modelCalls = 0;
    const event = { eventName: name, types: [], categories: [], schedules: [], confidenceScore: 0.9 } as unknown as GeminiEventPayload;
    const outcome = await runPostExtractionCall([event], {
      callGemini: (async () => {
        modelCalls++;
        return { text: '{}' };
      }) as never,
      subscriberUserIds: [],
      sourceText: 'Fictional caption',
    });
    assert.strictEqual(outcome.naming, 'failed');
    assert.strictEqual(modelCalls, 0);
    assert.strictEqual(remote.asked(), 1);

    process.env.EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT = '2000-01-01T00:00:00Z';
    await detectGroupsAfterIngestion(firstEventId);
    assert.strictEqual(remote.asked(), 2);
  });
});
