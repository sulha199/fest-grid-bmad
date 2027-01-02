import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray, sql } from 'drizzle-orm';
import { events, eventViews, favorites, calendarAdditions, eventNotInterested, userLocations, schedules } from '@festgrid/database';
import type { DiscoveryCandidate } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../test-support/discovery-fixtures.js';
import { buildUserLists, loadUserBuildInputs } from './build-user-bucket.js';
import type { DiscoveryCandidateRow } from './load-candidates.js';
import { readUserBucketLists, writeUserBucket } from './user-bucket-store.js';

// Story 15.5 AC 7, 8 and 14 on the real test database; every id is a fixture event or user of this file.
const DAY = 86_400_000;

// AC 14: the loader's row is assignable to the domain candidate, at compile time (this line) and at run time (the keys below).
const assignable: DiscoveryCandidate = null as unknown as DiscoveryCandidateRow;
void assignable;
const candidateKeys = ['accountId', 'categories', 'datePrecision', 'id', 'postedAt', 'startDate', 'types', 'venues'];

test('DiscoveryCandidateRow has exactly the keys of DiscoveryCandidate (Story 15.5, AC 14)', () => {
  const sample: DiscoveryCandidateRow = { id: 'x', categories: [], types: [], accountId: null, postedAt: null, startDate: null, datePrecision: 'day', venues: [] };
  const asDomain: DiscoveryCandidate = sample;
  assert.deepStrictEqual(Object.keys(asDomain).sort(), candidateKeys);
});

test('loadUserBuildInputs (Story 15.5, AC 8)', async (t) => {
  const fixtures = new DiscoveryFixtures();
  t.after(() => fixtures.cleanup());
  const userId = await fixtures.user('inputs');
  const fav = await fixtures.event('fav', '2036-04-01', { categories: ['CAT_A'], types: ['TYPE_A'] });
  const cal = await fixtures.event('cal', '2036-04-02', { categories: ['CAT_B'] });
  const read0 = await fixtures.event('read0', '2036-04-03', { categories: ['CAT_C'] });
  const read1 = await fixtures.event('read1', '2036-04-04', { categories: ['CAT_D'] });
  const read2 = await fixtures.event('read2', '2036-04-05', { categories: ['CAT_E'] });
  const old = await fixtures.event('old read', '2036-04-06', { categories: ['CAT_F'] });
  const notInterested = await fixtures.event('not interested', '2036-04-07', { categories: ['CAT_G'] });
  const winner = await fixtures.event('winner', '2036-04-08', { categories: ['CAT_W'] });
  const loser = await fixtures.event('loser', '2036-04-08', { categories: ['CAT_L'] });
  const ended = await fixtures.event('ended', '2036-03-01', { categories: ['CAT_H'] });
  const deleted = await fixtures.event('deleted', '2036-04-09', { categories: ['CAT_I'] });
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winner }).where(eq(events.id, loser));
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, deleted));

  await db.insert(favorites).values([{ userId, eventId: fav }, { userId, eventId: loser }, { userId, eventId: winner }, { userId, eventId: ended }, { userId, eventId: deleted }]);
  const [calSchedule] = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.eventId, cal));
  await db.insert(calendarAdditions).values({ userId, eventId: cal, scheduleId: calSchedule.id });
  const viewedAt = new Date(FIXTURE_NOW.getTime() - 2 * DAY);
  await db.insert(eventViews).values([
    { userId, eventId: read0, readLevel: 0, lastViewedAt: viewedAt },
    { userId, eventId: read1, readLevel: 1, lastViewedAt: viewedAt },
    { userId, eventId: read2, readLevel: 2, lastViewedAt: viewedAt },
    { userId, eventId: old, readLevel: 2, lastViewedAt: new Date(FIXTURE_NOW.getTime() - 91 * DAY) },
  ]);
  const markedAt = new Date(FIXTURE_NOW.getTime() - DAY);
  await db.insert(eventNotInterested).values({ userId, eventId: notInterested, createdAt: markedAt });
  const location = { name: 'Home', latitude: -6.2, longitude: 106.8, radius: 5000, locationDetails: {} as never };
  await db.insert(userLocations).values([{ userId, ...location }, { userId, ...location, name: 'Gone', radius: 1000, deletedAt: new Date() }]);
  // Discovered ids are resolved to merge winners like every other event id: a merged loser becomes its winner (once), a soft-deleted or unknown id is dropped.
  const discovered = [loser, fav, winner, deleted, '00000000-0000-4000-8000-0000000000d1'];
  await db.execute(sql`INSERT INTO user_discovery_state (user_id, discovered_ids) VALUES (${userId}::uuid, string_to_array(${discovered.join(',')}, ',')::uuid[])`);

  const inputs = await loadUserBuildInputs({ userId, now: FIXTURE_NOW });

  const byKind = (kind: string) => inputs.signals.filter((s) => s.kind === kind).map((s) => s.eventId).sort();
  assert.deepStrictEqual(byKind('FAVORITE'), [fav, winner, ended].sort(), 'favorites: a merged pair counts once as its winner, an ended one counts, a soft-deleted one does not');
  assert.deepStrictEqual(byKind('CALENDAR'), [cal]);
  assert.deepStrictEqual(byKind('READ_5S'), [read1]);
  assert.deepStrictEqual(byKind('READ_10S'), [read2], 'a view older than 90 days is ignored');
  const favoriteSignal = inputs.signals.find((s) => s.eventId === fav);
  assert.deepStrictEqual({ categories: favoriteSignal?.categories, types: favoriteSignal?.types }, { categories: ['CAT_A'], types: ['TYPE_A'] });
  assert.ok(inputs.signals.filter((s) => s.eventId === winner).every((s) => s.categories.join() === 'CAT_W'), 'the winner\'s categories are used for the pair');
  assert.deepStrictEqual([...inputs.openedIds].sort(), [read0, read1, read2].sort(), 'every view of any level within 90 days feeds openedIds');
  assert.deepStrictEqual(inputs.notInterested, [{ eventId: notInterested, categories: ['CAT_G'], markedAt: markedAt.toISOString() }]);
  assert.deepStrictEqual(inputs.discoveredIds, [winner, fav], 'discoveredIds are merge winners, without a duplicate, a deleted or an unknown id');
  assert.deepStrictEqual(inputs.areas, [{ latitude: -6.2, longitude: 106.8, radiusKm: 5 }]);
  assert.ok(!inputs.signals.some((s) => s.eventId === deleted));
});

test('two builds accumulate: slot order, discovered at the bottom, gone events out, no repeat, at most 600 (Story 15.5, AC 7)', async (t) => {
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  t.after(async () => {
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await fixtures.cleanup();
  });
  const userId = await fixtures.user('accumulate');
  const make = async (name: string, i: number) => {
    const startDate = `2036-04-${String(i + 1).padStart(2, '0')}`;
    const id = await fixtures.event(name, startDate);
    const candidate: DiscoveryCandidate = { id, categories: [], types: [], accountId: null, postedAt: null, startDate, datePrecision: 'day', venues: [] };
    return candidate;
  };
  const ctx = { userId, now: FIXTURE_NOW, timezone: 'Asia/Jakarta', browserLocation: null };

  // Build 1: five live events, one that is deleted afterwards, one merged away, one that has ended by build 2 (its date is before `now`).
  const previous = [];
  for (let i = 0; i < 5; i++) previous.push(await make(`p${i}`, i));
  const gone = await make('gone', 5);
  const merged = await make('merged', 6);
  const ended = await fixtures.event('ended', '2036-03-01');
  const endedCandidate: DiscoveryCandidate = { ...previous[0], id: ended, startDate: '2036-03-01' };
  const empty: DiscoveryCandidate[] = [];
  const build1 = await buildUserLists({ ...ctx, candidates: { anytime: [...previous, gone, merged, endedCandidate], today: empty, next7: empty } });
  assert.strictEqual(build1.anytime.length, 8);
  await writeUserBucket({ userId, lists: build1, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - 3_600_000), builtBy: 'INLINE' });
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, gone.id));
  await db.update(events).set({ deletedAt: new Date(), mergedIntoEventId: previous[0].id }).where(eq(events.id, merged.id));

  // Build 2: nine new events, one marked Not interested, one discovered; one of the previous ones is discovered as well.
  const today = [];
  for (let i = 0; i < 9; i++) today.push(await make(`n${i}`, 10 + i));
  const refusedId = today[3].id;
  const discoveredToday = today[8].id;
  const discoveredPrevious = previous[2].id;
  await db.insert(eventNotInterested).values({ userId, eventId: refusedId });
  await db.execute(sql`INSERT INTO user_discovery_state (user_id, discovered_ids) VALUES (${userId}::uuid, string_to_array(${[discoveredToday, discoveredPrevious].join(',')}, ',')::uuid[])
    ON CONFLICT (user_id) DO UPDATE SET discovered_ids = excluded.discovered_ids`);

  const build2 = (await buildUserLists({ ...ctx, candidates: { anytime: today, today: empty, next7: empty } })).anytime;

  const keptPrevious = previous.map((c) => c.id).filter((id) => id !== discoveredPrevious); // p0, p1, p3, p4 (p0 is also the winner of the merged one)
  const keptToday = today.map((c) => c.id).filter((id) => id !== refusedId && id !== discoveredToday); // seven
  assert.strictEqual(keptToday.length, 7);
  // Top: N N O N N O N N O N, then the pattern repeats and an empty side is filled by the other; N keeps today's order, O the previous order.
  const [n0, n1, n2, n3, n4, n5, n6] = keptToday;
  const [o0, o1, o2, o3] = keptPrevious;
  assert.deepStrictEqual(build2.slice(0, 11), [n0, n1, o0, n2, n3, o1, n4, n5, o2, n6, o3]);
  // Discovered events sit at the bottom, today's first (the same interleave), the previous one after it.
  assert.deepStrictEqual(build2.slice(11), [discoveredToday, discoveredPrevious]);
  for (const out of [refusedId, gone.id, merged.id, ended]) assert.ok(!build2.includes(out), 'Not interested, deleted, merged-away and ended events are gone');
  assert.strictEqual(new Set(build2).size, build2.length, 'no repeat');
  assert.ok(build2.length <= 600);
  assert.deepStrictEqual((await readUserBucketLists(userId))?.anytime.length, 8, 'the build itself writes nothing: only the writer does');
  await db.delete(eventNotInterested).where(inArray(eventNotInterested.userId, [userId]));
});

test('a discovered event that is a favorite, a calendar addition or opened is not demoted (Story 15.5, AC 7)', async (t) => {
  const fixtures = new DiscoveryFixtures();
  t.after(() => fixtures.cleanup());
  const userId = await fixtures.user('exempt');
  const make = async (name: string, i: number) => {
    const startDate = `2036-05-${String(i + 1).padStart(2, '0')}`;
    const id = await fixtures.event(name, startDate);
    const candidate: DiscoveryCandidate = { id, categories: [], types: [], accountId: null, postedAt: null, startDate, datePrecision: 'day', venues: [] };
    return candidate;
  };
  const [fresh, favorite, calendar, opened, plain] = [await make('fresh', 0), await make('favorite', 1), await make('calendar', 2), await make('opened', 3), await make('plain', 4)];
  const at = FIXTURE_NOW.toISOString();
  const inputs = {
    signals: [
      { eventId: favorite.id, categories: [], types: [], kind: 'FAVORITE' as const, at },
      { eventId: calendar.id, categories: [], types: [], kind: 'CALENDAR' as const, at },
    ],
    notInterested: [],
    discoveredIds: [favorite.id, calendar.id, opened.id, plain.id],
    openedIds: [opened.id],
    areas: [],
  };
  const empty: DiscoveryCandidate[] = [];
  const lists = await buildUserLists({
    userId, now: FIXTURE_NOW, timezone: 'Asia/Jakarta', browserLocation: null, inputs,
    candidates: { anytime: [fresh, favorite, calendar, opened, plain], today: empty, next7: empty },
  });
  assert.strictEqual(lists.anytime.length, 5);
  assert.strictEqual(lists.anytime[4], plain.id, 'a discovered event with no signal goes to the bottom');
  assert.deepStrictEqual(new Set(lists.anytime.slice(0, 4)), new Set([fresh.id, favorite.id, calendar.id, opened.id]), 'a favorite, a calendar addition and an opened event are not demoted');
});
