import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { activeOnly, buildDrizzleWhere } from '@festgrid/graphql-select';
import type { QueryCondition } from '@festgrid/domain/query';
import { db } from '../../db/client.js';
import { buildEventFieldMap, mainSchedulesOnly } from './event-list-conditions.js';
import { buildPipelineConditions } from '../discovery/read-pipeline.js';

// Story 18.1 (AC 1, 2, 5, 7, 3, 8): the `textSearch` leaf against a real database, parity with the old leaves, the migration objects.
// Fictional unique values under one prefix; everything created is deleted (row-count ratchet).
const P = 'tsq18zx';
const CUTOFF = { instant: '2037-01-01T00:00:00.000Z', hidePastEventsAfterDays: 3 };
const leaf = (value: unknown): QueryCondition => ({ field: 'textSearch', operator: 'contains', value } as QueryCondition);

type Sched = { title?: string | null; performers?: string[] | null; main?: boolean; display?: boolean };
// `events.location` is NOT NULL in the schema (the story text said nullable): "no location" is the empty string.
type Fixture = { name: string; location?: string; deleted?: boolean; rows: Sched[] };
const FIXTURES: Record<string, Fixture> = {
  byName: { name: `${P} Harbour Fest`, location: 'Nowhere', rows: [{}] },
  byLocation: { name: `${P} plain`, location: `${P} Quayside Hall`, rows: [{}] },
  byNonMainTitle: { name: `${P} a`, location: 'Nowhere', rows: [{ main: true, title: 'Opening' }, { main: false, title: `Workshop ${P}titleword` }] },
  byNonMainPerformer: { name: `${P} b`, location: 'Nowhere', rows: [{ main: true, performers: ['Someone'] }, { main: false, display: false, performers: ['Dua', `Zed ${P}performer`] }] },
  twoMatches: { name: `${P} c`, location: 'Nowhere', rows: [{ title: `${P}twice one` }, { title: `${P}twice two`, main: false }] },
  noLocation: { name: `${P} d`, location: '', rows: [{ title: null, performers: null }] },
  deletedByName: { name: `${P} deletedword`, location: 'Nowhere', deleted: true, rows: [{}] },
  splitPerformers: { name: `${P} e`, location: 'Nowhere', rows: [{ performers: ['alpha', 'bravo'] }] },
};

async function withFixtures(t: test.TestContext): Promise<Map<string, string>> {
  await db.delete(events).where(like(events.eventName, `${P}%`));
  const ids = new Map<string, string>();
  // Registered before the inserts: a failing insert must not leave rows behind (row-count ratchet). Schedules go with their events.
  t.after(async () => { await db.delete(events).where(like(events.eventName, `${P}%`)); });
  for (const [key, f] of Object.entries(FIXTURES)) {
    const [event] = await db.insert(events).values({ eventName: f.name, location: f.location ?? '', deletedAt: f.deleted ? new Date() : null }).returning();
    ids.set(key, event.id);
    for (const [i, row] of f.rows.entries()) {
      await db.insert(schedules).values({
        eventId: event.id, eventStartDate: '2037-05-01', isMainSchedule: row.main ?? i === 0, isDisplay: row.display ?? true,
        title: row.title ?? null, performers: row.performers ?? null,
      });
    }
  }
  return ids;
}

/** The ids of the fixtures a condition returns, through the real field map and the default-view `activeOnly`. */
async function run(ids: Map<string, string>, condition: QueryCondition, opts: { includeDeleted?: boolean } = {}): Promise<string[]> {
  const fieldMap = buildEventFieldMap({ userId: null, pastCutoff: CUTOFF, excludesDeletedEvents: !opts.includeDeleted });
  const where = buildDrizzleWhere(condition, fieldMap);
  const all = and(where, inArray(events.id, [...ids.values()]), opts.includeDeleted ? undefined : activeOnly(events));
  const rows = await db.select({ id: events.id }).from(events).leftJoin(schedules, mainSchedulesOnly).where(all);
  const back = new Map([...ids].map(([k, v]) => [v, k]));
  return [...new Set(rows.map((r) => back.get(r.id)!))].sort();
}

test('AC 1: name, location, non-main title, non-main performer; once per event; case-insensitive', async (t) => {
  const ids = await withFixtures(t);
  assert.deepStrictEqual(await run(ids, leaf('HARBOUR fest')), ['byName']);
  assert.deepStrictEqual(await run(ids, leaf('quayside')), ['byLocation']);
  assert.deepStrictEqual(await run(ids, leaf(`${P}TITLEWORD`)), ['byNonMainTitle']);
  assert.deepStrictEqual(await run(ids, leaf(`${P}performer`)), ['byNonMainPerformer']);
  assert.deepStrictEqual(await run(ids, leaf(`${P}twice`)), ['twoMatches']);
  assert.deepStrictEqual(await run(ids, leaf(P)), Object.keys(FIXTURES).filter((k) => k !== 'deletedByName').sort());
});

test('a word of one or two characters finds the same parts (the EXISTS shape): name, location, any title, any performer, once', async (t) => {
  const ids = await withFixtures(t);
  assert.deepStrictEqual(await run(ids, leaf('AR')), ['byName']);
  assert.deepStrictEqual(await run(ids, leaf('qu')), ['byLocation']);
  assert.deepStrictEqual(await run(ids, leaf('OP')), ['byNonMainTitle']);
  assert.deepStrictEqual(await run(ids, leaf('du')), ['byNonMainPerformer']);
  assert.deepStrictEqual(await run(ids, leaf('zx')), Object.keys(FIXTURES).filter((k) => k !== 'deletedByName').sort());
  assert.deepStrictEqual(await run(ids, leaf('zx'), { includeDeleted: true }), Object.keys(FIXTURES).sort());
  assert.deepStrictEqual(await run(ids, leaf('a\nb')), []);
  assert.deepStrictEqual(await run(ids, { operator: 'not', conditions: [leaf('zx')] } as QueryCondition), []);
});

test('NULL title, performers and location never match and never error', async (t) => {
  const ids = await withFixtures(t);
  assert.deepStrictEqual(await run(ids, leaf('zzznomatch')), []);
});

test('a line break in the word cannot match across two performer names', async (t) => {
  const ids = await withFixtures(t);
  assert.deepStrictEqual(await run(ids, leaf('alpha\nbravo')), []);
  assert.deepStrictEqual(await run(ids, leaf('alpha')), ['splitPerformers']);
});

test('unhappy path: a blank or non-string value matches nothing', async (t) => {
  const ids = await withFixtures(t);
  for (const value of ['', '  ', 7, null]) assert.deepStrictEqual(await run(ids, leaf(value)), []);
});

test('deleted events: hidden in the default view, found when the caller reads deleted events', async (t) => {
  const ids = await withFixtures(t);
  assert.deepStrictEqual(await run(ids, leaf('deletedword')), []);
  assert.deepStrictEqual(await run(ids, leaf('deletedword'), { includeDeleted: true }), ['deletedByName']);
});

test('through buildPipelineConditions (the Discovery read)', async (t) => {
  const ids = await withFixtures(t);
  const { where } = buildPipelineConditions({ userId: null, now: new Date('2037-04-01T00:00:00Z'), timezone: 'UTC', list: 'ANYTIME', extraCondition: leaf(`${P}titleword`) });
  const rows = await db.select({ id: events.id }).from(events).where(and(where, inArray(events.id, [...ids.values()])));
  assert.deepStrictEqual(rows.map((r) => r.id), [ids.get('byNonMainTitle')]);
});

test('AC 5, 7: parity with the old name, performers and location condition; negated leaf keeps events with no location', async (t) => {
  const ids = await withFixtures(t);
  const old = (word: string): QueryCondition => ({ operator: 'or', conditions: [
    { field: 'eventName', operator: 'contains', value: word },
    { field: 'performers', operator: 'contains', value: word },
    { field: 'location', operator: 'contains', value: word },
  ] });
  for (const word of ['Harbour', 'Quayside', 'Someone', 'Nowhere', P, 'plain', 'zzz']) {
    const before = await run(ids, old(word));
    const after = await run(ids, leaf(word));
    for (const key of before) assert.ok(after.includes(key), `"${word}": the new leaf lost ${key}`);
  }
  // The old negated form: `events.location` is NOT NULL, so "no location" is '' and the old OR is plainly false for that row (its
  // performers are NULL, `ILIKE` on NULL is NULL, COALESCE turns the group's NULL into false), NOT of it is TRUE and the group keeps the row;
  // a row whose OTHER parts match is dropped in both forms. Recorded by running it:
  const negOld = await run(ids, { operator: 'not', conditions: [old('Nowhere')] });
  const negNew = await run(ids, { operator: 'not', conditions: [leaf('Nowhere')] });
  assert.ok(negNew.includes('noLocation'), 'the negated new leaf keeps the event with no location');
  assert.ok(negOld.includes('noLocation'), `old negated form (recorded): ${JSON.stringify(negOld)}`);
});

test('migration 0121: function is IMMUTABLE, indexes exist with the partial predicate, trigger lists title', async () => {
  const fn = (await db.execute(sql`select provolatile, proparallel from pg_proc where oid = 'public.schedule_performers_search_text(text[])'::regprocedure`)) as unknown as Array<{ provolatile: string; proparallel: string }>;
  assert.strictEqual(fn[0].provolatile, 'i');
  assert.strictEqual(fn[0].proparallel, 's');
  const idx = (await db.execute(sql`select indexname, indexdef from pg_indexes where indexname in ('idx_events_location_trgm','idx_schedules_title_trgm','idx_schedules_performers_trgm') order by indexname`)) as unknown as Array<{ indexname: string; indexdef: string }>;
  assert.strictEqual(idx.length, 3);
  const def = Object.fromEntries(idx.map((r) => [r.indexname, r.indexdef]));
  assert.match(def.idx_events_location_trgm, /gin_trgm_ops\) WHERE \(deleted_at IS NULL\)/);
  assert.doesNotMatch(def.idx_schedules_title_trgm, /WHERE/);
  assert.match(def.idx_schedules_performers_trgm, /schedule_performers_search_text\(performers\)/);
  const trg = (await db.execute(sql`select pg_get_triggerdef(oid) as d from pg_trigger where tgname = 'trg_schedules_catalogue_update'`)) as unknown as Array<{ d: string }>;
  assert.match(trg[0].d, /UPDATE OF [^]*\btitle\b[^]* ON /);
  // Postgres stores the row-tuple comparison as an OR of per-column tests: `title` must be compared on the OLD and the NEW side in WHEN
  const when = trg[0].d.slice(trg[0].d.search(/\bWHEN\b/i));
  assert.match(when, /\bold\.title IS DISTINCT FROM new\.title\b/i);
});
