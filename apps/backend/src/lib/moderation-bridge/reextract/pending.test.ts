import test from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { eventPosts, extractionAuditLogs, posts } from '@festgrid/database';
import { db } from '../../../db/client.js';
import { createReextractFixtures } from '../../extraction/reextract-test-support.js';
import { writeExtractionAuditLog } from '../../ai-processor/write-extraction-audit-log.js';
import { parseReextractRequest } from './contract.js';
import { CLAUDE_REREAD_MODEL, findPendingRereads, recordClaudeReread } from './pending.js';
import { applyReextraction, dismissReread, type ReextractPayload } from './run.js';

// The posts waiting for a Claude re-read, and how one leaves the queue. Real Postgres; no vendor and no model call.

const fx = createReextractFixtures('rxpending');
let moderatorId: string;
let accountId: string;

test.before(async () => {
  moderatorId = await fx.makeUser();
  accountId = (await fx.makeAccount()).id;
});
test.beforeEach(() => fx.reset());
test.after(() => fx.cleanup());

// The queue looks at a 14 day window behind `now`, so a `now` far in the future keeps every other row of the shared database out of it.
const NOW = new Date('2090-05-20T12:00:00.000Z');
const HOUR = 3600_000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);
const stuckValues = (hours: number) => ({
  createdAt: ago(hours),
  isExtracted: false,
  extractionFailureReason: 'truncated',
  extractionAttempts: 3,
  extractionFirstFailureAt: ago(hours),
});
const audit = (postId: string, minEventCount: number | null, actualEventCount: number, geminiModel = 'made-up-model') =>
  writeExtractionAuditLog({
    postId,
    geminiModel,
    isEvent: true,
    hasFaceImage: null,
    faceImageCount: null,
    minEventCount,
    actualEventCount,
    groupingReason: 'roundup',
    eventsCompleteness: [],
    aiImageInput: 'original_mode_off',
  });
/** The queue's entries among `ids` (the fixtures of earlier cases stay until the end of the file). */
const listed = async (...ids: string[]) =>
  (await findPendingRereads({ limit: 50, now: NOW })).filter((e) => ids.length === 0 || ids.includes(e.postId)).map((e) => [e.postId, e.reason]);

test('lists stranded cut-off posts and over-limit posts, newest first, and nothing else', async () => {
  const stuck = await fx.makePost(accountId, stuckValues(2));
  const over = await fx.makePost(accountId, { createdAt: ago(3), isExtracted: true, extractedEventCount: 10 });
  await audit(over.id, 30, 10);
  const deadImages = await fx.makePost(accountId, { ...stuckValues(3.5), extractionFailureReason: 'image_expired' });

  // Excluded: older than the window, a retry still due, another give-up reason, a chain in flight, everything kept, within the limit.
  await fx.makePost(accountId, stuckValues(15 * 24));
  await fx.makePost(accountId, { ...stuckValues(4), extractionNextAttemptAt: ago(1) });
  await fx.makePost(accountId, { ...stuckValues(4), extractionFailureReason: 'blocked' });
  await fx.makePost(accountId, { ...stuckValues(4), extractionCursor: { any: 'cursor' } });
  const complete = await fx.makePost(accountId, { createdAt: ago(5), isExtracted: true, extractedEventCount: 30 });
  await audit(complete.id, 30, 30);
  const small = await fx.makePost(accountId, { createdAt: ago(5), isExtracted: true, extractedEventCount: 4 });
  await audit(small.id, 6, 4);

  assert.deepEqual(await listed(), [
    [stuck.id, 'stuck'],
    [over.id, 'over_limit'],
    [deadImages.id, 'dead_images'],
  ]);
  const [first, second] = await findPendingRereads({ limit: 50, now: NOW });
  assert.equal(first.claimedEvents, null);
  assert.deepEqual([second.claimedEvents, second.extractedEvents], [30, 10]);
  assert.equal((await findPendingRereads({ limit: 1, now: NOW })).length, 1);
});

test('a re-read takes the post out of the queue and finishes a stranded one', async () => {
  const curator = await fx.makeAccount({ accountType: 'CURATOR_GUIDE' });
  const stuck = await fx.makePost(curator.id, stuckValues(2));
  const over = await fx.makePost(accountId, { createdAt: ago(3), isExtracted: true, extractedEventCount: 10 });
  await audit(over.id, 30, 10);

  await recordClaudeReread(await fx.readPost(stuck.id), { eventCount: 2, groupingReason: 'roundup' });
  await recordClaudeReread(await fx.readPost(over.id), { eventCount: 24 });

  assert.deepEqual(await listed(stuck.id, over.id), []);
  const row = await fx.readPost(stuck.id);
  assert.deepEqual([row.isExtracted, row.extractionFailureReason, row.extractionAttempts, row.content], [true, null, 0, null]);
  const markers = await db.select().from(extractionAuditLogs).where(inArray(extractionAuditLogs.postId, [stuck.id, over.id]));
  assert.equal(markers.filter((m) => m.geminiModel === CLAUDE_REREAD_MODEL).length, 2);
});

test('no event and unreadable slides: validate writes nothing; apply marks, and only no_events finishes the post', async () => {
  const none = await fx.makePost(accountId, stuckValues(2));
  const dark = await fx.makePost(accountId, stuckValues(3));
  const payload = (outcome: string) => ({ events: [], outcome }) as unknown as ReextractPayload;

  const checked = await dismissReread(none.platformPostId!, payload('no_events'), { write: false });
  assert.ok(checked.valid);
  assert.equal((await listed(none.id, dark.id)).length, 2);
  assert.equal((await dismissReread(none.platformPostId!, payload('other'), { write: true })).valid, false);
  assert.equal(
    (await dismissReread(none.platformPostId!, { events: [{}], outcome: 'no_events' } as unknown as ReextractPayload, { write: true })).valid,
    false
  );

  await dismissReread(none.platformPostId!, payload('no_events'), { write: true });
  await dismissReread(dark.platformPostId!, payload('unreadable'), { write: true });

  assert.deepEqual(await listed(none.id, dark.id), []);
  assert.deepEqual([(await fx.readPost(none.id)).isExtracted, (await fx.readPost(none.id)).extractedEventCount], [true, 0]);
  const unread = await fx.readPost(dark.id);
  assert.deepEqual([unread.isExtracted, unread.extractionFailureReason], [false, 'truncated']);
});

test('applying a payload to a stranded post writes its events, marks it extracted and takes it off the queue', async () => {
  const post = await fx.makePost(accountId, { ...stuckValues(2), content: 'Two events in one caption' });
  const item = (name: string, date: string) => ({
    eventName: `${name} ${fx.suffix}`,
    types: ['FESTIVAL'],
    categories: ['MUSIC'],
    confidenceScore: 0.9,
    schedules: [{ isMainSchedule: true, eventStartDate: date }],
  });
  const payload = {
    events: [item('Pending Alpha', '2091-03-05'), item('Pending Beta', '2091-04-09')],
    groupingReason: 'roundup',
    postTitle: 'Two events',
  } as unknown as ReextractPayload;

  const applied = await applyReextraction(post.platformPostId!, payload, moderatorId);

  assert.ok(applied.applied, JSON.stringify(applied));
  assert.equal((await db.select().from(eventPosts).where(eq(eventPosts.postId, post.id))).length, 2);
  const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
  assert.deepEqual([row.isExtracted, row.extractedEventCount, row.extractionFailureReason], [true, 2, null]);
  assert.deepEqual(await listed(post.id), []);
});

test('the export request takes slugs or pending, not both', () => {
  const secret = 's'.repeat(32);
  assert.deepEqual(parseReextractRequest('export', JSON.stringify({ pending: '3' }), secret, 'run-1'), { op: 'export', slugs: [], pending: 3, rescrape: 'auto' });
  for (const bad of [{ pending: '0' }, { pending: '6' }, { pending: 'x' }, { pending: '1', slugs: 'a' }, {}]) {
    assert.throws(() => parseReextractRequest('export', JSON.stringify(bad), secret, 'run-1'), JSON.stringify(bad));
  }
});

test('the run can leave ids out, and a post no preview could find is not listed', async () => {
  const first = await fx.makePost(accountId, stuckValues(1));
  const second = await fx.makePost(accountId, stuckValues(2));
  const nameless = await fx.makePost(accountId, { ...stuckValues(3), platformPostId: null });

  const excluded = (await findPendingRereads({ limit: 50, now: NOW, exclude: [first.id] })).map((e) => e.postId);

  assert.ok(!excluded.includes(first.id));
  assert.ok(excluded.includes(second.id));
  assert.deepEqual(await listed(nameless.id), []);
  const secret = 's'.repeat(32);
  const ids = `${first.id},${second.id}`;
  assert.deepEqual(parseReextractRequest('export', JSON.stringify({ pending: '2', exclude: ids }), secret, 'run-1'), {
    op: 'export',
    slugs: [],
    pending: 2,
    exclude: [first.id, second.id],
    rescrape: 'auto',
  });
  for (const bad of [{ pending: '2', exclude: 'x' }, { slugs: 'a', exclude: ids }, { pending: '2', exclude: '' }]) {
    assert.throws(() => parseReextractRequest('export', JSON.stringify(bad), secret, 'run-1'), JSON.stringify(bad));
  }
});

test('a post an extraction job holds is neither finished nor taken off the queue', async () => {
  const held = await fx.makePost(accountId, { ...stuckValues(2), queuedForExtractionAt: new Date() });

  const dismissed = await dismissReread(held.platformPostId!, { events: [], outcome: 'no_events' } as unknown as ReextractPayload, { write: true });

  assert.ok(dismissed.valid && !dismissed.applied);
  assert.equal((await fx.readPost(held.id)).isExtracted, false);
  assert.equal((await db.select().from(extractionAuditLogs).where(eq(extractionAuditLogs.postId, held.id))).length, 0);
});

