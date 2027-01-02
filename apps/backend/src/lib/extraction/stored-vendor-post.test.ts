import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { jobs, posts, scraperActorRuns } from '@festgrid/database';
import { readHeldPost } from '@festgrid/domain/jobs';
import type { ReextractRefreshReport } from '@festgrid/domain/posts';
import { db } from '../../db/client.js';
import { reextractRefreshHandler } from './reextract-refresh-handler.js';
import { createReextractFixtures } from './reextract-test-support.js';
import { findStoredVendorPost, parseRunItems, readStoredItem, setVendorRunReaders } from './stored-vendor-post.js';

// Every re-extract reads the stored Apify / Bright Data datasets before it scrapes. Real Postgres, fake vendors, no vendor call.

const fx = createReextractFixtures('stored');
const savedAiFn = process.env.AI_PROCESSOR_FUNCTION_NAME;
let ownerId: string;
let accountId: string;
const datasetReads: string[] = [];

test.before(async () => {
  ownerId = await fx.makeUser();
  accountId = (await fx.makeAccount()).id;
});
test.beforeEach(() => {
  fx.reset();
  datasetReads.length = 0;
  process.env.AI_PROCESSOR_FUNCTION_NAME = 'test-ai-processor-fn';
  setVendorRunReaders({
    APIFY: async (runId) => {
      datasetReads.push(runId);
      return { status: 'SUCCEEDED', items: [] };
    },
    BRIGHTDATA: async (runId) => {
      datasetReads.push(runId);
      return { status: 'SUCCEEDED', items: [] };
    },
  });
});
test.after(async () => {
  setVendorRunReaders();
  if (savedAiFn === undefined) delete process.env.AI_PROCESSOR_FUNCTION_NAME;
  else process.env.AI_PROCESSOR_FUNCTION_NAME = savedAiFn;
  await fx.cleanup();
});

const apifyItem = (shortcode: string, over: Record<string, unknown> = {}) => ({
  shortCode: shortcode,
  url: `https://www.instagram.com/p/${shortcode}/`,
  type: 'Sidecar',
  caption: 'Dataset caption',
  displayUrl: fx.freshUrl('d-cover'),
  childPosts: [{ displayUrl: fx.freshUrl('d-cover') }, { displayUrl: fx.freshUrl('d-s1') }, { displayUrl: fx.freshUrl('d-s2') }],
  ownerUsername: 'someone',
  ...over,
});

/** A post and the run that delivered it; `raw` is what our copy of the run holds. */
async function postWithRun(
  postOverrides: Partial<typeof posts.$inferInsert>,
  raw: (shortcode: string) => unknown,
  vendor: 'APIFY' | 'BRIGHTDATA' = 'APIFY'
) {
  const post = await fx.makePost(accountId, postOverrides);
  const [run] = await db
    .insert(scraperActorRuns)
    .values({
      vendor,
      triggerMode: 'SYNC',
      profileId: accountId,
      runId: `run-${post.platformPostId}`,
      status: 'SUCCEEDED',
      rawInput: {},
      rawOutput: raw(post.platformPostId!),
    })
    .returning();
  await db.update(posts).set({ scraperActorRunId: run.id }).where(eq(posts.id, post.id));
  return { post: await fx.readPost(post.id), run };
}

async function runRefresh(postId: string) {
  const job = await fx.makeJob(postId, ownerId);
  const { ctx } = fx.handlerContext(job);
  const result = await reextractRefreshHandler.run(ctx);
  const row = await fx.readJob(job.id);
  const report = (row.resultData as { refresh?: ReextractRefreshReport } | null)?.refresh;
  await db.update(jobs).set({ status: 'SUCCEEDED' }).where(eq(jobs.id, job.id));
  return { result, report, held: readHeldPost(row.input) };
}

const noScrape = () => {
  fx.fakeAdapter('apify', async () => assert.fail('apify must not be called'));
  fx.fakeAdapter('brightdata', async () => assert.fail('brightdata must not be called'));
};

test('readStoredItem: an Apify item and a Bright Data record of the post are read; another post and an error record are not', () => {
  const apify = readStoredItem('APIFY', apifyItem('ABC'), 'ABC');
  assert.equal(apify?.caption, 'Dataset caption');
  assert.equal(apify?.imageUrl, fx.freshUrl('d-cover'));
  assert.deepEqual(apify?.additionalImageUrls, [fx.freshUrl('d-s1'), fx.freshUrl('d-s2')], 'the cover is not repeated as a slide');

  const bright = readStoredItem('BRIGHTDATA', { url: 'https://www.instagram.com/reel/ABC', description: 'BD caption', photos: ['https://x/1.jpg', 'https://x/2.jpg'] }, 'ABC');
  assert.equal(bright?.caption, 'BD caption');
  assert.deepEqual(bright?.additionalImageUrls, ['https://x/2.jpg']);

  assert.equal(readStoredItem('APIFY', apifyItem('OTHER'), 'ABC'), null);
  assert.equal(readStoredItem('APIFY', { ...apifyItem('ABC'), error: 'not_found' }, 'ABC'), null);
  assert.equal(readStoredItem('BRIGHTDATA', null, 'ABC'), null);
  assert.deepEqual(parseRunItems(JSON.stringify([1])), [1]);
  assert.deepEqual(parseRunItems('not json'), []);
});

test('our stored copy gives the caption and slides, also when it was stored double-encoded; no vendor dataset is read', async () => {
  const { post, run } = await postWithRun({ content: null }, (code) => JSON.stringify([apifyItem('NOPE'), apifyItem(code)]));
  const stored = await findStoredVendorPost({ shortcode: post.platformPostId!, accountId, linkedRunId: run.id });
  assert.equal(stored.caption, 'Dataset caption');
  assert.equal(stored.captionSource, 'run_output');
  assert.equal(stored.items.length, 1);
  assert.deepEqual(datasetReads, []);
});

test('with no stored copy the vendor dataset of the post\'s run is read; a dataset that cannot be read is counted, not thrown', async () => {
  const { post, run } = await postWithRun({ content: null }, () => null, 'BRIGHTDATA');
  setVendorRunReaders({
    BRIGHTDATA: async () => ({
      status: 'SUCCEEDED',
      items: [{ url: post.postUrl, description: 'From the snapshot', photos: [fx.freshUrl('bd-cover')] }],
    }),
  });
  const stored = await findStoredVendorPost({ shortcode: post.platformPostId!, accountId, linkedRunId: run.id });
  assert.equal(stored.caption, 'From the snapshot');
  assert.equal(stored.captionSource, 'brightdata_dataset');

  setVendorRunReaders({
    BRIGHTDATA: async () => {
      throw new Error('gone');
    },
  });
  const gone = await findStoredVendorPost({ shortcode: post.platformPostId!, accountId, linkedRunId: run.id });
  assert.equal(gone.caption, null);
  assert.ok(gone.unreadableDatasets >= 1);
});

test('re-extract: the caption is not on the post and the dataset has it with live images, so nothing is scraped', async () => {
  const { post } = await postWithRun({ content: null, imageUrl: fx.freshUrl('p-cover'), additionalImageUrls: [fx.freshUrl('p-s1'), fx.freshUrl('p-s2')] }, (code) => [apifyItem(code)]);
  noScrape();
  const { result, report, held } = await runRefresh(post.id);
  assert.deepEqual(result, { outcome: 'HANDED_OFF' });
  assert.equal(report?.outcome, 'NOT_NEEDED');
  assert.equal(held?.content, 'Dataset caption');
  assert.equal((await fx.readPost(post.id)).content, null, 'a dataset caption is never written to the post');
});

test('re-extract: the post\'s links expired and the dataset still has live ones, so they are saved and nothing is scraped', async () => {
  const { post } = await postWithRun({ imageUrl: fx.expiredUrl('old-cover'), additionalImageUrls: [fx.expiredUrl('old-s1')] }, (code) => [apifyItem(code)]);
  noScrape();
  const { report } = await runRefresh(post.id);
  assert.equal(report?.outcome, 'NOT_NEEDED');
  assert.equal(report?.saved, true);
  const stored = await fx.readPost(post.id);
  assert.equal(stored.imageUrl, fx.freshUrl('d-cover'));
  assert.deepEqual(stored.additionalImageUrls, [fx.freshUrl('d-s1'), fx.freshUrl('d-s2')]);
});

test('re-extract: only expired slides anywhere, so the post is scraped for slides and the dataset caption is kept', async () => {
  const { post } = await postWithRun(
    { content: null, imageUrl: fx.expiredUrl('old-cover'), additionalImageUrls: [] },
    (code) => [apifyItem(code, { displayUrl: fx.expiredUrl('d-old'), childPosts: [] })]
  );
  fx.fakeAdapter('apify', async (url) => ({
    content: 'A newer vendor caption',
    postUrl: url,
    publishedAt: '2026-10-01T00:00:00.000Z',
    imageUrl: fx.freshUrl('new-cover'),
  }));
  const { report, held } = await runRefresh(post.id);
  assert.deepEqual(fx.calls, ['apify']);
  assert.equal(report?.outcome, 'REFRESHED');
  assert.deepEqual(report?.reasons, ['COVER_EXPIRED']);
  assert.equal(held?.content, 'Dataset caption', 'the scrape is for the images only');
});

test('re-extract: the scrape fails but the dataset has the caption, so the preview goes on with a report', async () => {
  const { post } = await postWithRun({ content: null, imageUrl: fx.expiredUrl('old-cover') }, (code) => [apifyItem(code, { displayUrl: fx.expiredUrl('d-old'), childPosts: [] })]);
  fx.fakeAdapter('apify', async () => {
    throw new Error('down');
  });
  fx.fakeAdapter('brightdata', async () => {
    throw new Error('down');
  });
  const { result, report, held } = await runRefresh(post.id);
  assert.deepEqual(result, { outcome: 'HANDED_OFF' });
  assert.equal(report?.outcome, 'NO_PROVIDER_REACHABLE');
  assert.equal(held?.content, 'Dataset caption');
});
