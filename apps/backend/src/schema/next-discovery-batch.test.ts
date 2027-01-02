import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray } from 'drizzle-orm';
import { userDiscoveryState, userSettings, eventNotInterested, favorites, events, discoveryBuckets, schedules, calendarAdditions, eventViews, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { DiscoveryFixtures, FIXTURE_NOW } from '../lib/test-support/discovery-fixtures.js';
import { setBatchCandidatesLoaderForTest } from '../lib/discovery/index.js';
import { loadDiscoveryCandidates } from '../lib/discovery/load-candidates.js';
import { readUserBucketRow, writeUserBucket } from '../lib/discovery/user-bucket-store.js';

// Story 15.9 AC 1 to 8 and 14: `Mutation.nextDiscoveryBatch` through the real Yoga harness on the real test database. `context.now` is pinned
// and moved by the test (testing.md "Time in Tests").
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
let clock = FIXTURE_NOW;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: clock, clientIp: { address: null, source: 'none' } }) as any });
async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return response.json() as Promise<any>;
}

const BATCH = `mutation B($list: DiscoveryList!, $tz: String, $ex: [ID!], $lat: Float, $lng: Float) {
  nextDiscoveryBatch(list: $list, timezone: $tz, excludeIds: $ex, latitude: $lat, longitude: $lng)
}`;
const MIN = 60_000;
const at = (minutes: number) => new Date(FIXTURE_NOW.getTime() + minutes * MIN);
const date = (offsetDays: number) => new Date(Date.UTC(2036, 2, 10 + offsetDays)).toISOString().slice(0, 10);

async function captureLogs<T>(fn: () => Promise<T>): Promise<{ result: T; lines: string[] }> {
  const lines: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try {
    return { result: await fn(), lines };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('Mutation.nextDiscoveryBatch (Story 15.9)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const fixtures = new DiscoveryFixtures();
  // 250 events over days 1 to 50 (inside the 60-day window of ANYTIME); names are ours, so the answer is filtered to them.
  const many: string[] = [];
  for (let i = 0; i < 250; i++) many.push(await fixtures.event(`b${i}`, date(1 + (i % 50))));
  t.after(async () => {
    mockUser = null;
    clock = FIXTURE_NOW;
    setBatchCandidatesLoaderForTest(null);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    enableQueryDebug(false);
    await fixtures.cleanup();
    if (capPostIds.length) await db.delete(posts).where(inArray(posts.id, capPostIds));
    if (capProfileIds.length) await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, capProfileIds));
    await deleteUserSettingsCreatedSince(settingsBefore);
  });
  const state = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const mine = (ids: string[]) => ids.filter((id) => fixtures.eventIds.includes(id));
  const asUser = async (label: string) => { const userId = await fixtures.user(label); mockUser = { userId, role: 'user' }; clock = FIXTURE_NOW; return userId; };

  await t.test('signed out is UNAUTHENTICATED; bad input is BAD_USER_INPUT before any statement; ids are lower-cased and de-duplicated', async () => {
    mockUser = null;
    assert.strictEqual((await gql(BATCH, { list: 'ANYTIME' })).errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    await asUser('nb-a');
    const tooMany = Array.from({ length: 1001 }, () => '00000000-0000-4000-8000-000000000001');
    for (const variables of [{ ex: tooMany }, { ex: ['nope'] }, { tz: 'Mars/Base' }, { lat: 1 }, { lng: 1 }, { lat: 91, lng: 1 }, { lat: 1, lng: -181 }]) {
      enableQueryDebug(true);
      resetExecutedQueryCount();
      const result = await gql(BATCH, { list: 'ANYTIME', ...variables });
      const queries = getExecutedQueryCount();
      enableQueryDebug(false);
      assert.strictEqual(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT', JSON.stringify(variables).slice(0, 80));
      assert.strictEqual(queries, 0, 'no statement before the inputs are checked');
    }
    const upper = many[0].toUpperCase();
    const result = await gql(BATCH, { list: 'ANYTIME', ex: [upper, many[0], upper] });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.ok(!result.data.nextDiscoveryBatch.includes(many[0]), 'the lower-cased id is excluded');
  });

  await t.test('not available: the switch off runs no statement, the user setting off spends no slot', async () => {
    const userId = await asUser('nb-off');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'false';
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const off = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' });
    const queries = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.deepStrictEqual(off.data.nextDiscoveryBatch, []);
    assert.strictEqual(queries, 0);
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    await db.insert(userSettings).values({ userId, personalizationEnabled: false }).onConflictDoUpdate({ target: userSettings.userId, set: { personalizationEnabled: false } });
    const userOff = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' });
    assert.deepStrictEqual(userOff.data.nextDiscoveryBatch, []);
    assert.strictEqual(await state(userId), undefined, 'no slot spent');
  });

  await t.test('the budget: 29 minutes refused, 31 minutes answered, the sixth call of a day answers and the seventh does not, a new day restarts', async () => {
    const userId = await asUser('nb-budget');
    const first = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' });
    assert.ok(mine(first.data.nextDiscoveryBatch).length > 0);
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    clock = at(29);
    const { result: refused, lines } = await captureLogs(() => gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' }));
    assert.deepStrictEqual(refused.data.nextDiscoveryBatch, []);
    assert.ok(lines.some((l) => l.includes('"event":"discovery_next_batch"') && l.includes('"outcome":"REFUSED"')));
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    clock = at(31);
    assert.ok(mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch).length > 0);
    for (let n = 3; n <= 6; n++) {
      clock = at(31 + (n - 2) * 31);
      assert.ok(mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch).length > 0, `call ${n}`);
    }
    assert.strictEqual((await state(userId)).onDemandCount, 6);
    clock = at(31 + 5 * 31);
    assert.deepStrictEqual((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch, [], 'the seventh call of the day');
    clock = new Date(FIXTURE_NOW.getTime() + 24 * 60 * MIN);
    assert.ok(mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch).length > 0, 'a new day restarts');
  });

  await t.test('the boundary: exactly 30 minutes after the last claim answers (the claim is `<=`), 29 minutes 59 seconds does not (review round 3)', async () => {
    const userId = await asUser('nb-edge');
    assert.ok(mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch).length > 0);
    clock = new Date(FIXTURE_NOW.getTime() + 30 * MIN - 1000);
    assert.deepStrictEqual((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch, [], '29 minutes 59 seconds');
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    clock = at(30);
    assert.ok(mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch).length > 0, 'exactly 30 minutes');
    assert.strictEqual((await state(userId)).onDemandCount, 2);
  });

  await t.test('exactly 1,000 excludeIds is accepted and answered, not only a precondition (review round 3)', async () => {
    await asUser('nb-thousand');
    const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const ex = Array.from({ length: 1000 }, (_, i) => uuid(i));
    const result = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.ok(mine(result.data.nextDiscoveryBatch).length > 0, 'answered with candidates (none of the sent ids is a real event)');
  });

  await t.test('the OK log line: outcome, candidate and returned counts and the four timings, numbers only (review round 3)', async () => {
    await asUser('nb-oklog');
    const { result, lines } = await captureLogs(() => gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' }));
    const returned = result.data.nextDiscoveryBatch as string[];
    const line = lines.find((l) => l.includes('"event":"discovery_next_batch"'));
    assert.ok(line, 'one log line');
    const parsed = JSON.parse(line);
    assert.strictEqual(parsed.outcome, 'OK');
    assert.strictEqual(parsed.list, 'ANYTIME');
    assert.strictEqual(parsed.returned, returned.length);
    assert.ok(Number.isInteger(parsed.candidates) && parsed.candidates >= returned.length);
    assert.deepStrictEqual(Object.keys(parsed.parts).sort(), ['candidatesMs', 'claimMs', 'inputsMs', 'rankingMs']);
    for (const value of Object.values(parsed.parts)) assert.ok(typeof value === 'number' && value >= 0);
    assert.ok(returned.every((id) => !line.includes(id)), 'no event id in the line');
  });

  await t.test('a slot taken 10 minutes earlier by another on-demand claim makes the batch empty (the consequence of AC 4)', async () => {
    const userId = await asUser('nb-shared');
    await db.insert(userDiscoveryState).values({ userId, lastOnDemandBuildAt: at(-10), onDemandDay: '2036-03-10', onDemandCount: 1 });
    assert.deepStrictEqual((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch, []);
  });

  await t.test('content: at most 200, disjoint from excludeIds, beyond the first 200 once they are excluded, no duplicate', async () => {
    const userId = await asUser('nb-content');
    const firstAnswer = (await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch as string[];
    assert.strictEqual(firstAnswer.length, 200);
    assert.strictEqual(new Set(firstAnswer).size, 200);
    clock = at(31);
    const second = (await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex: firstAnswer })).data.nextDiscoveryBatch as string[];
    assert.strictEqual(mine(second).length, 50, 'the 50 left are reached because the exclusion happens before ranking');
    assert.ok(second.every((id) => !firstAnswer.includes(id)));
    assert.strictEqual(new Set(second).size, second.length);
    assert.ok((await state(userId)).onDemandCount === 2);
  });

  await t.test('content: Not interested (also by a mark on a merge loser), merge winners of excluded ids, hidden or ended events, and the windows', async () => {
    const userId = await asUser('nb-rules');
    const marked = await fixtures.event('r-marked', date(5));
    const loser = await fixtures.event('r-loser', date(6));
    const winner = await fixtures.event('r-winner', date(6));
    await db.update(events).set({ mergedIntoEventId: winner }).where(eq(events.id, loser));
    const excludedLoser = await fixtures.event('r-ex-loser', date(7));
    const excludedWinner = await fixtures.event('r-ex-winner', date(7));
    await db.update(events).set({ mergedIntoEventId: excludedWinner }).where(eq(events.id, excludedLoser));
    const ended = await fixtures.event('r-ended', '2036-03-01', { end: '2036-03-02' });
    const inWindow = await fixtures.event('r-today', date(0));
    const tomorrow = await fixtures.event('r-tomorrow', date(1));
    const farAway = await fixtures.event('r-far', date(20));
    await db.insert(eventNotInterested).values([{ userId, eventId: marked }, { userId, eventId: loser }]);
    const answer = (await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex: [excludedLoser] })).data.nextDiscoveryBatch as string[];
    assert.ok(!answer.includes(marked), 'a marked event');
    assert.ok(!answer.includes(winner), 'a mark on a merge loser excludes its winner');
    assert.ok(!answer.includes(loser), 'a loser is never shown');
    assert.ok(!answer.includes(excludedLoser) && !answer.includes(excludedWinner), 'an excluded id and its winner');
    assert.ok(!answer.includes(ended), 'an ended event');
    assert.ok(answer.includes(inWindow) && answer.includes(tomorrow));
    clock = at(31);
    const today = (await gql(BATCH, { list: 'TODAY', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch as string[];
    assert.deepStrictEqual(mine(today), [inWindow], 'TODAY holds no event outside today');
    clock = at(62);
    const week = mine((await gql(BATCH, { list: 'NEXT_7_DAYS', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch as string[]);
    assert.ok(week.includes(inWindow) && week.includes(tomorrow) && !week.includes(farAway), 'NEXT_7_DAYS stays inside its window');
    await db.update(events).set({ deletedAt: FIXTURE_NOW }).where(eq(events.id, tomorrow));
    clock = at(93);
    assert.ok(!(await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch.includes(tomorrow), 'a deleted event');
  });

  await t.test('content: discovered events come after undiscovered ones, except one that starts within 3 days and one the user favorited, added to the calendar or opened', async () => {
    const userId = await asUser('nb-disc');
    const soon = await fixtures.event('d-soon', date(2));
    const liked = await fixtures.event('d-liked', date(40));
    const calendared = await fixtures.event('d-cal', date(43));
    const opened = await fixtures.event('d-opened', date(44));
    const later = await fixtures.event('d-later', date(41));
    const fresh = await fixtures.event('d-fresh', date(42));
    // A month-only event is never "starting soon" (AD-64 rule 9): discovered, it stays demoted although its month starts within 3 days.
    const monthOnly = await fixtures.event('d-month', date(2));
    await db.update(schedules).set({ datePrecision: 'month' }).where(eq(schedules.eventId, monthOnly));
    await db.insert(favorites).values({ userId, eventId: liked });
    const [calendarSchedule] = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.eventId, calendared));
    await db.insert(calendarAdditions).values({ userId, eventId: calendared, scheduleId: calendarSchedule.id });
    await db.insert(eventViews).values({ userId, eventId: opened, lastViewedAt: FIXTURE_NOW });
    await db.insert(userDiscoveryState).values({ userId, discoveredIds: [soon, liked, calendared, opened, later, monthOnly] });
    const keep = [soon, liked, calendared, opened, later, fresh, monthOnly];
    // Keep only these events in the candidate set: everything else of ours is excluded. The precondition is asserted, never skipped.
    const ex = fixtures.eventIds.filter((id) => !keep.includes(id));
    assert.ok(ex.length <= 1000, `precondition: ${ex.length} excluded ids fit the 1,000 limit`);
    const answer = mine((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex })).data.nextDiscoveryBatch as string[]);
    assert.deepStrictEqual([...answer].sort(), [...keep].sort(), 'exactly the kept events are answered');
    const position = (id: string) => answer.indexOf(id);
    for (const demoted of [later, monthOnly]) {
      assert.ok(position(demoted) > position(fresh), 'a discovered event sits below an undiscovered one');
      for (const exempt of [soon, liked, calendared, opened]) {
        assert.ok(position(exempt) < position(demoted), 'an exempt discovered event is not demoted below a demoted one');
      }
    }
  });

  await t.test('content: the account cap and the religion and holiday cap hold as buildBucket gives them', async () => {
    await asUser('nb-caps');
    const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `nb-cap-${Math.random()}`, platform: 'instagram', username: `nbcap${Math.floor(Math.random() * 1e9)}`, displayName: 'Cap' }).returning();
    const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://example.com/p/${Math.random()}`, publishedAt: new Date('2036-02-20T13:45:10.123Z') }).returning();
    capPostIds.push(post.id);
    capProfileIds.push(profile.id);
    const sameAccount: string[] = [];
    const neutral: string[] = [];
    const plain: string[] = [];
    for (let i = 0; i < 5; i++) sameAccount.push(await fixtures.event(`cap-acc${i}`, date(1 + i)));
    for (let i = 0; i < 4; i++) neutral.push(await fixtures.event(`cap-neu${i}`, date(6 + i), { categories: i % 2 === 0 ? ['HOLIDAY'] : ['RELIGION_AND_SPIRITUALITY'] }));
    for (let i = 0; i < 20; i++) plain.push(await fixtures.event(`cap-plain${i}`, date(10 + i)));
    for (const [ordinal, id] of sameAccount.entries()) await db.update(events).set({ postId: post.id, extractionOrdinal: ordinal }).where(eq(events.id, id));
    const keep = [...sameAccount, ...neutral, ...plain];
    const ex = fixtures.eventIds.filter((id) => !keep.includes(id));
    assert.ok(ex.length <= 1000, 'precondition: the excluded ids fit the 1,000 limit');
    const answer = (await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex })).data.nextDiscoveryBatch as string[];
    for (const id of keep) assert.ok(answer.includes(id), 'the cap delays an event, it does not drop it');
    // Any 10 consecutive cards of the raw answer (other events of the database only add cards): at most 2 of the one account and 2 neutral ones.
    // By date alone the five events of the account would be the first five cards, so the cap is what moves them.
    for (let from = 0; from + 10 <= answer.length; from++) {
      const window = answer.slice(from, from + 10);
      assert.ok(window.filter((id) => sameAccount.includes(id)).length <= 2, `account cap in the window at ${from}`);
      assert.ok(window.filter((id) => neutral.includes(id)).length <= 2, `religion and holiday cap in the window at ${from}`);
    }
  });

  await t.test('nothing is stored: the bucket row and the state (except the four budget columns) are the same before and after', async () => {
    const userId = await asUser('nb-store');
    await writeUserBucket({ userId, lists: { anytime: [many[0], many[1]], today: [], next7: [] }, forDay: '2036-03-10', generatedAt: new Date(FIXTURE_NOW.getTime() - 60 * MIN), builtBy: 'ON_DEMAND' });
    await db.update(userDiscoveryState).set({ lastOnDemandBuildAt: null, onDemandCount: 0, onDemandDay: null }).where(eq(userDiscoveryState.userId, userId));
    const rowBefore = await readUserBucketRow(userId, 'ANYTIME');
    const stateBefore = await state(userId);
    const answer = (await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex: [many[0]] })).data.nextDiscoveryBatch;
    assert.ok(answer.length > 0);
    const rowAfter = await readUserBucketRow(userId, 'ANYTIME');
    assert.deepStrictEqual(rowAfter, rowBefore);
    const stateAfter = await state(userId);
    const { lastOnDemandBuildAt, onDemandDay, onDemandCount, updatedAt, ...restAfter } = stateAfter;
    const { lastOnDemandBuildAt: _a, onDemandDay: _b, onDemandCount: _c, updatedAt: _d, ...restBefore } = stateBefore;
    assert.deepStrictEqual(restAfter, restBefore);
    assert.strictEqual(onDemandCount, 1);
    const rows = await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, userId));
    assert.strictEqual(rows.length, 1, 'no row is added by the batch');
    // AC 5: the stored row was not stale before and a batch does not make it stale: the next first read says so.
    const read = await gql(`query { discovery(input: { list: ANYTIME }, limit: 5, timezone: "Asia/Jakarta") { discovery { stale source } } }`);
    assert.ok(!read.errors, JSON.stringify(read.errors));
    assert.strictEqual(read.data.discovery.discovery.stale, false, 'the next first read says stale: false');
    assert.strictEqual(read.data.discovery.discovery.source, 'OWN');
  });

  await t.test('an empty answer spends the slot (AC 4): no candidate, or all of them excluded', async () => {
    const userId = await asUser('nb-empty');
    setBatchCandidatesLoaderForTest(async () => []);
    const { result, lines } = await captureLogs(() => gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' }));
    setBatchCandidatesLoaderForTest(null);
    assert.deepStrictEqual(result.data.nextDiscoveryBatch, []);
    const spent = await state(userId);
    assert.strictEqual(spent.onDemandCount, 1, 'the daily count moved');
    assert.ok(spent.lastOnDemandBuildAt, 'the last claim moved');
    assert.ok(lines.some((l) => l.includes('"event":"discovery_next_batch"') && l.includes('"outcome":"EMPTY"')));
    // The slot is spent, so the next call within 30 minutes is refused even though the catalogue is not empty.
    clock = at(10);
    assert.deepStrictEqual((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' })).data.nextDiscoveryBatch, []);
    assert.strictEqual((await state(userId)).onDemandCount, 1);
    // All candidates excluded: the real loader, every event of ours and of the database that can show is sent back as excluded where it is ours.
    const other = await asUser('nb-empty-ex');
    const all = await fixtures.event('empty-only', date(3));
    const loaded = await loadDiscoveryCandidates({ userId: other, now: FIXTURE_NOW, timezone: 'Asia/Jakarta', list: 'ANYTIME' });
    const ex = loaded.map((c) => c.id);
    assert.ok(ex.includes(all) && ex.length <= 1000, 'precondition: every candidate fits the exclusion limit');
    assert.deepStrictEqual((await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex })).data.nextDiscoveryBatch, []);
    assert.strictEqual((await state(other)).onDemandCount, 1, 'an answer emptied by the exclusion spent the slot');
  });

  await t.test('a failure is an empty list and no error; the slot stays spent; the log holds the error name only', async () => {
    const userId = await asUser('nb-fail');
    setBatchCandidatesLoaderForTest(async () => { throw new RangeError(`secret ${many[0]}`); });
    const { result, lines } = await captureLogs(() => gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' }));
    setBatchCandidatesLoaderForTest(null);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.deepStrictEqual(result.data.nextDiscoveryBatch, []);
    assert.strictEqual((await state(userId)).onDemandCount, 1, 'the slot stays spent');
    const line = lines.find((l) => l.includes('discovery_next_batch'));
    assert.ok(line?.includes('"outcome":"FAILED"') && line.includes('RangeError'));
    assert.ok(!line!.includes(many[0]) && !line!.includes('secret'));
  });

  await t.test('valid latitude and longitude reach the ranking for this call only and are never logged (AC 2 step 7, AC 15)', async () => {
    await asUser('nb-location');
    const [far, near] = [many[0], many[1]];
    const candidate = (id: string, startDate: string, venue: { latitude: number; longitude: number }) =>
      ({ id, categories: [], types: [], accountId: null, postedAt: null, startDate, datePrecision: 'day', venues: [venue] }) as const;
    // The earlier event is far away, the later one is next to the sent point. A user with no counting signal and no saved area gets
    // "in area by date, then the rest by date": without the location the earlier event comes first, with it the nearby one does.
    const loader = async () => [
      candidate(far, date(1), { latitude: 40.7128, longitude: -74.006 }),
      candidate(near, date(2), { latitude: -6.2088, longitude: 106.8456 }),
    ];
    setBatchCandidatesLoaderForTest(loader as any);
    const without = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta' });
    assert.deepStrictEqual(without.data.nextDiscoveryBatch, [far, near], 'precondition: date order without a location');
    clock = at(31);
    const { result, lines } = await captureLogs(() => gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', lat: -6.2088, lng: 106.8456 }));
    setBatchCandidatesLoaderForTest(null);
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.deepStrictEqual(result.data.nextDiscoveryBatch, [near, far], 'the sent location moves the nearby event first');
    const line = lines.find((l) => l.includes('"event":"discovery_next_batch"'));
    assert.ok(line?.includes('"outcome":"OK"'));
    for (const text of ['-6.2088', '106.8456', '6.2088', 'latitude', 'longitude', near]) {
      assert.ok(!lines.some((l) => l.includes(text)), `no log line holds ${text}`);
    }
  });

  await t.test('queries (AC 14): the statements of one batch, in series', async () => {
    await asUser('nb-count');
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await gql(BATCH, { list: 'ANYTIME', tz: 'Asia/Jakarta', ex: [many[0]] });
    const queries = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.ok(!result.errors);
    // The statements, in this order and never in parallel: the settings read (1), the claim (2), the candidates (3), the surviving excluded ids (4),
    // the inputs: favorites (5), calendar additions (6), views (7), marks (8), the state row (9), saved locations (10); winners are resolved only when
    // an input id exists (none here). The timezone is sent, so no `users` read.
    assert.strictEqual(queries, EXPECTED_BATCH_QUERIES, `measured ${queries}`);
  });
});

const EXPECTED_BATCH_QUERIES = 10;
const capPostIds: string[] = [];
const capProfileIds: string[] = [];
