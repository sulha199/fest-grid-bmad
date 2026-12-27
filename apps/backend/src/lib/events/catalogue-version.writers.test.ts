import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { users, events, schedules, posts, socialMediaAccountProfiles, favorites, calendarAdditions, eventViews, reports, eventMerges, corrections, postAccountAssociations } from '@festgrid/database';
import type { EventInsertValues, ExtractedEventMessage, ScheduleInsertValues } from '@festgrid/domain/events';
import { resolvers } from '../../schema/resolvers.js';
import { db } from '../../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../test-support/user-settings-cleanup.js';
import { writeIngestionDecision } from '../ingestor/write-ingestion-decision.js';
import type { IngestionMatchEvaluation } from '../ingestor/evaluate-ingestion-match.js';
import { mergeEvents, undoEventMerge } from './merge-events.js';
import { recomputeStaleHighlights } from './recompute-stale-highlights.js';
import { saveRefreshedPostImages } from '../extraction/save-refreshed-post-images.js';
import { readCatalogueVersion } from './catalogue-version.js';

// Story 16.3 (AC 2, AD-71): which real writers move the catalogue version and which must not, on the real test database. Each case reads
// the version before and after one call of the real function or mutation (the backend suite runs one file at a time, so nothing else
// writes between the two reads). Fixtures use fictional names on far-future dates and are deleted afterwards (row-count ratchet).
//
// Direct SQL stands in for a real writer in ONE case, and says which: the pin repair (see the case).

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const NOW = new Date('2037-03-10T05:00:00Z');
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: NOW, clientIp: { address: null, source: 'none' } }) as any });

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  const result = (await response.json()) as any;
  assert.ok(!result.errors, JSON.stringify(result.errors));
  return result.data;
}

async function version(): Promise<number> {
  const value = await readCatalogueVersion();
  assert.ok(value);
  return Number(value.split(':')[1]);
}

/** How much the version rose while `work` ran. */
async function rise(work: () => Promise<unknown>): Promise<number> {
  const before = await version();
  await work();
  return (await version()) - before;
}

const PREFIX = 'catalogue-writers-16-3 ';

test('which real writers move the catalogue version (Story 16.3, AC 2)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const suffix = `${Date.now()}-cw`;
  const eventIds: string[] = [];
  const postIds: string[] = [];
  const userIds: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-${suffix}`, platform: 'instagram', displayName: 'Catalogue Writers', username: `cw_${suffix}` }).returning();
  const [moderator] = await db.insert(users).values({ email: `cw-mod-${suffix}@example.test`, name: 'Moderator', role: 'moderator' }).returning();
  const [person] = await db.insert(users).values({ email: `cw-user-${suffix}@example.test`, name: 'Person', role: 'user' }).returning();
  userIds.push(moderator.id, person.id);

  async function makePost(tag: string) {
    const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://instagram.example/p/cw-${tag}-${suffix}`, publishedAt: new Date('2093-01-01T00:00:00Z'), hashtags: ['alpha'] }).returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: profile.id, role: 'PUBLISHER' });
    return post;
  }
  async function seed(name: string, start = '2037-04-10') {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    const [schedule] = await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, isMainSchedule: true }).returning();
    eventIds.push(event.id);
    return { event, schedule };
  }
  const subject = await seed('subject');

  t.after(async () => {
    mockUser = null;
    await db.delete(corrections).where(inArray(corrections.eventId, eventIds));
    await db.delete(reports).where(inArray(reports.eventId, eventIds));
    await db.delete(eventViews).where(inArray(eventViews.eventId, eventIds));
    await db.delete(calendarAdditions).where(inArray(calendarAdditions.eventId, eventIds));
    await db.delete(favorites).where(inArray(favorites.eventId, eventIds));
    await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, eventIds));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
    await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, userIds));
  });

  // ---- writers that MUST move the version -------------------------------------------------------------------------------------------

  await t.test('extraction: writeIngestionDecision creating an event and its schedule', async () => {
    const post = await makePost('extract');
    const message = { postId: post.id, sourceSocialMediaAccountId: profile.accountId, eventName: 'x', types: [], categories: [], schedules: [], confidenceScore: 0.9 } as unknown as ExtractedEventMessage;
    const event = { eventName: `${PREFIX}extracted`, location: 'Test City', hasPrivateContact: false, postId: post.id, sourceSocialMediaAccountId: profile.id, types: [], categories: [] } as unknown as EventInsertValues;
    const scheduleValues: ScheduleInsertValues[] = [{ isMainSchedule: true, eventStartDate: '2037-05-20' }];
    const evaluation: IngestionMatchEvaluation = { event, scheduleValues, isStub: false, match: null };
    const delta = await rise(async () => {
      const written = await db.transaction((tx) => writeIngestionDecision(tx, message, 0, evaluation));
      assert.ok(written.event);
      eventIds.push(written.event.id);
    });
    assert.strictEqual(delta, 1, 'one transaction, one row');
  });

  await t.test('a moderator correction of the name (submitCorrection)', async () => {
    mockUser = { userId: moderator.id, role: 'moderator' };
    const delta = await rise(() => gql(
      `mutation($eventId: ID!, $data: ProposedEventCorrectionInput!) { submitCorrection(eventId: $eventId, proposedData: $data, source: manual) { id status } }`,
      { eventId: subject.event.id, data: { eventName: `${PREFIX}corrected`, types: [], categories: [], location: 'Test City', schedules: [{ id: subject.schedule.id, isMainSchedule: true, eventStartDate: '2037-04-10' }] } }
    ));
    mockUser = null;
    const [row] = await db.select().from(events).where(eq(events.id, subject.event.id));
    assert.strictEqual(row.eventName, `${PREFIX}corrected`, 'the correction was applied, so the case measures a real write');
    assert.strictEqual(delta, 1, 'one transaction, one row');
  });

  await t.test('hide and restore (restoreEvent DELETE, then RESTORE)', async () => {
    mockUser = { userId: moderator.id, role: 'moderator' };
    const hide = await rise(() => gql(`mutation($id: ID!) { restoreEvent(id: $id, action: DELETE) { id } }`, { id: subject.event.id }));
    const restore = await rise(() => gql(`mutation($id: ID!) { restoreEvent(id: $id, action: RESTORE) { id } }`, { id: subject.event.id }));
    mockUser = null;
    assert.strictEqual(hide, 1);
    assert.strictEqual(restore, 1);
  });

  await t.test('a merge and its undo (mergeEvents, undoEventMerge)', async () => {
    const winner = await seed('merge winner', '2037-06-10');
    const loser = await seed('merge loser', '2037-06-10');
    let mergeId = '';
    const merged = await rise(async () => {
      const result = await db.transaction((tx) => mergeEvents(tx, winner.event.id, loser.event.id, moderator.id, null));
      mergeId = result.merge.id;
    });
    const undone = await rise(() => db.transaction((tx) => undoEventMerge(tx, mergeId, moderator.id)));
    const [merge] = await db.select().from(eventMerges).where(eq(eventMerges.id, mergeId));
    assert.ok(merge.undoneAt, 'the merge was recorded and undone, so the case measures two real writes');
    assert.strictEqual(merged, 1, 'the merge is one transaction');
    assert.strictEqual(undone, 1, 'the undo is one transaction');
  });

  await t.test('the pin repair: its update of latitude and longitude moves the version', async () => {
    // Stands in for the harness definitions `clear-online-only-pins.ts` and `regeocode-never-attempted-pins.ts` (Story 11.16), which need
    // the whole data-script harness: it writes exactly these four columns of one schedule row.
    const delta = await rise(() => db.execute(sql`update schedules set latitude = -6.2, longitude = 106.8, location_details = '{}'::jsonb, location_resolution = 'repaired' where id = ${subject.schedule.id}`));
    assert.strictEqual(delta, 1);
  });

  await t.test('a plain SQL update of the event name', async () => {
    const delta = await rise(() => db.execute(sql`update events set event_name = ${`${PREFIX}by sql`} where id = ${subject.event.id}`));
    assert.strictEqual(delta, 1);
  });

  // ---- writers that must NOT move the version ---------------------------------------------------------------------------------------

  await t.test('a favorite, a calendar addition, a view and a report do not', async () => {
    mockUser = { userId: person.id, role: 'user' };
    const fav = await rise(() => gql(`mutation($e: ID!) { toggleFavorite(eventId: $e) { isFavorited } }`, { e: subject.event.id }));
    const cal = await rise(() => gql(`mutation($e: ID!, $s: ID!) { toggleCalendarAddition(eventId: $e, scheduleId: $s) { isAddedToCalendar } }`, { e: subject.event.id, s: subject.schedule.id }));
    // level 0 creates the row (an open), level 1 raises it: level 1 alone writes nothing when there is no row
    const view = await rise(async () => {
      for (const level of [0, 1]) await gql(`mutation($e: ID!, $level: Int!) { recordEventView(eventId: $e, level: $level) }`, { e: subject.event.id, level });
    });
    const report = await rise(() => gql(`mutation($e: ID!) { submitReport(eventId: $e, reason: cancelled) { id } }`, { e: subject.event.id }));
    mockUser = null;
    assert.deepStrictEqual({ fav, cal, view, report }, { fav: 0, cal: 0, view: 0, report: 0 });
    // every writer really wrote its row, so a zero delta is not a no-op
    const written = {
      favorite: (await db.select({ id: favorites.id }).from(favorites).where(eq(favorites.eventId, subject.event.id))).length,
      calendar: (await db.select({ id: calendarAdditions.id }).from(calendarAdditions).where(eq(calendarAdditions.eventId, subject.event.id))).length,
      view: (await db.select({ readLevel: eventViews.readLevel }).from(eventViews).where(eq(eventViews.eventId, subject.event.id))).map((r) => r.readLevel),
      report: (await db.select({ id: reports.id }).from(reports).where(eq(reports.eventId, subject.event.id))).length,
    };
    assert.deepStrictEqual(written, { favorite: 1, calendar: 1, view: [1], report: 1 });
  });

  await t.test('the highlight recompute and an image refresh do not', async () => {
    await db.update(events).set({ highlightRulesVersion: 0 }).where(eq(events.id, subject.event.id));
    const highlight = await rise(() => recomputeStaleHighlights({ now: NOW }));
    const post = await makePost('images');
    const images = await rise(() => saveRefreshedPostImages({ postId: post.id, scraped: { imageUrl: 'https://img.example/one.jpg', additionalImageUrls: [] }, now: NOW }));
    const [stored] = await db.select().from(posts).where(eq(posts.id, post.id));
    assert.strictEqual(images, 0);
    const [recomputed] = await db.select({ version: events.highlightRulesVersion }).from(events).where(eq(events.id, subject.event.id));
    assert.notStrictEqual(recomputed.version, 0, 'the event really was recomputed');
    assert.strictEqual(highlight, 0);
    assert.ok(stored.imageUrl, 'the image really was written');
  });
});
