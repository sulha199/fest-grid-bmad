import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { events, posts, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly } from './event-groups-poc-db.js';
import { boundaryPairs, formatGaps, gapPairs, readSeriesEvents, type SeriesEvent } from './measure-event-group-series-gaps.js';

// Epic 13 local POC, step 3: fictional names; only the fixture rows are asserted.
assertLocalDatabase();

function fake(id: string, over: Partial<SeriesEvent>): SeriesEvent {
  return { id, name: id, key: 'zorbel fair', stub: false, postId: `post-${id}`, accountId: 'a', url: null, createdAt: new Date('2090-01-01'), start: '2090-01-01', place: null, ...over };
}

test('one account takes consecutive dates of one key; across accounts takes neighbours of different accounts', () => {
  const list = [
    fake('1', { start: '2090-01-01' }),
    fake('2', { start: '2090-01-01', postId: 'post-1' }),
    fake('3', { start: '2090-05-01' }),
    fake('4', { start: '2090-05-31', accountId: 'b' }),
    fake('5', { start: null }),
    fake('6', { key: '' }),
    fake('7', { accountId: null }),
  ];
  assert.deepStrictEqual(gapPairs(list, 'account').map((p) => p.gap), [0, 120]);
  assert.deepStrictEqual(gapPairs(list, 'cross').map((p) => [p.earlier.id, p.later.id, p.gap]), [['3', '4', 30]]);
  assert.strictEqual(formatGaps('t', gapPairs(list, 'account')), 't: pairs 2 | 0-7: 1, 8-30: 0, 31-60: 0, 61-120: 1, >120: 0 | same day 1 (same post 1)');
  assert.deepStrictEqual(boundaryPairs(gapPairs(list, 'account'), 120).map((p) => p.gap), [120]);
});

test('reads the first day-precision event date, the key, the stub flag and the account of the primary post', async () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `acc-e13g-${suffix}`, platform: 'instagram', username: `e13g_${suffix}`, displayName: 'Fixture' })
    .returning({ id: socialMediaAccountProfiles.id });
  const url = `https://example.test/p/e13g-${suffix}`;
  const [post] = await db.insert(posts).values({ accountId: account.id, platform: 'instagram', postUrl: url, publishedAt: new Date('2090-01-01') }).returning({ id: posts.id });
  const ids: string[] = [];
  try {
    for (const [i, def] of [{ core: 'Zorbel Fair 2090 di Fixture Hall', deleted: false }, { core: null, deleted: false }, { core: null, deleted: true }].entries()) {
      const [row] = await db
        .insert(events)
        .values({ eventName: 'Quillon Talk Vol. 2', coreEventName: def.core, location: 'Fixture place', postId: post.id, extractionOrdinal: i, deletedAt: def.deleted ? new Date() : null })
        .returning({ id: events.id });
      ids.push(row.id);
    }
    await db.insert(schedules).values([
      { eventId: ids[0], eventStartDate: '2090-02-01', stage: 'registration', isMainSchedule: false },
      { eventId: ids[0], eventStartDate: '2090-03-05', location: 'Fixture hall', isMainSchedule: true },
      { eventId: ids[0], eventStartDate: '2090-03-01', datePrecision: 'month', isMainSchedule: false },
    ]);
    const all = await openReadOnly(process.env.DATABASE_URL!, (executor) => readSeriesEvents(executor));
    const mine = new Map(all.filter((e) => ids.includes(e.id)).map((e) => [e.id, e]));
    assert.strictEqual(mine.size, 2);
    assert.deepStrictEqual(
      [mine.get(ids[0])!.key, mine.get(ids[0])!.start, mine.get(ids[0])!.accountId, mine.get(ids[0])!.url, mine.get(ids[0])!.stub],
      ['zorbel fair di fixture hall', '2090-03-05', account.id, url, false]
    );
    assert.deepStrictEqual([mine.get(ids[1])!.key, mine.get(ids[1])!.start], ['quillon talk', null]);
  } finally {
    await db.delete(schedules).where(inArray(schedules.eventId, ids));
    await db.delete(events).where(inArray(events.id, ids));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  }
});
