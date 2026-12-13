import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { events, schedules, users, posts, socialMediaAccountProfiles, eventMatchCandidates } from '@festgrid/database';
import type { ScheduleStage } from '@festgrid/shared-types';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';

/**
 * Story 11.13 (AC 16), real Postgres through `Query.events`. Fixtures live in 2092 with a prefix, are swept first and deleted at the end
 * (row-count ratchet). `context.now` pins the request's instant (NODE_ENV=test), so "upcoming", "leaves the list" and the zone cutoff are exact.
 * Every name, title and date is made up. The list is read for the fixture ids only (other rows of the database never decide a result).
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

let mockNow: Date = new Date('2092-03-10T12:00:00.000Z');
let mockUser: { userId: string; role: 'moderator' | 'user' } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow, clientIp: { address: null, source: 'none' } }) as any });

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const result = await response.json();
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data as T;
}

const PREFIX = 'display-flags ';
const createdEventIds: string[] = [];

interface Row {
  start: string;
  end?: string | null;
  stage?: ScheduleStage;
  title?: string | null;
  startTime?: string | null;
  timezone?: string | null;
}

/** Inserts the event and its rows (stage written by UPDATE-free insert), then derives the flags exactly as every write path does. */
async function createEvent(name: string, rows: Row[], over: Partial<typeof events.$inferInsert> = {}): Promise<{ id: string; slug: string }> {
  const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', hasPrivateContact: false, ...over }).returning();
  createdEventIds.push(event.id);
  await db.insert(schedules).values(
    rows.map((row) => ({
      eventId: event.id,
      isMainSchedule: false,
      eventStartDate: row.start,
      eventEndDate: row.end ?? null,
      eventStartTime: row.startTime ?? null,
      title: row.title ?? null,
      stage: row.stage ?? 'event',
      timezone: row.timezone ?? null,
      timezoneStatus: row.timezone ? ('RESOLVED' as const) : null,
    }))
  );
  await refreshEventDerivedFields(db, event.id);
  return { id: event.id, slug: event.slug };
}

async function listed(ids: string[], query?: unknown): Promise<string[]> {
  const data = await gql<{ events: { items: { id: string }[] } }>(
    `query Events($query: EventQueryConditionInput) { events(query: $query, limit: 1000) { items { id } } }`,
    { query: query ?? null }
  );
  return data.events.items.map((item) => item.id).filter((id) => ids.includes(id));
}

const overlapsOn = (from: string, to: string = from) => ({ field: 'scheduleDateRange', operator: 'overlaps', value: { from, to } });

async function rowsOf(eventId: string) {
  return db.select().from(schedules).where(eq(schedules.eventId, eventId));
}

test('Query.events reads the display columns (Story 11.13)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  t.after(async () => {
    if (createdEventIds.length > 0) await db.delete(events).where(inArray(events.id, createdEventIds));
  });

  await t.test('(1) two event rows: the nearer upcoming one orders the event, then the next, and the event leaves the list after the last', async () => {
    const e = await createEvent('one two rows', [{ start: '2092-03-12' }, { start: '2092-03-20' }]);
    const f = await createEvent('one single', [{ start: '2092-03-15' }]);
    const g = await createEvent('one late', [{ start: '2092-03-25' }]);
    const ids = [e.id, f.id, g.id];
    mockNow = new Date('2092-03-10T12:00:00.000Z');
    assert.deepStrictEqual(await listed(ids), [e.id, f.id, g.id]);
    mockNow = new Date('2092-03-14T12:00:00.000Z');
    assert.deepStrictEqual(await listed(ids), [f.id, e.id, g.id], 'the first row ended: the second row (03-20) orders it');
    mockNow = new Date('2092-03-22T12:00:00.000Z');
    assert.deepStrictEqual(await listed(ids), [g.id], 'after its last row the event leaves the list');
  });

  await t.test('(2) several flagged (is_display) rows, one main row: the key picks the nearest upcoming flagged row', async () => {
    const e = await createEvent('two flagged', [{ start: '2092-04-01' }, { start: '2092-04-10' }]);
    const h = await createEvent('two other', [{ start: '2092-04-05' }]);
    const rows = await rowsOf(e.id);
    assert.deepStrictEqual(rows.map((r) => r.isDisplay), [true, true]);
    assert.strictEqual(rows.filter((r) => r.isMainSchedule).length, 1);
    assert.strictEqual(rows.find((r) => r.isMainSchedule)?.eventStartDate, '2092-04-01', 'the main row is the earliest start date');
    mockNow = new Date('2092-03-30T12:00:00.000Z');
    assert.deepStrictEqual(await listed([e.id, h.id], overlapsOn('2092-03-30', '2092-04-30')), [e.id, h.id]);
    mockNow = new Date('2092-04-03T12:00:00.000Z');
    assert.deepStrictEqual(await listed([e.id, h.id]), [h.id, e.id]);
  });

  await t.test('(3) an event row and a registration window: the list shows the event row, never the window', async () => {
    mockNow = new Date('2092-03-10T12:00:00.000Z');
    const e = await createEvent('three', [
      { start: '2092-05-01', end: '2092-05-10', stage: 'registration', title: 'Pendaftaran' },
      { start: '2092-05-20', stage: 'event', title: 'Hari acara' },
    ]);
    assert.deepStrictEqual(await listed([e.id], overlapsOn('2092-05-05')), [], 'the window day does not match');
    assert.deepStrictEqual(await listed([e.id], overlapsOn('2092-05-20')), [e.id]);
    const rows = await rowsOf(e.id);
    assert.strictEqual(rows.find((r) => r.stage === 'registration')?.displayStartDate, null);
  });

  await t.test('(4) a competition with only a registration window shows the end of registration as a dummy date', async () => {
    const e = await createEvent('four', [{ start: '2092-06-01', end: '2092-06-15', stage: 'registration', title: 'Pendaftaran lomba' }], { types: ['COMPETITION'] });
    assert.deepStrictEqual(await listed([e.id], overlapsOn('2092-06-02')), []);
    assert.deepStrictEqual(await listed([e.id], overlapsOn('2092-06-15')), [e.id]);
    const [row] = await rowsOf(e.id);
    assert.deepStrictEqual([row.displayStartDate, row.displayEndDate, row.displayIsDummy], ['2092-06-15', null, true]);
  });

  await t.test('(5) every row other shows like an event row', async () => {
    const e = await createEvent('five', [{ start: '2092-07-10', stage: 'other' }, { start: '2092-07-12', stage: 'other' }]);
    assert.deepStrictEqual(await listed([e.id], overlapsOn('2092-07-12')), [e.id]);
    const rows = await rowsOf(e.id);
    assert.deepStrictEqual(rows.map((r) => [r.isDisplay, r.displayIsDummy]), [[true, false], [true, false]]);
  });

  await t.test('(6) a non-competition event with an announcement and a preparation row: nearest upcoming, leaves the list after the last', async () => {
    const j = await createEvent('six', [{ start: '2092-08-20', stage: 'announcement' }, { start: '2092-08-10', stage: 'preparation' }]);
    const i = await createEvent('six other', [{ start: '2092-08-15' }]);
    mockNow = new Date('2092-08-01T12:00:00.000Z');
    assert.deepStrictEqual(await listed([j.id, i.id]), [j.id, i.id]);
    mockNow = new Date('2092-08-12T12:00:00.000Z');
    assert.deepStrictEqual(await listed([j.id, i.id]), [i.id, j.id], 'the preparation row ended: the announcement (08-20) orders it');
    mockNow = new Date('2092-08-25T12:00:00.000Z');
    assert.deepStrictEqual(await listed([j.id, i.id]), []);
  });

  await t.test('(7) the BUG-096 time-zone cutoff behaves as before: a far-west zone one local day behind UTC stays listed', async () => {
    const e = await createEvent('seven', [{ start: '2092-09-10', end: '2092-09-10', timezone: 'Pacific/Honolulu' }]);
    const jakarta = await createEvent('seven jakarta', [{ start: '2092-09-10', end: '2092-09-10', timezone: 'Asia/Jakarta' }]);
    mockNow = new Date('2092-09-11T05:00:00.000Z'); // UTC Sep 11 | Honolulu Sep 10 19:00 | Jakarta Sep 11 12:00
    assert.deepStrictEqual(await listed([e.id, jakarta.id]), [e.id]);
  });

  await t.test('(9) display_is_dummy: true for flagged registration, submission, announcement and preparation rows, false for event and other; a competition submission keeps its real dates', async () => {
    mockNow = new Date('2092-03-10T12:00:00.000Z');
    const expected: Array<[ScheduleStage, boolean]> = [['registration', true], ['submission', true], ['announcement', true], ['preparation', true], ['event', false], ['other', false]];
    for (const [stage, dummy] of expected) {
      const e = await createEvent(`nine ${stage}`, [{ start: '2092-10-01', end: '2092-10-05', stage }]);
      const [row] = await rowsOf(e.id);
      assert.strictEqual(row.isDisplay, true, stage);
      assert.strictEqual(row.displayIsDummy, dummy, stage);
    }
    const c = await createEvent('nine competition', [{ start: '2092-10-02', end: '2092-10-04', stage: 'submission' }], { types: ['COMPETITION'] });
    const [row] = await rowsOf(c.id);
    assert.deepStrictEqual([row.displayStartDate, row.displayEndDate], ['2092-10-02', '2092-10-04']);
  });

  await t.test('a vendor-only event is absent from the default list, and readable by slug and by id', async () => {
    mockNow = new Date('2092-03-10T12:00:00.000Z');
    const v = await createEvent('vendor only', [
      { start: '2092-11-01', end: '2092-11-10', stage: 'registration', title: 'Pendaftaran tenant' },
      { start: '2092-11-02', end: '2092-11-11', stage: 'registration', title: 'Daftar booth UMKM' },
    ]);
    const rows = await rowsOf(v.id);
    assert.deepStrictEqual(rows.map((r) => r.isDisplay), [false, false]);
    assert.deepStrictEqual(await listed([v.id]), []);
    assert.deepStrictEqual(await listed([v.id], overlapsOn('2092-11-05')), []);
    const bySlug = await gql<{ eventBySlug: { id: string } | null }>(`query($slug: String!) { eventBySlug(slug: $slug) { id } }`, { slug: v.slug });
    assert.strictEqual(bySlug.eventBySlug?.id, v.id);

    // Still visible to moderators: `Query.suggestedEventMatches` (moderator only) loads both events of a pending pair by id and applies
    // none of the default visibility conditions, so the vendor-only event (no flagged row) is returned with its unflagged rows.
    const suffix = `${Date.now()}-dfvendor`;
    const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-${suffix}`, platform: 'instagram', displayName: 'Flags Account', username: `flags_${suffix}` }).returning();
    const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://instagram.com/p/${suffix}`, publishedAt: new Date('2026-01-01T00:00:00Z') }).returning();
    const [moderator] = await db.insert(users).values({ email: `df-mod-${suffix}@test.com`, name: 'Moderator', role: 'moderator' }).returning();
    const other = await createEvent('vendor only pair', [{ start: '2092-11-03', stage: 'event', title: 'Acara' }]);
    const [pair] = await db.insert(eventMatchCandidates).values({ eventId: v.id, candidateEventId: other.id, score: 0.5, postId: post.id }).returning();
    try {
      mockUser = { userId: moderator.id, role: 'moderator' };
      const data = await gql<{ suggestedEventMatches: { edges: { node: { id: string; event: { id: string; schedules: { isDisplay: boolean }[] } } }[] } }>(
        `query { suggestedEventMatches(first: 1000) { edges { node { id event { id schedules { isDisplay } } } } } }`
      );
      const node = data.suggestedEventMatches.edges.map((e) => e.node).find((n) => n.id === pair.id);
      assert.strictEqual(node?.event.id, v.id, 'the moderator reads the vendor-only event');
      assert.deepStrictEqual(node?.event.schedules.map((r) => r.isDisplay), [false, false]);
    } finally {
      mockUser = null;
      await db.delete(eventMatchCandidates).where(eq(eventMatchCandidates.id, pair.id));
      await db.delete(posts).where(eq(posts.id, post.id));
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
      await db.delete(users).where(eq(users.id, moderator.id));
    }
  });

  await t.test('a non-competition event with registration plus announcement and no event row flags both (rule 5)', async () => {
    const e = await createEvent('rule five', [
      { start: '2092-12-01', end: '2092-12-05', stage: 'registration', title: 'Pendaftaran' },
      { start: '2092-12-20', stage: 'announcement' },
    ]);
    assert.deepStrictEqual((await rowsOf(e.id)).map((r) => r.isDisplay), [true, true]);
  });

  await t.test('times reaching the flags are normalized HH:MM:SS or null (a dropped value stays null)', async () => {
    const e = await createEvent('times', [{ start: '2093-01-10', startTime: '20:00:00' }, { start: '2093-01-10', startTime: null }]);
    const rows = await rowsOf(e.id);
    assert.deepStrictEqual(rows.map((r) => r.eventStartTime).sort(), ['20:00:00', null]);
    assert.strictEqual(rows.filter((r) => r.isMainSchedule).length, 1);
    mockNow = new Date('2093-01-01T12:00:00.000Z');
    assert.deepStrictEqual(await listed([e.id]), [e.id]);
  });
  await t.test('(10) a single exact date orders by the flagged row only: an unflagged earlier row of the same day never moves the event (s5, s6, s7)', async () => {
    mockNow = new Date('2092-07-01T12:00:00.000Z');
    // `a` has an unflagged registration row at 08:00 and its event row at 12:00; `b` has one event row at 09:00. Reading the flagged rows only: b, a.
    const a = await createEvent('exact a', [
      { start: '2092-07-10', startTime: '08:00:00', stage: 'registration', title: 'Pendaftaran' },
      { start: '2092-07-10', startTime: '12:00:00', stage: 'event', title: 'Acara A' },
    ]);
    const b = await createEvent('exact b', [{ start: '2092-07-10', startTime: '09:00:00', stage: 'event', title: 'Acara B' }]);
    assert.deepStrictEqual((await rowsOf(a.id)).map((r) => [r.stage, r.isDisplay]).sort(), [['event', true], ['registration', false]]);
    assert.deepStrictEqual(await listed([a.id, b.id], overlapsOn('2092-07-10')), [b.id, a.id]);
  });

  await t.test('(11) the weekly-calendar perDayLimit budget counts flagged rows only: an unflagged row never takes a day\'s place', async () => {
    mockNow = new Date('2092-08-01T12:00:00.000Z');
    // Budget 2 on 2092-08-10. The unflagged row of `p` is the earliest of the day (07:00); counted, it would rank first and push `r` out.
    const p = await createEvent('day p', [
      { start: '2092-08-10', startTime: '07:00:00', stage: 'registration', title: 'Pendaftaran' },
      { start: '2092-08-10', startTime: '10:00:00', stage: 'event', title: 'Acara P' },
    ]);
    const q = await createEvent('day q', [{ start: '2092-08-10', startTime: '11:00:00', stage: 'event', title: 'Acara Q' }]);
    const r = await createEvent('day r', [{ start: '2092-08-10', startTime: '12:00:00', stage: 'event', title: 'Acara R' }]);
    const data = await gql<{ events: { items: { id: string }[] } }>(
      `query Events($query: EventQueryConditionInput) { events(query: $query, limit: 1000, perDayLimit: 2) { items { id } } }`,
      { query: overlapsOn('2092-08-10') }
    );
    const ids = data.events.items.map((item) => item.id).filter((id) => [p.id, q.id, r.id].includes(id));
    assert.deepStrictEqual([...ids].sort(), [p.id, q.id].sort(), 'the two earliest flagged rows of the day fill the budget; the third is cut');
  });

  await t.test('(12) the role of the display indexes: the date predicate reads is_display rows through the partial indexes (schedule_display_date_idx, the GiST range index)', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'schedules' AND indexname IN ('schedule_display_date_idx', 'schedule_display_range_gist_idx')`
    );
    const byName = new Map((indexes as unknown as { indexname: string; indexdef: string }[]).map((r) => [r.indexname, r.indexdef]));
    assert.ok(byName.get('schedule_display_date_idx')?.includes('WHERE is_display'), 'schedule_display_date_idx is partial on is_display');
    assert.ok(byName.get('schedule_display_range_gist_idx')?.includes('gist') && byName.get('schedule_display_range_gist_idx')?.includes('WHERE is_display'), 'the GiST index is partial on is_display');
  });
});
