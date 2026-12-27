import test from 'node:test';
import assert from 'node:assert/strict';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { inArray } from 'drizzle-orm';
import * as dbSchema from '@festgrid/database';
import { eventPosts, events, posts, schedules } from '@festgrid/database';
import { loadBackendEnv } from '../../env.js';
import { db } from '../../db/client.js';
import { createReextractFixtures } from '../extraction/reextract-test-support.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { blankExpiredPostCaptions } from './blank-expired-post-captions.js';

// Story 12.8a (AC 1, 3, 6, 7, 8) -- the caption blank on the local database, with a fixed `now`. Fictional captions only.
// now = 2033-03-11T02:00Z; with no resolved zone the 30-day cutoff date is 2033-02-09: an event that ended 02-09 is kept, one that ended 02-08 is past.
assertLocalDatabase();

const NOW = new Date('2033-03-11T02:00:00.000Z');
const CAPTION = 'Fictional caption for the blank sweep test';
const fx = createReextractFixtures('blank');
let accountId: string;
const eventIds: string[] = [];

test.before(async () => {
  accountId = (await fx.makeAccount()).id;
});
test.after(async () => {
  await fx.cleanup(); // removes the posts, their links and the events linked to them
  if (eventIds.length) await db.delete(events).where(inArray(events.id, eventIds));
});

async function makeEvent(
  spec: { start: string; end: string | null } | null,
  over: Partial<typeof events.$inferInsert> = {},
  zone: Pick<typeof schedules.$inferInsert, 'timezone' | 'timezoneStatus'> = {}
) {
  const [row] = await db.insert(events).values({ eventName: `Blank ${fx.suffix}`, location: 'Nowhere', ...over }).returning();
  eventIds.push(row.id);
  if (spec) await db.insert(schedules).values({ eventId: row.id, isMainSchedule: true, eventStartDate: spec.start, eventEndDate: spec.end, ...zone });
  return row;
}
const PAST = { start: '2033-02-08', end: '2033-02-08' };
const INSIDE = { start: '2033-02-09', end: '2033-02-09' };
async function makePost(links: Array<{ id: string }>, over: Partial<typeof posts.$inferInsert> = {}) {
  const post = await fx.makePost(accountId, { content: CAPTION, isExtracted: true, ...over });
  for (const [i, event] of links.entries()) await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: i });
  return post;
}
const contentOf = async (id: string) => (await fx.readPost(id)).content;
const run = (postIds: string[], extra: Parameters<typeof blankExpiredPostCaptions>[0] = {}) => blankExpiredPostCaptions({ now: NOW, postIds, ...extra });

test('one event past 30 days is blanked to null (never an empty string); one ended exactly 30 days before is kept', async () => {
  const past = await makePost([await makeEvent(PAST)]);
  const inside = await makePost([await makeEvent(INSIDE)]);
  assert.equal(await run([past.id, inside.id]), 1);
  assert.equal(await contentOf(past.id), null);
  assert.equal(await contentOf(inside.id), CAPTION);
});

// At NOW the date in America/Los_Angeles is still 2033-03-10 (PST, 18:00), one day behind UTC, so a RESOLVED schedule there has cutoff date 2033-02-08.
test("a resolved schedule is judged in its own zone: the cutoff day is kept, one day earlier is blanked; an unresolved zone falls back to UTC", async () => {
  const LA = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' } as const;
  const onCutoff = await makePost([await makeEvent(PAST, {}, LA)]); // ended 02-08: past in UTC, but inside the window in its own zone
  const dayBefore = await makePost([await makeEvent({ start: '2033-02-07', end: '2033-02-07' }, {}, LA)]);
  const unresolved = await makePost([await makeEvent(PAST, {}, { timezone: 'America/Los_Angeles', timezoneStatus: 'NEEDS_CLARIFICATION' })]);
  assert.equal(await run([onCutoff.id, dayBefore.id, unresolved.id]), 2);
  assert.equal(await contentOf(onCutoff.id), CAPTION);
  assert.equal(await contentOf(dayBefore.id), null);
  assert.equal(await contentOf(unresolved.id), null);
});

test('several events: untouched while any is inside the window, blanked when all are past', async () => {
  const mixed = await makePost([await makeEvent(PAST), await makeEvent(INSIDE)]);
  const bothPast = await makePost([await makeEvent(PAST), await makeEvent({ start: '2033-01-01', end: null })]);
  assert.equal(await run([mixed.id, bothPast.id]), 1);
  assert.equal(await contentOf(mixed.id), CAPTION);
  assert.equal(await contentOf(bothPast.id), null);
});

test('soft-deleted events count as linked: past ones count as past, one inside the window still protects the caption', async () => {
  const deletedAt = new Date('2033-03-01T00:00:00Z');
  const pastDeleted = await makePost([await makeEvent(PAST, { deletedAt })]);
  const protectedByDeleted = await makePost([await makeEvent(PAST), await makeEvent(INSIDE, { deletedAt })]);
  assert.equal(await run([pastDeleted.id, protectedByDeleted.id]), 1);
  assert.equal(await contentOf(pastDeleted.id), null);
  assert.equal(await contentOf(protectedByDeleted.id), CAPTION);
});

test('no linked event, an event with no schedule row (also next to a past one), and an already-null caption are untouched and not counted', async () => {
  const noEvent = await makePost([]);
  const noSchedule = await makePost([await makeEvent(null)]);
  const noScheduleAndPast = await makePost([await makeEvent(PAST), await makeEvent(null)]);
  const curator = await makePost([await makeEvent(PAST)], { content: null });
  assert.equal(await run([noEvent.id, noSchedule.id, noScheduleAndPast.id, curator.id]), 0);
  assert.equal(await contentOf(noEvent.id), CAPTION);
  assert.equal(await contentOf(noSchedule.id), CAPTION);
  assert.equal(await contentOf(noScheduleAndPast.id), CAPTION);
  assert.equal(await contentOf(curator.id), null);
});

test('a running extraction, a post not yet extracted and an empty caption are untouched; the empty caption stays an empty string', async () => {
  const running = await makePost([await makeEvent(PAST)], { extractionCursor: { step: 1 } as never });
  const notExtracted = await makePost([await makeEvent(PAST)], { isExtracted: false });
  const empty = await makePost([await makeEvent(PAST)], { content: '' });
  assert.equal(await run([running.id, notExtracted.id, empty.id]), 0);
  assert.equal(await contentOf(running.id), CAPTION);
  assert.equal(await contentOf(notExtracted.id), CAPTION);
  assert.equal(await contentOf(empty.id), '');
});

test('idempotent: a second run finds nothing', async () => {
  const post = await makePost([await makeEvent(PAST)]);
  assert.equal(await run([post.id]), 1);
  assert.equal(await run([post.id]), 0);
  assert.equal(await run([]), 0, 'an empty postIds list blanks nothing');
});

test('the cap: a run blanks at most batches x statement size, ordered by id, and the next run continues', async () => {
  const event = await makeEvent(PAST);
  const made = [];
  for (let i = 0; i < 5; i++) made.push(await makePost([event]));
  const ids = made.map((p) => p.id);
  assert.equal(await run(ids, { maxPerStatement: 2, maxBatches: 2 }), 4);
  const left = [];
  for (const id of ids) if ((await contentOf(id)) !== null) left.push(id);
  assert.deepEqual(left, [...ids].sort().slice(-1));
  assert.equal(await run(ids, { maxPerStatement: 2, maxBatches: 2 }), 1);
});

test('a race: a post whose link to a live event is being inserted (not yet committed) by another connection is skipped by its row lock, and stays protected after the commit', async () => {
  const past = await makeEvent(PAST);
  const live = await makeEvent({ start: '2033-06-01', end: '2033-06-02' });
  const post = await makePost([past]);
  const second = postgres(loadBackendEnv().databaseUrl as string, { max: 1, prepare: false });
  const secondDb = drizzle(second, { schema: dbSchema });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let linked!: () => void;
  const linkedFlag = new Promise<void>((resolve) => (linked = resolve));
  const writer = secondDb.transaction(async (tx) => {
    await tx.insert(eventPosts).values({ eventId: live.id, postId: post.id, extractionOrdinal: 9 });
    linked();
    await gate;
  });
  await linkedFlag;
  const blankedWhileOpen = await run([post.id]); // the uncommitted link holds a share lock on the post: skipped
  release();
  await writer;
  const blankedAfter = await run([post.id]); // committed: the live event protects the caption (a real predicate hit now, not just the lock)
  await second.end();
  assert.equal(blankedWhileOpen, 0);
  assert.equal(blankedAfter, 0);
  assert.equal(await contentOf(post.id), CAPTION);
});

test('overlapping sweeps take different rows: two concurrent runs blank every post exactly once between them', async () => {
  const event = await makeEvent(PAST);
  const made = [];
  for (let i = 0; i < 6; i++) made.push(await makePost([event]));
  const ids = made.map((p) => p.id);
  const [a, b] = await Promise.all([run(ids, { maxPerStatement: 2, maxBatches: 3 }), run(ids, { maxPerStatement: 2, maxBatches: 3 })]);
  assert.equal(a + b, 6, 'each post is counted by exactly one of the two runs');
  for (const id of ids) assert.equal(await contentOf(id), null);
  assert.equal(await run(ids), 0);
});

test('a log scan: the step and the sweep line carry no caption text and no post id', async () => {
  const post = await makePost([await makeEvent(PAST)]);
  const printed: string[] = [];
  const originals = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...args: unknown[]) => void printed.push(args.map(String).join(' '));
  try {
    const { runJobEngineSweep, defaultSteps } = await import('../job-engine/run-job-engine-sweep.js');
    const noop = async () => 0;
    await runJobEngineSweep({
      ...defaultSteps,
      expireJobs: noop, expireQueuedJobs: noop, settleFollowers: noop, readmitWaitingJobs: noop, promoteQueuedJobs: noop,
      reinvokeStranded: noop, collectLateResults: noop, deleteExpiredRegistrationPhones: noop, healDisplayFlags: noop, recomputeHighlights: noop, compactCatalogue: noop,
      retention: async () => {}, announceEnded: noop,
      blankExpiredPostCaptions: () => blankExpiredPostCaptions({ now: NOW, postIds: [post.id] }),
    });
  } finally {
    [console.log, console.warn, console.error] = originals as [typeof console.log, typeof console.warn, typeof console.error];
  }
  assert.deepEqual(printed, ['[job-engine-sweep] blanked 1 post caption(s) past their retention']);
  assert.ok(!printed.join('\n').includes(CAPTION) && !printed.join('\n').includes(post.id));
  assert.equal(await contentOf(post.id), null);
});

test('a rescrape of a blanked post does not put the caption back (finishExistingPost patches image and video links only)', async () => {
  const post = await makePost([await makeEvent(PAST)]);
  assert.equal(await run([post.id]), 1);
  const { persistScrapedPost } = await import('./persist-scraped-post.js');
  const row = await fx.readPost(post.id);
  const result = await persistScrapedPost({
    accountId,
    platform: 'instagram',
    content: 'A rescraped fictional caption',
    postUrl: row.postUrl,
    publishedAt: row.publishedAt.toISOString(),
    imageUrl: fx.freshUrl('rescrape'),
  });
  assert.equal(result.alreadyExisted, true);
  assert.equal(await contentOf(post.id), null);
});
