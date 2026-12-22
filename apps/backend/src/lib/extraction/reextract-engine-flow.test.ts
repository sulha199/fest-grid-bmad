import test from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { apiKeys, eventPosts, events, jobAttempts, jobs, posts, registrationOptions, schedules } from '@festgrid/database';
import { blankExpiredPostCaptions } from '../posts/blank-expired-post-captions.js';
import { REEXTRACT_POST_JOB_TYPE, readHeldPost } from '@festgrid/domain/jobs';
import type { ReextractionPreviewResult } from '@festgrid/domain/posts';
import { db } from '../../db/client.js';
import { invokeJobEngineWorker, setInvokeJobEngineWorker } from '../aws/invoke-job-engine-worker.js';
import { resolveLocationSeam, setResolveLocationSeam } from '../ai-processor/resolve-account-and-locations.js';
import { callGeminiForManualExtractionSeam, setCallGeminiForManualExtractionSeam } from '../ai-processor/process-manual-extraction-job.js';
import { detectAndBlurFacesSeam, setDetectAndBlurFacesSeam } from '../ai-processor/detect-and-blur-faces.js';
import { sweepExpiredEngineJobs } from '../job-engine/sweep-expired-jobs.js';
import { sweepStaleManualExtractionRetention } from './sweep-stale-manual-extraction-jobs.js';
import { runJobEngineJob } from '../job-engine/run-job.js';
import { registerAiProcessorJobHandlers } from '../job-engine/register-ai-processor-job-handlers.js';
import { registerScraperJobHandlers } from '../job-engine/register-scraper-job-handlers.js';
import { applyPostReextraction } from './apply-post-reextraction.js';
import { getReextractPreviewJobStatus } from './reextract-preview-job.js';
import { createReextractFixtures } from './reextract-test-support.js';
import { startPostReextractionPreview } from './start-post-reextraction-preview.js';

// Story 10.6 (AC1, AC6, AC8, AC9; the end-to-end proof) -- a moderator's Re-extract through the ENGINE with fake vendors, a fake Gemini
// and a fake image fetch: start, the refresh in the "Scraper Lambda", the hand-off, the preview in the "AI-processor Lambda", the
// existing status read, and Apply. The two Lambdas are the two halves of the job's handlers, run one after the other from the queue of
// invokes the engine makes. No vendor call, no AWS call.

const fx = createReextractFixtures('flow');
const SCRAPER_FN = 'test-scraper-fn';
const AI_FN = 'test-ai-processor-fn';
const saved = {
  scraper: process.env.SCRAPER_FUNCTION_NAME,
  ai: process.env.AI_PROCESSOR_FUNCTION_NAME,
  blur: process.env.BLUR_FACES_BEFORE_AI,
  invoke: invokeJobEngineWorker,
  gemini: callGeminiForManualExtractionSeam,
  resolve: resolveLocationSeam,
  fetch: globalThis.fetch,
  faceBlurMin: process.env.FACE_BLUR_MIN_REMAINING_TIME_MS,
  detect: detectAndBlurFacesSeam,
};
const keyIds: string[] = [];
const invokes: Array<{ fn: string; jobId: string }> = [];
let moderatorId: string;
let otherModeratorId: string;
let accountId: string;
const geminiRequests: any[] = [];

/** Runs every queued invoke on the half of the job's handlers that Lambda holds, until the queue is empty. */
async function drain(lambdaRemainingMs: () => number = () => 150_000): Promise<void> {
  while (invokes.length > 0) {
    const { fn, jobId } = invokes.shift()!;
    if (fn === SCRAPER_FN) registerScraperJobHandlers();
    else registerAiProcessorJobHandlers();
    await runJobEngineJob(jobId, { getRemainingTimeInMillis: lambdaRemainingMs });
  }
}

test.before(async () => {
  process.env.SCRAPER_FUNCTION_NAME = SCRAPER_FN;
  process.env.AI_PROCESSOR_FUNCTION_NAME = AI_FN;
  process.env.BLUR_FACES_BEFORE_AI = 'false';
  setInvokeJobEngineWorker(async (fn, payload) => {
    invokes.push({ fn, jobId: (payload as { jobId: string }).jobId });
  });
  setResolveLocationSeam(async () => {
    throw new Error('geocoder disabled in test');
  });
  moderatorId = await fx.makeUser('moderator');
  otherModeratorId = await fx.makeUser('moderator');
  accountId = (await fx.makeAccount()).id;
});
test.beforeEach(() => {
  fx.reset();
  invokes.length = 0;
  geminiRequests.length = 0;
});
test.afterEach(() => {
  globalThis.fetch = saved.fetch;
});
test.after(async () => {
  if (keyIds.length) await db.delete(apiKeys).where(inArray(apiKeys.id, keyIds)); // before the users they belong to
  setDetectAndBlurFacesSeam(saved.detect);
  if (saved.faceBlurMin === undefined) delete process.env.FACE_BLUR_MIN_REMAINING_TIME_MS;
  else process.env.FACE_BLUR_MIN_REMAINING_TIME_MS = saved.faceBlurMin;
  setInvokeJobEngineWorker(saved.invoke);
  setCallGeminiForManualExtractionSeam(saved.gemini);
  setResolveLocationSeam(saved.resolve);
  globalThis.fetch = saved.fetch;
  for (const [key, value] of [['SCRAPER_FUNCTION_NAME', saved.scraper], ['AI_PROCESSOR_FUNCTION_NAME', saved.ai], ['BLUR_FACES_BEFORE_AI', saved.blur]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await fx.cleanup();
});

const rawEvent = (name: string, date: string) => ({
  eventName: name,
  types: ['COMPETITION'],
  categories: ['SPORTS_AND_FITNESS'],
  location: 'Flow Hall',
  schedules: [{ isMainSchedule: true, eventStartDate: date, title: 'Race day', location: 'Flow Hall' }],
  confidenceScore: 0.9,
});

function fakeGemini(events: unknown[]) {
  setCallGeminiForManualExtractionSeam(async (req: any) => {
    geminiRequests.push(req);
    return { text: JSON.stringify({ isEvent: true, groupingReason: 'roundup', postTitle: 'A roundup', events }) } as any;
  });
}
function fakeImages(failing: string[] = []) {
  const fetched: string[] = [];
  globalThis.fetch = (async (url: string) => {
    fetched.push(String(url));
    if (failing.includes(String(url))) return { ok: false, status: 403 } as any;
    return { ok: true, headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? 'image/jpeg' : null) }, arrayBuffer: async () => Buffer.from(`img-${fetched.length}`) } as any;
  }) as typeof fetch;
  return fetched;
}

test('Re-extract of a carousel whose links expired: start, refresh (Apify), hand-off, preview reads every slide, the screen\'s read, Apply, all through the engine', async () => {
  const post = await fx.makePost(accountId, {
    content: 'Roundup of the weekend: schedules are on the later slides',
    imageUrl: fx.expiredUrl('e2e-cover'),
    additionalImageUrls: [fx.expiredUrl('e2e-s1'), fx.expiredUrl('e2e-s2')],
    groupingReason: 'single-event',
  });
  const apifyCalls: string[] = [];
  fx.fakeAdapter('apify', async (url) => {
    apifyCalls.push(url);
    return {
      content: 'Vendor caption, never stored',
      postUrl: url,
      publishedAt: '2026-10-01T00:00:00.000Z',
      imageUrl: fx.freshUrl('e2e-cover-new'),
      additionalImageUrls: [fx.freshUrl('e2e-n1'), fx.freshUrl('e2e-n2'), fx.freshUrl('e2e-n3')],
    };
  });
  fx.fakeAdapter('brightdata', async () => assert.fail('Bright Data is the second choice for this type'));
  fakeGemini([rawEvent(`Flow Run ${fx.suffix}`, '2026-12-05'), rawEvent(`Flow Gala ${fx.suffix}`, '2026-12-19')]);
  const fetched = fakeImages();

  // 1. Start: returns the engine job's id at once and invokes the Scraper Lambda only.
  const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('jobId' in started, JSON.stringify(started));
  const jobId = started.jobId;
  const [startedRow] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  assert.equal(startedRow.type, REEXTRACT_POST_JOB_TYPE);
  assert.deepEqual(startedRow.input, { postId: post.id });
  assert.equal(startedRow.ownerUserId, moderatorId);
  assert.deepEqual(invokes, [{ fn: SCRAPER_FN, jobId }]);
  assert.equal((await getReextractPreviewJobStatus(jobId, moderatorId))?.status, 'PENDING');

  // A second click while it is open joins the same job (FR120): no second job, no second invoke.
  const again = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.deepEqual(again, { jobId });
  assert.equal(invokes.length, 1);

  // 2. Both Lambdas' halves run.
  await drain();
  assert.deepEqual(apifyCalls, [post.postUrl], 'one refresh, through the chain');
  assert.equal(fx.calls.includes('brightdata'), false);
  const [done] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  assert.equal(done.status, 'SUCCEEDED');
  assert.equal(done.phase, 'preview');
  assert.ok(done.finishedAt);
  assert.equal(done.workerClaimedAt, null);

  // 3. The preview read by the moderator screen's existing query.
  const status = await getReextractPreviewJobStatus(jobId, moderatorId);
  assert.equal(status?.mode, 'REEXTRACT_PREVIEW');
  assert.equal(status?.status, 'SUCCEEDED');
  const preview = status!.data as ReextractionPreviewResult;
  assert.equal(preview.postStored, true);
  assert.equal(preview.rescraped, true);
  assert.equal(preview.imagesAvailable, 4, 'the refreshed cover and three slides');
  assert.equal(preview.imagesSent, 4, 'BUG-099: every slide is read');
  assert.equal(fetched.length, 4);
  assert.equal(preview.refresh?.outcome, 'REFRESHED');
  assert.deepEqual(preview.events.map((e) => e.eventName).sort(), [`Flow Gala ${fx.suffix}`, `Flow Run ${fx.suffix}`]);
  assert.equal(preview.events.length, 2);

  // 4. posts got the fresh links, never the caption; the job holds no caption anywhere.
  const stored = await fx.readPost(post.id);
  assert.equal(stored.imageUrl, fx.freshUrl('e2e-cover-new'));
  assert.deepEqual(stored.additionalImageUrls, [fx.freshUrl('e2e-n1'), fx.freshUrl('e2e-n2'), fx.freshUrl('e2e-n3')]);
  assert.equal(stored.content, post.content);
  const everything = JSON.stringify([done, await db.select().from(jobAttempts).where(eq(jobAttempts.jobId, jobId))]);
  assert.doesNotMatch(everything, /Roundup of the weekend|Vendor caption/, 'no caption on the job, its result or its attempts');

  // 5. Another moderator cannot read or apply it (owner-scoped, like every manual job).
  assert.equal(await getReextractPreviewJobStatus(jobId, otherModeratorId), null);
  assert.deepEqual(await applyPostReextraction(otherModeratorId, jobId), { errorCode: 'NOT_FOUND', errorMessage: 'Preview not found, or it has not finished.' });

  // 6. Apply from the engine job's result: once, in one transaction; a second call returns the first result.
  const applied = await applyPostReextraction(moderatorId, jobId);
  assert.ok('summary' in applied, JSON.stringify(applied));
  assert.equal(applied.summary.created.length + applied.summary.reused.length, 2);
  assert.equal((await db.select().from(eventPosts).where(eq(eventPosts.postId, post.id))).length >= 2, true, 'the events are linked to the post');
  const [afterApply] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  const result = afterApply.resultData as ReextractionPreviewResult;
  assert.ok(result.applied && result.appliedAt);
  assert.equal(result.extracted, null, 'the kept extraction is cleared once applied');
  assert.equal(result.refresh?.outcome, 'REFRESHED', 'the report survives Apply');
  const second = await applyPostReextraction(moderatorId, jobId);
  assert.deepEqual(second, applied, 'a second Apply returns the first result and writes nothing');
});

test('a job that ended with limits (the refresh was due but could not run) is still a finished, applicable preview', async () => {
  const account = await fx.makeAccount({ accountType: 'PERSONAL', accountTypeStatus: 'CONFIRMED' });
  const post = await fx.makePost(account.id, { imageUrl: fx.freshUrl('lim-c'), additionalImageUrls: [fx.expiredUrl('lim-s')], groupingReason: 'single-event' });
  fx.fakeAdapter('apify', async () => assert.fail('a personal account is never scraped'));
  fx.fakeAdapter('brightdata', async () => assert.fail('a personal account is never scraped'));
  fakeGemini([rawEvent(`Limits Run ${fx.suffix}`, '2026-12-06')]);
  fakeImages([fx.expiredUrl('lim-s')]); // an expired link cannot be fetched

  const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('jobId' in started);
  await drain();

  const [row] = await db.select().from(jobs).where(eq(jobs.id, started.jobId));
  assert.equal(row.status, 'SUCCEEDED_WITH_LIMITS');
  assert.equal(row.reasonCode, 'ACCOUNT_TYPE_NOT_SCRAPED');
  assert.match(row.errorMessage ?? '', /not scraped/);
  const status = await getReextractPreviewJobStatus(started.jobId, moderatorId);
  assert.equal(status?.status, 'SUCCEEDED', 'the screen reads a finished preview');
  assert.equal(status?.errorCode, null);
  assert.equal(status?.errorMessage, null, 'a note about the images is not an error for the screen');
  const preview = status!.data as ReextractionPreviewResult;
  assert.equal(preview.refresh?.outcome, 'NOT_SCRAPED');
  assert.equal(preview.imagesAvailable, 2);
  assert.equal(preview.imagesSent, 1, 'the expired slide could not be read: the shortfall is in the result');
  const applied = await applyPostReextraction(moderatorId, started.jobId);
  assert.ok('summary' in applied, 'a shortfall does not change Apply');
});

test('a failed extraction is a FAILED job the screen reads with the existing error code and message', async () => {
  const post = await fx.makePost(accountId, { imageUrl: fx.freshUrl('f-c'), additionalImageUrls: [] });
  setCallGeminiForManualExtractionSeam(async () => ({ text: 'not json at all' }) as any);
  fakeImages();
  const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('jobId' in started);
  await drain();
  const status = await getReextractPreviewJobStatus(started.jobId, moderatorId);
  assert.deepEqual(
    { status: status?.status, data: status?.data, errorCode: status?.errorCode, errorMessage: status?.errorMessage },
    { status: 'FAILED', data: null, errorCode: 'EXTRACTION_FAILED', errorMessage: 'The extracted content could not be validated.' }
  );
  assert.deepEqual(await applyPostReextraction(moderatorId, started.jobId), { errorCode: 'NOT_FOUND', errorMessage: 'Preview not found, or it has not finished.' });
});

test('a start the engine cannot make (the Lambda cannot be invoked) is EXTRACTION_FAILED with a plain message, and the post is untouched', async () => {
  const post = await fx.makePost(accountId, { imageUrl: fx.freshUrl('x-c'), additionalImageUrls: [] });
  setInvokeJobEngineWorker(async () => {
    throw new Error('AccessDenied for arn:aws:lambda:secret');
  });
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  let result;
  try {
    result = await startPostReextractionPreview(moderatorId, { postId: post.id });
  } finally {
    console.error = original;
    setInvokeJobEngineWorker(async (fn, payload) => void invokes.push({ fn, jobId: (payload as { jobId: string }).jobId }));
  }
  assert.deepEqual(result, { errorCode: 'EXTRACTION_FAILED', errorMessage: 'The job could not be started. Please try again.' });
  const rows = await db.select().from(jobs).where(eq(jobs.inputKey, post.id));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'FAILED');
  assert.equal(rows[0].reasonCode, 'START_FAILED');
  assert.equal((await fx.readPost(post.id)).imageUrl, post.imageUrl);
});

test('a post whose stepped extraction is running is refused before any job exists; an unknown or malformed id is NOT_FOUND', async () => {
  const post = await fx.makePost(accountId);
  await db.update(posts).set({ extractionCursor: { version: 1, placeholder: 'presence only' } as never }).where(eq(posts.id, post.id));
  const refused = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('errorCode' in refused && refused.errorCode === 'CHAIN_IN_FLIGHT');
  assert.equal((await db.select().from(jobs).where(eq(jobs.inputKey, post.id))).length, 0);
  assert.equal(await getReextractPreviewJobStatus('not-a-uuid', moderatorId), null);
  assert.equal(await getReextractPreviewJobStatus('00000000-0000-4000-8000-0000000000dd', moderatorId), null);
});

const CAPTION = `Held caption ${Date.now()}: weekend roundup, the dates are on the later slides`;

/** Every place a caption could leak to: the job row, its attempts, and every log line. Returns what the run printed. */
async function assertCaptionNowhere(jobId: string, printed: string[]): Promise<void> {
  const [row] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  assert.equal(readHeldPost(row.input), null, 'the held post was blanked when the job ended');
  const everything = JSON.stringify([row, await db.select().from(jobAttempts).where(eq(jobAttempts.jobId, jobId))]);
  assert.equal(everything.includes('weekend roundup'), false, 'no caption on the job row, its result, its messages or its attempts');
  assert.equal(printed.some((line) => line.includes('weekend roundup')), false, 'no log line carried the caption');
}

/** Runs `body` while recording everything printed to the console. */
async function recordingLogs<T>(body: () => Promise<T>): Promise<{ value: T; printed: string[] }> {
  const printed: string[] = [];
  const originals = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...args: unknown[]) => void printed.push(args.map(String).join(' '));
  try {
    return { value: await body(), printed };
  } finally {
    [console.log, console.warn, console.error] = originals;
  }
}

test('a stored post with NO stored caption goes through the engine too: the caption is fetched, held between the phases, used, and blanked; Apply works', async () => {
  const post = await fx.makePost(accountId, { content: null, imageUrl: fx.expiredUrl('nc-c'), additionalImageUrls: [fx.expiredUrl('nc-s')], groupingReason: 'single-event' });
  fx.fakeAdapter('apify', async (url) => ({ content: CAPTION, postUrl: url, publishedAt: '2026-10-01T00:00:00.000Z', imageUrl: fx.freshUrl('nc-c2'), additionalImageUrls: [fx.freshUrl('nc-s2')] }));
  fakeGemini([rawEvent(`Held Stored Run ${fx.suffix}`, '2026-12-07')]);
  fakeImages();

  const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('jobId' in started, JSON.stringify(started));
  const { printed } = await recordingLogs(() => drain());

  const [row] = await db.select().from(jobs).where(eq(jobs.id, started.jobId));
  assert.equal(row.status, 'SUCCEEDED');
  const status = await getReextractPreviewJobStatus(started.jobId, moderatorId);
  const preview = status!.data as ReextractionPreviewResult;
  assert.deepEqual([status?.status, preview.postStored, preview.imagesAvailable, preview.imagesSent], ['SUCCEEDED', true, 2, 2]);
  assert.ok(JSON.stringify(geminiRequests[0].contents[0]).includes('weekend roundup'), 'the held caption was what the model read');
  assert.equal((await fx.readPost(post.id)).content, null, 'never written to the post');
  assert.equal((await fx.readPost(post.id)).imageUrl, fx.freshUrl('nc-c2'), 'the fresh links were saved');
  await assertCaptionNowhere(started.jobId, printed);
  const applied = await applyPostReextraction(moderatorId, started.jobId);
  assert.ok('summary' in applied, JSON.stringify(applied));
});

test('Story 12.8a: a post the caption sweep blanked is re-extracted like a post whose caption is not stored; the preview neither crashes nor writes posts.content, and Apply leaves the phone options as they are', async () => {
  const eventName = `Blanked Run ${fx.suffix}`;
  const post = await fx.makePost(accountId, { isExtracted: true, imageUrl: fx.expiredUrl('bl2-c'), additionalImageUrls: [fx.expiredUrl('bl2-s')], groupingReason: 'single-event' });
  const [event] = await db.insert(events).values({ eventName, location: 'Flow Hall' }).returning();
  await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: '2033-02-01', eventEndDate: '2033-02-01' });
  await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });
  await db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', phoneE164: '+6281200000009', source: 'CAPTION' });
  // The event ended more than 30 days before this fixed `now`: the sweep really blanks the stored caption.
  assert.equal(await blankExpiredPostCaptions({ now: new Date('2033-03-11T02:00:00.000Z'), postIds: [post.id] }), 1);
  assert.equal((await fx.readPost(post.id)).content, null);

  fx.fakeAdapter('apify', async (url) => ({ content: `${CAPTION} Hubungi +6281200000008`, postUrl: url, publishedAt: '2026-10-01T00:00:00.000Z', imageUrl: fx.freshUrl('bl2-c2'), additionalImageUrls: [fx.freshUrl('bl2-s2')] }));
  fakeGemini([rawEvent(eventName, '2033-02-01')]);
  fakeImages();
  const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
  assert.ok('jobId' in started, JSON.stringify(started));
  const { printed } = await recordingLogs(() => drain());

  assert.equal((await fx.readJob(started.jobId)).status, 'SUCCEEDED');
  assert.ok(fx.calls.length > 0, 'a blanked post is rescraped: its caption is not stored');
  assert.ok(JSON.stringify(geminiRequests[0].contents[0]).includes('weekend roundup'), 'the held caption was what the model read');
  assert.equal((await fx.readPost(post.id)).content, null, 'the preview never writes the caption back');
  await assertCaptionNowhere(started.jobId, printed);
  const applied = await applyPostReextraction(moderatorId, started.jobId);
  assert.ok('summary' in applied, JSON.stringify(applied));
  assert.equal((await fx.readPost(post.id)).content, null, 'Apply never writes posts.content either');
  const options = await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, event.id));
  assert.deepEqual(options.map((o) => [o.type, o.phoneE164]), [['PHONE', '+6281200000009']], 'no stored caption: the event\'s phone options are left as they are, the number in the held caption is never detected');
  const sameName = await db.select({ id: events.id }).from(events).where(eq(events.eventName, eventName));
  assert.deepEqual(sameName.map((e) => e.id), [event.id], 'Apply reused the seeded event (no new event was created)');
});

test('a URL that is not in the database is an engine job: fetched, previewed with postStored false, nothing saved to posts, the caption blanked', async () => {
  const url = `https://www.instagram.com/p/engineurl${fx.suffix.replace(/\W/g, '')}/`;
  const [key] = await db.insert(apiKeys).values({ userId: moderatorId, provider: 'gemini', keyEncrypted: 'mock-encrypted-key', keyLast4: '1234', isValid: true, invalidAttempts: 0 }).returning();
  keyIds.push(key.id);
  fx.fakeAdapter('apify', async (u) => ({ content: CAPTION, postUrl: u, publishedAt: '2026-10-01T00:00:00.000Z', imageUrl: fx.freshUrl('url-c'), additionalImageUrls: [fx.freshUrl('url-s')], ownerUsername: 'nobody_we_know' }));
  fakeGemini([rawEvent(`Url Run ${fx.suffix}`, '2026-12-08')]);
  fakeImages();

  const started = await startPostReextractionPreview(moderatorId, { url });
  assert.ok('jobId' in started, JSON.stringify(started));
  const { printed } = await recordingLogs(() => drain());

  const status = await getReextractPreviewJobStatus(started.jobId, moderatorId);
  const preview = status!.data as ReextractionPreviewResult;
  assert.deepEqual([status?.status, preview.postStored, preview.rescraped, preview.imagesSent], ['SUCCEEDED', false, true, 2]);
  assert.equal((await db.select().from(posts).where(eq(posts.postUrl, url))).length, 0, 'nothing was stored for a post we do not have');
  await assertCaptionNowhere(started.jobId, printed);
  assert.deepEqual(await applyPostReextraction(moderatorId, started.jobId), { errorCode: 'NOT_STORED', errorMessage: 'Only a post that is stored can be applied.' }, 'a URL preview has nothing to apply to');
});

test('the caption is blanked after a FAILED job and after a job the engine EXPIRED (the sweep is the backstop)', async () => {
  // failure: phase 2 cannot extract
  const failedPost = await fx.makePost(accountId, { content: null, imageUrl: fx.freshUrl('fl-c'), additionalImageUrls: [] });
  fx.fakeAdapter('apify', async (url) => ({ content: CAPTION, postUrl: url, publishedAt: '2026-10-01T00:00:00.000Z', imageUrl: fx.freshUrl('fl-c'), additionalImageUrls: [] }));
  setCallGeminiForManualExtractionSeam(async () => ({ text: 'not json' }) as any);
  fakeImages();
  const started = await startPostReextractionPreview(moderatorId, { postId: failedPost.id });
  assert.ok('jobId' in started);
  const { printed } = await recordingLogs(() => drain());
  assert.equal((await getReextractPreviewJobStatus(started.jobId, moderatorId))?.status, 'FAILED');
  await assertCaptionNowhere(started.jobId, printed);

  // expiry: phase 1 held the post, then nothing ran phase 2 and the job went past its deadline
  const expiredPost = await fx.makePost(accountId, { content: null, imageUrl: fx.freshUrl('ex-c'), additionalImageUrls: [] });
  const job = await fx.makeJob(expiredPost.id, moderatorId, {
    phase: 'preview',
    deadlineAt: new Date(Date.now() - 60_000),
    input: { postId: expiredPost.id, held: { content: CAPTION, postUrl: expiredPost.postUrl, publishedAt: '2026-10-01T00:00:00.000Z' } },
  });
  assert.ok((await sweepExpiredEngineJobs()) >= 1);
  assert.equal((await fx.readJob(job.id)).status, 'EXPIRED');
  await sweepStaleManualExtractionRetention(); // the engine sweep's retention step
  await assertCaptionNowhere(job.id, []);
});

test('Story 10.6 review: phase 2 face blur gets the run\'s real remaining time (blur ON, the type\'s 270 s cap), not the engine\'s 150 s default', async () => {
  process.env.BLUR_FACES_BEFORE_AI = 'true';
  // The blur needs this much time left at EVERY image. 200 s is more than the 150 s default cap could ever offer and less than the type's 270 s.
  process.env.FACE_BLUR_MIN_REMAINING_TIME_MS = '200000';
  const blurred: number[] = [];
  setDetectAndBlurFacesSeam(async (bytes) => {
    blurred.push(bytes.length);
    return { buffer: bytes, faceCount: 0 };
  });
  try {
    const run = async (lambdaRemainingMs: () => number, label: string) => {
      const post = await fx.makePost(accountId, { imageUrl: fx.freshUrl(`bl-${label}-c`), additionalImageUrls: [fx.freshUrl(`bl-${label}-s1`), fx.freshUrl(`bl-${label}-s2`)], groupingReason: 'single-event' });
      fx.fakeAdapter('apify', async () => assert.fail('no refresh is needed'));
      fakeGemini([rawEvent(`Blur ${label} ${fx.suffix}`, '2026-12-09')]);
      fakeImages();
      blurred.length = 0;
      const started = await startPostReextractionPreview(moderatorId, { postId: post.id });
      assert.ok('jobId' in started);
      await drain(lambdaRemainingMs);
      const status = await getReextractPreviewJobStatus(started.jobId, moderatorId);
      assert.equal(status?.status, 'SUCCEEDED');
      return { preview: status!.data as ReextractionPreviewResult, blurCalls: blurred.length };
    };

    // A realistic Lambda: 300 s timeout, a few seconds already used. The type's cap (270 s) is what the handler is given.
    const startedAt = Date.now();
    const real = await run(() => 295_000 - (Date.now() - startedAt), 'real');
    assert.equal(real.preview.imagesSent, 3, 'every image was blurred and read');
    assert.equal(real.blurCalls, 3);

    // The control: a Lambda with only 150 s left (what the old per-run cap allowed) cannot blur: every image fails closed.
    const short = await run(() => 150_000, 'short');
    assert.equal(short.preview.imagesSent, 0, 'with under 200 s left every blur fails closed and the preview is text-only');
    assert.equal(short.blurCalls, 0);
  } finally {
    process.env.BLUR_FACES_BEFORE_AI = 'false';
  }
});
