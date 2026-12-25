import test from 'node:test';
import * as assert from 'node:assert';
import { eq, like, sql } from 'drizzle-orm';
import { posts, scraperActorRuns, scraperBatchRuns, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../../db/client.js';
import { setGetQueueDepth } from '../aws/poll-and-drain-queue.js';
import { readDailyScrapeState } from './daily-rebuild-gate.js';

// Story 15.11 AC 4 (AD-67 rule 2): the wait rule on the real test database, `now` pinned in a far-future year so no real row interferes.
const NOW = new Date('2037-06-15T04:40:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const PREFIX = 'gate-15-11-';

test('readDailyScrapeState (Story 15.11)', async (t) => {
  const originalUrl = process.env.DATA_INGESTION_QUEUE_URL;
  const realError = console.error;
  const realLog = console.log;
  const errors: string[] = [];
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(' ')); };
  console.log = () => {};
  const farFuture = sql`started_at >= '2037-01-01'`;
  const clean = async () => {
    await db.execute(sql`DELETE FROM scraper_actor_runs WHERE ${farFuture}`);
    await db.execute(sql`DELETE FROM scraper_batch_runs WHERE ${farFuture}`);
    await db.delete(posts).where(like(posts.postUrl, `${PREFIX}%`));
    await db.delete(socialMediaAccountProfiles).where(like(socialMediaAccountProfiles.accountId, `${PREFIX}%`));
  };
  await clean();
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `${PREFIX}profile`, platform: 'instagram', username: `${PREFIX}user`, displayName: 'Gate test' }).returning();
  t.after(async () => {
    await clean();
    console.error = realError;
    console.log = realLog;
    if (originalUrl === undefined) delete process.env.DATA_INGESTION_QUEUE_URL; else process.env.DATA_INGESTION_QUEUE_URL = originalUrl;
    setGetQueueDepth(async () => Number.NaN);
  });
  process.env.DATA_INGESTION_QUEUE_URL = 'https://sqs.test/queue';
  let depth: () => Promise<number> = async () => 0;
  setGetQueueDepth(() => depth());

  const waiting = async (now = NOW) => (await readDailyScrapeState({ now })).waitingFor;
  const batch = (startedAt: Date, completedAt: Date | null) => db.insert(scraperBatchRuns).values({ startedAt, completedAt }).returning();
  const actorRun = (status: 'PENDING' | 'SUCCEEDED', startedAt: Date) => db.insert(scraperActorRuns).values({
    vendor: 'APIFY', triggerMode: 'ASYNC', profileId: profile.id, runId: `${PREFIX}${Math.random()}`, status, rawInput: {}, startedAt,
  });
  const post = (name: string, values: { queuedHoursAgo: number | null; isExtracted: boolean }) => db.insert(posts).values({
    accountId: profile.id, platform: 'instagram', postUrl: `${PREFIX}${name}`, publishedAt: hoursAgo(30), isExtracted: values.isExtracted,
    queuedForExtractionAt: values.queuedHoursAgo === null ? null : hoursAgo(values.queuedHoursAgo),
  });

  await t.test('(a) no batch row today holds; one started yesterday does not count', async () => {
    assert.deepStrictEqual(await waiting(), ['batch']);
    await batch(new Date('2037-06-14T23:59:00Z'), new Date('2037-06-15T00:30:00Z'));
    assert.deepStrictEqual(await waiting(), ['batch']);
  });

  await t.test('(a) the latest batch row of today with completed_at null holds; completed clears it', async () => {
    const [row] = await batch(new Date('2037-06-15T03:15:00Z'), null);
    assert.deepStrictEqual(await waiting(), ['batch']);
    await db.update(scraperBatchRuns).set({ completedAt: new Date('2037-06-15T03:40:00Z') }).where(eq(scraperBatchRuns.id, row.id));
    assert.deepStrictEqual(await waiting(), []);
  });

  await t.test('(b) a PENDING actor run started at or after the batch holds; SUCCEEDED and an older PENDING do not', async () => {
    await actorRun('SUCCEEDED', new Date('2037-06-15T03:20:00Z'));
    await actorRun('PENDING', new Date('2037-06-15T03:00:00Z'));
    assert.deepStrictEqual(await waiting(), []);
    await actorRun('PENDING', new Date('2037-06-15T03:15:00Z'));
    assert.deepStrictEqual(await waiting(), ['actorRuns']);
    await db.execute(sql`DELETE FROM scraper_actor_runs WHERE ${farFuture}`);
    assert.deepStrictEqual(await waiting(), []);
  });

  await t.test('(c) a post claimed 23 h ago and not extracted holds; extracted, 25 h ago and a released claim do not', async () => {
    await post('extracted', { queuedHoursAgo: 23, isExtracted: true });
    await post('old', { queuedHoursAgo: 25, isExtracted: false });
    await post('released', { queuedHoursAgo: null, isExtracted: false });
    assert.deepStrictEqual(await waiting(), []);
    await post('open', { queuedHoursAgo: 23, isExtracted: false });
    assert.deepStrictEqual(await waiting(), ['extraction']);
    await db.delete(posts).where(like(posts.postUrl, `${PREFIX}%`));
  });

  await t.test('(d) queue depth 3 holds, 0 does not; a throwing call, NaN and a missing URL hold, logged by name', async () => {
    depth = async () => 3;
    assert.deepStrictEqual(await waiting(), ['ingestionQueue']);
    depth = async () => 0;
    assert.deepStrictEqual(await waiting(), []);
    errors.length = 0;
    depth = async () => { throw new TypeError('secret text'); };
    assert.deepStrictEqual(await waiting(), ['ingestionQueue']);
    depth = async () => Number.NaN;
    assert.deepStrictEqual(await waiting(), ['ingestionQueue']);
    delete process.env.DATA_INGESTION_QUEUE_URL;
    depth = async () => 0;
    assert.deepStrictEqual(await waiting(), ['ingestionQueue']);
    process.env.DATA_INGESTION_QUEUE_URL = 'https://sqs.test/queue';
    assert.ok(errors.length === 3 && errors.every((e) => e.includes('discovery_rebuild_gate_queue_unreadable')));
    assert.ok(!errors.join(' ').includes('secret text'), 'the error text is never logged');
  });

  await t.test('several conditions hold together', async () => {
    await db.execute(sql`DELETE FROM scraper_batch_runs WHERE ${farFuture}`);
    depth = async () => 1;
    assert.deepStrictEqual(await waiting(), ['batch', 'ingestionQueue']);
  });
});
