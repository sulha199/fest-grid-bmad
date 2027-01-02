import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray, like } from 'drizzle-orm';
import { users, events, schedules, posts, socialMediaAccountProfiles, eventNotInterested } from '@festgrid/database';
import { db } from '../../db/client.js';
import { buildDefaultEventDateOrder } from '../events/event-list-conditions.js';
import { loadDiscoveryCandidates, loadDiscoveryCandidatesByList, DISCOVERY_CANDIDATE_WINDOW_DAYS } from './load-candidates.js';

// Story 15.4 AC 9 and Task 4: the candidate loader, on the real test database. Far-future dates and a pinned `now`.
const PREFIX = 'discovery-candidates-15-4 ';
const NOW = new Date('2036-03-10T05:00:00Z'); // 12:00 on 2036-03-10 in Jakarta
const KEYS = ['accountId', 'categories', 'datePrecision', 'id', 'postedAt', 'startDate', 'types', 'venues'];

test('loadDiscoveryCandidates (Story 15.4)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const eventIds: string[] = [];
  const postIds: string[] = [];
  const userIds: string[] = [];
  let profileId: string | null = null;

  async function seed(name: string, rows: { start: string; end?: string; main?: boolean; lat?: number | null; lng?: number | null; precision?: 'day' | 'month' }[], extra: Partial<typeof events.$inferInsert> = {}) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', ...extra }).returning();
    eventIds.push(event.id);
    for (const r of rows) {
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: r.start,
        eventEndDate: r.end ?? null,
        isMainSchedule: r.main ?? false,
        latitude: r.lat ?? null,
        longitude: r.lng ?? null,
        ...(r.precision ? { datePrecision: r.precision } : {}),
      });
    }
    return event.id;
  }

  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `disc-154-${Math.random()}`, platform: 'instagram', username: `disc154${Math.floor(Math.random() * 1e9)}`, displayName: 'Disc' }).returning();
  profileId = profile.id;
  const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://example.com/p/${Math.random()}`, publishedAt: new Date('2036-02-20T13:45:10.123Z') }).returning();
  postIds.push(post.id);

  // Upcoming row beats an earlier-ended main row; two venues, one with a missing coordinate.
  const upcoming = await seed('upcoming', [
    { start: '2036-03-05', end: '2036-03-06', main: true, lat: -6.2, lng: 106.8 },
    { start: '2036-04-03', lat: -7.25, lng: 112.75 },
    { start: '2036-04-09', lat: -7.0, lng: null },
  ], { postId: post.id, extractionOrdinal: 0, categories: ['MUSIC'], types: ['CONCERT'] });
  const onlyMain = await seed('only main', [{ start: '2036-03-20', main: true }]);
  const month = await seed('month row', [{ start: '2036-04-01', end: '2036-04-30', main: true, precision: 'month' }]);
  const outside = await seed('outside the 60 days', [{ start: '2036-06-20', main: true }]);
  const lastDay = await seed('day 60', [{ start: '2036-05-09', main: true }]);
  const afterLastDay = await seed('day 61', [{ start: '2036-05-10', main: true }]);
  const ended = await seed('ended', [{ start: '2036-03-01', main: true }]);
  const marked = await seed('not interested', [{ start: '2036-03-21', main: true }]);
  const [me] = await db.insert(users).values({ email: `disc-load-${Math.random()}@example.com`, name: 'Loader', role: 'user' }).returning();
  userIds.push(me.id);
  await db.insert(eventNotInterested).values({ userId: me.id, eventId: marked });

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    if (profileId) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profileId));
    await db.delete(users).where(inArray(users.id, userIds));
  });

  const load = async (userId: string | null) => {
    const rows = await loadDiscoveryCandidates({ userId, now: NOW, timezone: 'Asia/Jakarta' });
    return new Map(rows.filter((row) => eventIds.includes(row.id)).map((row) => [row.id, row]));
  };

  await t.test('exactly the DiscoveryCandidate keys, empty arrays and nulls never undefined (AC 9)', async () => {
    const rows = await load(null);
    for (const row of rows.values()) {
      assert.deepStrictEqual(Object.keys(row).sort(), KEYS);
      assert.ok(Array.isArray(row.categories) && Array.isArray(row.types) && Array.isArray(row.venues));
    }
    const plain = rows.get(onlyMain)!;
    assert.deepStrictEqual(plain, { id: onlyMain, categories: [], types: [], accountId: null, postedAt: null, startDate: '2036-03-20', datePrecision: 'day', venues: [] });
  });

  await t.test('the post gives accountId and a UTC ISO postedAt; categories and types come through', async () => {
    const row = (await load(null)).get(upcoming)!;
    assert.strictEqual(row.accountId, profile.id);
    assert.strictEqual(row.postedAt, '2036-02-20T13:45:10.123Z');
    assert.deepStrictEqual(row.categories, ['MUSIC']);
    assert.deepStrictEqual(row.types, ['CONCERT']);
  });

  await t.test('the picked row is the one the list sorts by: upcoming first, month row by its first day with precision month', async () => {
    const rows = await load(null);
    assert.strictEqual(rows.get(upcoming)!.startDate, '2036-04-03', 'the upcoming row, not the ended main row');
    assert.strictEqual(rows.get(onlyMain)!.startDate, '2036-03-20');
    assert.strictEqual(rows.get(month)!.startDate, '2036-04-01');
    assert.strictEqual(rows.get(month)!.datePrecision, 'month');
  });

  await t.test('venues keep only rows with both numbers, as numbers', async () => {
    const row = (await load(null)).get(upcoming)!;
    assert.deepStrictEqual(row.venues, [{ latitude: -7.25, longitude: 112.75 }]);
  });

  await t.test('the set: outside the window, ended and (for a user) Not interested events are absent; no user skips that step', async () => {
    const anonymous = await load(null);
    assert.ok(!anonymous.has(outside) && !anonymous.has(ended));
    assert.ok(anonymous.has(marked), 'userId null skips the Not interested step');
    const mine = await load(me.id);
    assert.ok(!mine.has(marked));
    assert.ok(mine.has(upcoming));
    assert.strictEqual(DISCOVERY_CANDIDATE_WINDOW_DAYS, 60);
  });

  await t.test('the 60-day window: the last day is in, the day after is out', async () => {
    const rows = await load(null);
    assert.ok(rows.has(lastDay), 'today + 60 is a candidate');
    assert.ok(!rows.has(afterLastDay), 'today + 61 is not');
  });

  await t.test('startDate is the date the list sorts by: candidates sorted by startDate come out in the list\'s default order', async () => {
    const rows = await load(null);
    const dayRows = [...rows.values()].filter((row) => row.datePrecision === 'day');
    const byLoader = dayRows.sort((a, b) => (a.startDate! < b.startDate! ? -1 : a.startDate! > b.startDate! ? 1 : a.id.localeCompare(b.id))).map((row) => row.id);
    const byList = (await db.select({ id: events.id }).from(events).where(inArray(events.id, byLoader)).orderBy(buildDefaultEventDateOrder('2036-03-10'))).map((row) => row.id);
    assert.deepStrictEqual(byLoader, byList);
  });

  // Story 15.6 Task 1: the optional `list` and `ids` options and the per-list wrapper.
  const todayEvent = await seed('today 15-6', [{ start: '2036-03-10', main: true }]);
  const dayThree = await seed('day 3 15-6', [{ start: '2036-03-13', main: true }]);
  const dayEight = await seed('day 8 15-6', [{ start: '2036-03-18', main: true }]);
  const mine = (rows: { id: string }[]) => rows.map((row) => row.id).filter((id) => eventIds.includes(id)).sort();

  await t.test('list option: TODAY and NEXT_7_DAYS use the list\'s own window, ANYTIME keeps the 60 days (Story 15.6, AD-64 rule 9)', async () => {
    const base = { userId: null, now: NOW, timezone: 'Asia/Jakarta' };
    assert.deepStrictEqual(mine(await loadDiscoveryCandidates({ ...base, list: 'TODAY' })), [todayEvent]);
    assert.deepStrictEqual(mine(await loadDiscoveryCandidates({ ...base, list: 'NEXT_7_DAYS' })), [todayEvent, dayThree].sort());
    const anytime = mine(await loadDiscoveryCandidates({ ...base, list: 'ANYTIME' }));
    assert.deepStrictEqual(anytime, mine(await loadDiscoveryCandidates(base)), 'ANYTIME is the default');
    assert.ok(anytime.includes(dayEight) && anytime.includes(lastDay) && !anytime.includes(afterLastDay));
    assert.ok(!mine(await loadDiscoveryCandidates({ ...base, list: 'TODAY' })).includes(dayThree));
  });

  await t.test('ids option: only those events, through the same visibility, no 60-day window; empty ids load nothing', async () => {
    const base = { userId: null, now: NOW, timezone: 'Asia/Jakarta' };
    const rows = await loadDiscoveryCandidates({ ...base, ids: [dayThree, ended, afterLastDay, '00000000-0000-4000-8000-0000000000ff'] });
    assert.deepStrictEqual(rows.map((row) => row.id).sort(), [dayThree, afterLastDay].sort(), 'the ended event is dropped, a day-61 event is kept (no window)');
    assert.deepStrictEqual(await loadDiscoveryCandidates({ ...base, ids: [] }), []);
  });

  await t.test('loadDiscoveryCandidatesByList: one array per list, each in its window', async () => {
    const lists = await loadDiscoveryCandidatesByList({ userId: null, now: NOW, timezone: 'Asia/Jakarta' });
    assert.deepStrictEqual(mine(lists.today), [todayEvent]);
    assert.ok(mine(lists.next7).includes(dayThree) && !mine(lists.next7).includes(dayEight));
    assert.ok(mine(lists.anytime).includes(dayEight));
  });
});
