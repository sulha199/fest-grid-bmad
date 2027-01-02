import test from 'node:test';
import * as assert from 'node:assert';
import { is, sql, SQL, getTableName, Column } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { events } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { SCOUT_CONDITION_FIELDS } from '@festgrid/domain/scout';
import { db } from '../../db/client.js';
import { buildDefaultEventDateOrder, buildEventFieldMap, buildEventListVisibilityConditions } from './event-list-conditions.js';
import { CATALOGUE_CHANGE_COLUMNS } from './catalogue-version.js';

// Story 16.3 (AC 5, AD-71 rule 5, readiness G1-5): keeps `CATALOGUE_CHANGE_COLUMNS` honest.
//
// It fails when (a) a field of `SCOUT_CONDITION_FIELDS`, the default visibility conditions or the default order reads a column that is
// missing from the list, and (b) the triggers in the database differ from the list.
//
// LIMIT OF THIS TEST (readiness G1-5): it covers the Scout fields, the default visibility and the default order ONLY. The other fields
// of the field map (description, isFree, venueType, adminArea, scheduleLocation, sourceSocialMediaAccountId, subscription match) are
// not covered, because Scout never reads them; a story that makes Scout read one extends the list and the triggers in a migration.
// A column this test finds that AD-71 rule 5 does not list is a change to the spine list: stop and ask the owner, do not add it silently.
//
// What the list reads is found by introspection of the real field map and the real order, not from a hand-kept copy.

type ColumnRef = { table: string; column: string; source: string };
type Lists = Record<string, string[]>;

/** The column names read, as `table.column`, that are missing from `list` (after generated columns are replaced by their sources). */
function findUncoveredColumns(read: ColumnRef[], list: Lists, generated: Record<string, Record<string, string[]>> = {}): ColumnRef[] {
  const uncovered: ColumnRef[] = [];
  for (const ref of read) {
    const sources = generated[ref.table]?.[ref.column];
    const effective = sources ? sources.map((column) => ({ ...ref, column })) : [ref];
    for (const item of effective) {
      if (item.column === 'id') continue; // an insert and a delete count, and an id never changes
      if (!(list[item.table] ?? []).includes(item.column)) uncovered.push(item);
    }
  }
  return uncovered;
}

/** Every Drizzle column found in a field map value: a column, the `{ latColumn, lngColumn }` pair, the descriptor objects, an SQL fragment. */
function collectColumns(value: unknown, source: string, out: ColumnRef[]): void {
  if (value == null) return;
  if (is(value, Column)) {
    out.push({ table: getTableName(value.table), column: value.name, source });
    return;
  }
  if (is(value, SQL)) {
    for (const chunk of (value as unknown as { queryChunks: unknown[] }).queryChunks) collectColumns(chunk, source, out);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectColumns(item, source, out);
    return;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const item of Object.values(value)) collectColumns(item, source, out);
  }
  // A table object (`table: schedules` of a descriptor), a string chunk and a parameter carry no column of their own.
}

const PAST_CUTOFF = { instant: '2037-01-01T00:00:00.000Z', hidePastEventsAfterDays: 3 };
const fieldMap = buildEventFieldMap({ userId: 'catalogue-column-test', pastCutoff: PAST_CUTOFF }) as Record<string, unknown>;

/** Story 18.1 (G3-1): a field the list reads that is not yet a Scout field (18.2 moves it into SCOUT_CONDITION_FIELDS). */
const EXTRA_READ_FIELDS = ['textSearch'];

/** Listed on purpose, but read by the list's JOINS (the post of an event, the main-schedule flag, a schedule's event), not by a field this test walks. */
const JOIN_KEYS = new Set(['events.post_id', 'schedules.event_id', 'schedules.is_main_schedule']);

/** `isReportedByCurrentUser` is the one named exception: the report check runs on every card read, so it is not part of the version. */
const NAMED_EXCEPTIONS = new Set(['isReportedByCurrentUser']);

function visibilityLeafFields(): string[] {
  const found = new Set<string>();
  const walk = (condition: unknown): void => {
    const node = condition as { conditions?: unknown[]; field?: string };
    if (node.conditions) node.conditions.forEach(walk);
    else if (node.field) found.add(node.field);
  };
  for (const userId of ['catalogue-column-test', null]) {
    buildEventListVisibilityConditions({ hidePastEventsAfterDays: 3, userId, now: new Date('2037-01-01T00:00:00Z') }).forEach(walk);
  }
  return [...found];
}

function readByTheList(): ColumnRef[] {
  const read: ColumnRef[] = [];
  for (const field of SCOUT_CONDITION_FIELDS) {
    assert.ok(field in fieldMap, `the field map has no entry for the Scout field "${field}"`);
    collectColumns(fieldMap[field], `Scout field ${field}`, read);
  }
  for (const field of EXTRA_READ_FIELDS) {
    assert.ok(field in fieldMap, `the field map has no entry for the extra field "${field}"`);
    collectColumns(fieldMap[field], `field ${field}`, read);
  }
  for (const field of visibilityLeafFields()) {
    if (NAMED_EXCEPTIONS.has(field)) continue;
    assert.ok(field in fieldMap, `the field map has no entry for the default-visibility field "${field}"`);
    collectColumns(fieldMap[field], `default visibility ${field}`, read);
  }
  collectColumns(activeOnly(events), 'default visibility (active events only)', read);
  // The default order: rendered to text, read for the columns it names (the s2 to s4 and s8 aliases are raw text of `nextSortTimestampSql`).
  const rendered = new PgDialect().sqlToQuery(buildDefaultEventDateOrder('2037-01-01')).sql;
  for (const match of rendered.matchAll(/"(events|schedules|posts)"\."(\w+)"/g)) read.push({ table: match[1], column: match[2], source: 'default order' });
  for (const match of rendered.matchAll(/\bs[2348]\.(\w+)/g)) read.push({ table: 'schedules', column: match[1], source: 'default order' });
  return read;
}

/** Generated columns and the real columns of their table their expression reads, from the database (a new generated column needs no mapping here). */
async function generatedColumnSources(): Promise<Record<string, Record<string, string[]>>> {
  const generated = (await db.execute(sql`select table_name, column_name, generation_expression from information_schema.columns where table_schema = 'public' and is_generated = 'ALWAYS' and table_name in ('events', 'schedules', 'posts')`)) as unknown as Array<{ table_name: string; column_name: string; generation_expression: string }>;
  const result: Record<string, Record<string, string[]>> = {};
  for (const row of generated) {
    const columns = (await db.execute(sql`select column_name from information_schema.columns where table_schema = 'public' and table_name = ${row.table_name} and is_generated = 'NEVER'`)) as unknown as Array<{ column_name: string }>;
    const sources = columns.map((c) => c.column_name).filter((name) => new RegExp(`\\b${name}\\b`).test(row.generation_expression));
    assert.ok(sources.length > 0, `generated column ${row.table_name}.${row.column_name} reads no real column?`);
    (result[row.table_name] ??= {})[row.column_name] = sources;
  }
  return result;
}

test('every column the Scout fields, the default visibility and the default order read is in CATALOGUE_CHANGE_COLUMNS', async () => {
  const read = readByTheList();
  assert.ok(read.length >= 15, `the introspection found only ${read.length} columns`);
  const generated = await generatedColumnSources();
  assert.ok(generated.schedules?.display_start_date, 'the generated display columns of schedules are seen');
  const uncovered = findUncoveredColumns(read, CATALOGUE_CHANGE_COLUMNS, generated);
  assert.deepStrictEqual(
    uncovered.map((u) => `${u.table}.${u.column} (read by: ${u.source})`),
    [],
    'extend CATALOGUE_CHANGE_COLUMNS and the three UPDATE triggers in a new migration (an AD-71 rule 5 change: ask the owner first), or raise EVENT_SEARCH_RULES_VERSION when the change is not a column'
  );
  // every listed column is read by something this test knows about (the list holds no stale name)
  const readNames = new Set(read.flatMap((r) => (generated[r.table]?.[r.column] ?? [r.column]).map((c) => `${r.table}.${c}`)));
  for (const [table, columns] of Object.entries(CATALOGUE_CHANGE_COLUMNS)) {
    for (const column of columns) {
      if (JOIN_KEYS.has(`${table}.${column}`)) continue;
      assert.ok(readNames.has(`${table}.${column}`), `${table}.${column} is listed but nothing the test reads uses it`);
    }
  }
});

test('the test can fail: a column removed from the list, a field added to the read set', () => {
  const read: ColumnRef[] = [
    { table: 'events', column: 'event_name', source: 'a' },
    { table: 'schedules', column: 'stage', source: 'b' },
    { table: 'schedules', column: 'display_start_date', source: 'c' },
  ];
  const generated = { schedules: { display_start_date: ['is_display', 'stage'] } };
  const full: Lists = { events: ['event_name'], schedules: ['stage', 'is_display'], posts: [] };
  assert.deepStrictEqual(findUncoveredColumns(read, full, generated), []);
  const withoutName: Lists = { ...full, events: [] };
  assert.deepStrictEqual(findUncoveredColumns(read, withoutName, generated).map((u) => u.column), ['event_name']);
  const withoutSource: Lists = { ...full, schedules: ['stage'] };
  assert.deepStrictEqual(findUncoveredColumns(read, withoutSource, generated).map((u) => u.column), ['is_display']);
  const withoutTitle: Lists = { ...full, schedules: [...full.schedules] };
  assert.deepStrictEqual(findUncoveredColumns([{ table: 'schedules', column: 'title', source: 'textSearch' }], withoutTitle, generated).map((u) => u.column), ['title']);
  const withFakeField = [...read, { table: 'posts', column: 'content', source: 'fake field' }];
  assert.deepStrictEqual(findUncoveredColumns(withFakeField, full, generated).map((u) => `${u.table}.${u.column}`), ['posts.content']);
});

test('the introspection sees what it should: the nine Scout fields reach the columns of the contract', () => {
  const names = new Set(readByTheList().map((r) => `${r.table}.${r.column}`));
  for (const expected of ['events.types', 'events.categories', 'events.event_name', 'events.location', 'posts.hashtags', 'schedules.performers', 'schedules.latitude', 'schedules.longitude', 'schedules.display_start_date', 'schedules.date_precision', 'schedules.timezone', 'schedules.event_end_time', 'schedules.event_start_time', 'events.deleted_at', 'schedules.title']) {
    assert.ok(names.has(expected), `${expected} was not found by the introspection`);
  }
});

test('the triggers in the database carry exactly CATALOGUE_CHANGE_COLUMNS, and there are exactly five', async () => {
  const rows = (await db.execute(sql`select t.tgname, c.relname as tbl, pg_get_triggerdef(t.oid) as def from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid = 'public.record_event_catalogue_change'::regproc and not t.tgisinternal order by t.tgname`)) as unknown as Array<{ tgname: string; tbl: string; def: string }>;
  assert.deepStrictEqual(rows.map((r) => `${r.tgname}@${r.tbl}`), [
    'trg_events_catalogue_insert_delete@events',
    'trg_events_catalogue_update@events',
    'trg_posts_catalogue_update@posts',
    'trg_schedules_catalogue_insert_delete@schedules',
    'trg_schedules_catalogue_update@schedules',
  ]);
  for (const row of rows.filter((r) => r.tgname.endsWith('_insert_delete'))) {
    assert.match(row.def, /AFTER INSERT OR DELETE ON/);
    assert.match(row.def, /FOR EACH ROW/);
  }
  for (const table of ['events', 'schedules', 'posts'] as const) {
    const row = rows.find((r) => r.tbl === table && r.tgname.endsWith('_update'))!;
    assert.match(row.def, /FOR EACH ROW/);
    const updateOf = /AFTER UPDATE OF ([^]*?) ON /.exec(row.def)?.[1].split(',').map((c) => c.trim()) ?? [];
    assert.deepStrictEqual([...updateOf].sort(), [...CATALOGUE_CHANGE_COLUMNS[table]].sort(), `${table}: UPDATE OF list`);
    const pairs = [...row.def.matchAll(/old\.(\w+) IS DISTINCT FROM new\.(\w+)/g)];
    assert.ok(pairs.every((p) => p[1] === p[2]), `${table}: WHEN compares each column with itself`);
    assert.deepStrictEqual(pairs.map((p) => p[1]).sort(), [...CATALOGUE_CHANGE_COLUMNS[table]].sort(), `${table}: WHEN list`);
  }
});
