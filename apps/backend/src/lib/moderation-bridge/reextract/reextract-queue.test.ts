import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { eventPosts, events, schedules, scraperActorRuns } from '@festgrid/database';
import { db } from '../../../db/client.js';
import { createReextractFixtures } from '../../extraction/reextract-test-support.js';
import { setVendorRunReaders } from '../../extraction/stored-vendor-post.js';
import { derivePayloadKey, openInput, parseReextractRequest, parseRescrapeMode, parseSlugs, sealInput } from './contract.js';
import { exportPost } from './export.js';
import { applyReextraction, previewReextraction, type ReextractPayload } from './run.js';

// The bridge's reextract queue: export (stored data first), sealed payload, preview and apply. Real Postgres, fake vendors and downloads.

const fx = createReextractFixtures('rxbridge');
let moderatorId: string;
let accountId: string;

test.before(async () => {
  moderatorId = await fx.makeUser();
  accountId = (await fx.makeAccount()).id;
  setVendorRunReaders({
    APIFY: async () => ({ status: 'SUCCEEDED', items: [] }),
    BRIGHTDATA: async () => ({ status: 'SUCCEEDED', items: [] }),
  });
});
test.beforeEach(() => fx.reset());
test.after(async () => {
  setVendorRunReaders();
  await fx.cleanup();
});

const jpeg = async () => Buffer.from('jpeg');
const noScrape = async () => assert.fail('nothing should be scraped');

const item = (name: string, date: string) => ({
  eventName: name,
  types: ['FESTIVAL'],
  categories: ['MUSIC'],
  confidenceScore: 0.9,
  schedules: [{ isMainSchedule: true, eventStartDate: date }],
});

test('the contract: slugs, rescrape mode, and a payload that opens only with the key of its post', () => {
  assert.deepEqual(parseSlugs('ig_p_AB-c~1, x9 ,x9'), ['ig_p_AB-c~1', 'x9']);
  assert.throws(() => parseSlugs('a b'));
  assert.throws(() => parseSlugs(''));
  assert.equal(parseRescrapeMode(undefined), 'auto');
  assert.throws(() => parseRescrapeMode('yes'));
  assert.throws(() => derivePayloadKey('short', 'tag', 'code'));
  const secret = 's'.repeat(32);
  const key = derivePayloadKey(secret, 'tag', 'code');
  const sealed = sealInput({ events: [1] }, key, 'code');
  assert.deepEqual(openInput(sealed, key, 'code'), { events: [1] });
  assert.throws(() => openInput(sealed, derivePayloadKey(secret, 'tag', 'other'), 'code'));
  assert.throws(() => openInput(sealed, key, 'other'));
});

test('the request: each op takes only its own keys, and the payload opens with the key of the export it names', () => {
  const secret = 's'.repeat(32);
  assert.deepEqual(parseReextractRequest('export', JSON.stringify({ slugs: 'a,b' }), secret, 'run-1'), { op: 'export', slugs: ['a', 'b'], rescrape: 'auto' });
  const payload = sealInput({ events: [] }, derivePayloadKey(secret, 'export-1', 'code'), 'code');
  const json = JSON.stringify({ shortcode: 'code', keyTag: 'export-1', payload });
  assert.deepEqual(parseReextractRequest('apply', json, secret, 'run-2'), { op: 'apply', shortcode: 'code', payload: { events: [] } });
  assert.throws(() => parseReextractRequest('export', json, secret, 'run-1'));
  assert.throws(() => parseReextractRequest('export', JSON.stringify({ slugs: ['a'] }), secret, 'run-1'));
  assert.throws(() => parseReextractRequest('export', JSON.stringify({ slugs: 'a' }), undefined, 'run-1'));
  assert.throws(() => parseReextractRequest('validate', JSON.stringify({ shortcode: 'code', keyTag: 'export-2', payload }), secret, 'run-2'));
  assert.throws(() => parseReextractRequest('validate', 'not json', secret, 'run-2'));
  assert.throws(() => parseReextractRequest('validate', undefined, secret, 'run-2'));
});

test('export: live images and a stored caption need no scrape; a caption only the dataset has comes from the dataset', async () => {
  const post = await fx.makePost(accountId, { content: null, imageUrl: fx.freshUrl('c'), additionalImageUrls: [fx.freshUrl('s1')] });
  await db.insert(scraperActorRuns).values({
    vendor: 'APIFY',
    triggerMode: 'SYNC',
    profileId: accountId,
    runId: `run-${post.platformPostId}`,
    status: 'SUCCEEDED',
    rawInput: {},
    rawOutput: [{ shortCode: post.platformPostId, caption: 'Only the dataset has me', displayUrl: fx.freshUrl('c') }],
  });
  const exported = await exportPost(post.id, ['a'], 'auto', { download: jpeg, scrape: noScrape });
  assert.equal(exported.caption, 'Only the dataset has me');
  assert.equal(exported.captionSource, 'run_output');
  assert.equal(exported.rescrape.done, false);
  assert.equal(exported.images.filter((i) => i.jpeg).length, 2);
});

test('export: slides that cannot be downloaded are scraped again, and the stored caption is kept', async () => {
  const post = await fx.makePost(accountId, { imageUrl: fx.expiredUrl('old'), additionalImageUrls: [fx.expiredUrl('old-s')] });
  const download = async (url: string) => {
    if (url === fx.expiredUrl('old') || url === fx.expiredUrl('old-s')) throw new Error('HTTP 403');
    return Buffer.from('jpeg');
  };
  const exported = await exportPost(post.id, ['a'], 'auto', {
    download,
    scrape: async (url) => ({
      content: 'A newer caption',
      postUrl: url,
      publishedAt: '2026-10-01T00:00:00.000Z',
      imageUrl: fx.freshUrl('n'),
      additionalImageUrls: [fx.freshUrl('n1'), fx.freshUrl('n2')],
    }),
  });
  assert.equal(exported.rescrape.result, 'ok');
  assert.ok(exported.rescrape.reasons.includes('SLIDES_NOT_DOWNLOADABLE'));
  assert.equal(exported.captionSource, 'post');
  assert.equal(exported.caption, post.content);
  assert.equal(exported.images.filter((i) => i.jpeg).length, 3);
  assert.equal((await fx.readPost(post.id)).imageUrl, fx.freshUrl('n'), 'the fresh links are saved');
});

test('export: a personal account is neither scraped nor read from datasets; rescrape never is honoured', async () => {
  const account = await fx.makeAccount({ accountType: 'PERSONAL', accountTypeStatus: 'CONFIRMED' });
  const post = await fx.makePost(account.id, { content: null, imageUrl: fx.expiredUrl('p'), additionalImageUrls: [] });
  const exported = await exportPost(post.id, ['a'], 'auto', { download: jpeg, scrape: noScrape });
  assert.equal(exported.rescrape.result, 'refused');
  assert.equal(exported.caption, null);

  const busy = await fx.makePost(accountId, { imageUrl: fx.expiredUrl('busy'), additionalImageUrls: [], extractionCursor: { any: 'cursor' } });
  const inFlight = await exportPost(busy.id, ['a'], 'auto', { download: jpeg, scrape: noScrape });
  assert.equal(inFlight.chainInFlight, true);
  assert.equal(inFlight.rescrape.result, 'refused');

  const other = await fx.makePost(accountId, { imageUrl: fx.expiredUrl('q'), additionalImageUrls: [] });
  const never = await exportPost(other.id, ['a'], 'never', { download: jpeg, scrape: noScrape });
  assert.equal(never.rescrape.result, 'not_needed');
  assert.equal(never.rescrape.done, false);
});

test('preview then apply: an invalid payload writes nothing; a valid one creates the events once and reuses them after', async () => {
  const post = await fx.makePost(accountId, { imageUrl: fx.freshUrl('x'), additionalImageUrls: [] });
  const code = post.platformPostId!;
  const linked = async () => db.select().from(eventPosts).where(eq(eventPosts.postId, post.id));

  const bad = await previewReextraction(code, { events: [{ eventName: 'x' }] } as unknown as ReextractPayload);
  assert.equal(bad.valid, false);
  assert.equal((await linked()).length, 0);

  const payload = {
    events: [
      item(`Bridge Alpha ${fx.suffix}`, '2027-03-05'),
      { ...item(`Bridge Omega ${fx.suffix}`, '2027-04-09'), schedules: [{ isMainSchedule: true, eventStartDate: '2027-04-09', datePrecision: 'month' }] },
    ],
    groupingReason: 'roundup',
    postTitle: 'Two events',
  } as unknown as ReextractPayload;
  const preview = await previewReextraction(code, payload);
  assert.ok(preview.valid, JSON.stringify(preview));
  assert.equal(preview.pairing.items.filter((i) => i.kind === 'new').length, 2);
  assert.equal((await linked()).length, 0, 'a preview writes nothing');

  const applied = await applyReextraction(code, payload, moderatorId);
  assert.ok(applied.applied, JSON.stringify(applied));
  assert.equal(applied.rollback.createdEventIds.length, 2);
  assert.equal((await linked()).length, 2);
  const stored = await db
    .select({ name: events.eventName, precision: schedules.datePrecision, start: schedules.eventStartDate, end: schedules.eventEndDate })
    .from(schedules)
    .innerJoin(events, eq(events.id, schedules.eventId))
    .innerJoin(eventPosts, eq(eventPosts.eventId, events.id))
    .where(eq(eventPosts.postId, post.id));
  const month = stored.find((row) => row.name.startsWith('Bridge Omega'));
  assert.deepEqual([month?.precision, month?.start, month?.end], ['month', '2027-04-01', '2027-04-30'], 'a month item is stored as a whole month');

  const again = await applyReextraction(code, payload, moderatorId);
  assert.ok(again.applied, JSON.stringify(again));
  assert.equal(again.rollback.createdEventIds.length, 0, 'the second apply reuses both');
  assert.equal((await linked()).length, 2);
});
