import test from 'node:test';
import * as assert from 'node:assert';
import { is, SQL, Column, getTableName } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { buildDrizzleWhere } from '@festgrid/graphql-select';
import { buildTextSearchCondition, buildTextSearchDescriptor, normalizeTextSearchWord, TEXT_SEARCH_COLUMNS } from './event-text-search.js';
import { buildEventFieldMap } from './event-list-conditions.js';
import { collectFiles, isScriptSourceFile } from '../test-support/source-scan.js';

// Story 18.1 (AD-77): the SQL of the `textSearch` leaf, rendered, and the field-map guard (AC 2, 4).
const dialect = new PgDialect();
const render = (q: SQL) => dialect.sqlToQuery(q);
const CUTOFF = { instant: '2037-01-01T00:00:00.000Z', hidePastEventsAfterDays: 3 };

test('three characters or more: one id array of two selects, UNION ALL, never a UNION, one bound pattern per part', () => {
  const q = render(buildTextSearchCondition('Jazz'));
  assert.match(q.sql, /"events"\."id" = ANY \(ARRAY\(/);
  assert.strictEqual(q.sql.match(/\bUNION ALL\b/g)?.length, 1);
  assert.strictEqual(q.sql.replace(/UNION ALL/g, '').match(/\bUNION\b/g), null);
  assert.strictEqual(q.sql.match(/\bSELECT\b/g)?.length, 2);
  assert.ok(!/\bEXISTS\b/.test(q.sql));
  assert.deepStrictEqual(q.params, ['%Jazz%', '%Jazz%', '%Jazz%', '%Jazz%']);
  assert.match(q.sql, /public\.schedule_performers_search_text\(s\.performers\) ILIKE/);
});

test('fewer than three characters: read on the event row, no id set, no array', () => {
  for (const word of ['ev', 'a', '', '\n']) {
    const q = render(buildTextSearchCondition(word, { excludesDeletedEvents: true }));
    assert.match(q.sql, /^\("events"\."event_name" ILIKE \$1 OR "events"\."location" ILIKE \$2 OR EXISTS \(/);
    assert.ok(!/ANY|ARRAY|UNION|deleted_at/i.test(q.sql), q.sql);
    assert.strictEqual(q.params.length, 4);
  }
  // three characters is the first length a trigram index can answer; the length counts characters, not UTF-16 units
  assert.match(render(buildTextSearchCondition('abc')).sql, /ANY/);
  assert.match(render(buildTextSearchCondition('\u{1F3B5}\u{1F3B6}')).sql, /EXISTS/);
});

test('excludesDeletedEvents adds the predicate to the event select of the id array only', () => {
  assert.strictEqual(render(buildTextSearchCondition('xyz')).sql.includes('deleted_at'), false);
  const q = render(buildTextSearchCondition('xyz', { excludesDeletedEvents: true }));
  assert.strictEqual(q.sql.match(/e\.deleted_at IS NULL/g)?.length, 1);
  assert.ok(!/s\.deleted_at/.test(q.sql));
});

test('a line break in the word becomes one space; % and _ pass through', () => {
  assert.strictEqual(normalizeTextSearchWord('a\r\n\nb'), 'a b');
  assert.deepStrictEqual(render(buildTextSearchCondition('a\nb')).params[0], '%a b%');
  assert.deepStrictEqual(render(buildTextSearchCondition('50%_x')).params[0], '%50%_x%');
});

test('the columns list equals the columns the rendered SQL names', () => {
  const listed = new Set(TEXT_SEARCH_COLUMNS.map((c) => { assert.ok(is(c, Column)); return `${getTableName(c.table)}.${c.name}`; }));
  for (const word of ['x', 'xyz']) {
    const text = render(buildTextSearchCondition(word, { excludesDeletedEvents: true })).sql;
    const named = new Set<string>();
    for (const m of text.matchAll(/\b([es])\.(\w+)/g)) named.add(`${m[1] === 'e' ? 'events' : 'schedules'}.${m[2]}`);
    for (const m of text.matchAll(/"(events|schedules)"\."(\w+)"/g)) named.add(`${m[1]}.${m[2]}`);
    for (const key of ['events.id', 'schedules.event_id', 'events.deleted_at']) named.delete(key);
    assert.deepStrictEqual([...listed].sort(), [...named].sort(), `word "${word}"`);
  }
  assert.deepStrictEqual(buildTextSearchDescriptor().columns, TEXT_SEARCH_COLUMNS);
});

test('every field map answers textSearch, under every input', () => {
  for (const userId of ['u', null]) {
    for (const excludesDeletedEvents of [true, false]) {
      const map = buildEventFieldMap({ userId, pastCutoff: CUTOFF, excludesDeletedEvents });
      const where = buildDrizzleWhere({ field: 'textSearch', operator: 'contains', value: 'abc' }, map);
      assert.ok(where, 'textSearch compiled to SQL (an unknown field is dropped and matches everything)');
      assert.match(render(where).sql, /ANY/);
    }
  }
});

/** Non-test calls of `buildDrizzleWhere(` whose file does not build its map with `buildEventFieldMap(` or passes another map. */
function findUnsafeFieldMapUses(files: { path: string; content: string }[]): string[] {
  const bad: string[] = [];
  for (const file of files) {
    if (file.path.endsWith('event-list-conditions.ts')) continue;
    const calls = [...file.content.matchAll(/^[^/*\n]*buildDrizzleWhere\(([^;]*?),\s*(\w+)\s*\)/gm)];
    for (const call of calls) {
      const usesEventMap = new RegExp(`\\b${call[2]}\\s*=\\s*buildEventFieldMap\\(`).test(file.content);
      if (!usesEventMap) bad.push(`${file.path}: map "${call[2]}" does not come from buildEventFieldMap`);
    }
  }
  return bad;
}

test('ratchet: every buildDrizzleWhere caller in apps/backend uses the map of buildEventFieldMap', () => {
  const files = collectFiles([`${process.cwd()}/src`], isScriptSourceFile).filter((f) => /buildDrizzleWhere\(/.test(f.content));
  assert.ok(files.length >= 2);
  assert.deepStrictEqual(findUnsafeFieldMapUses(files), []);
});

test('the ratchet can fail: a map defined elsewhere, and a map with no textSearch', () => {
  const elsewhere = { path: 'x.ts', content: 'const myMap = { eventName: events.eventName };\nconst w = buildDrizzleWhere(cond, myMap);' };
  assert.strictEqual(findUnsafeFieldMapUses([elsewhere]).length, 1);
  const ok = { path: 'y.ts', content: 'const fieldMap = buildEventFieldMap({ userId });\nconst w = buildDrizzleWhere(cond, fieldMap);' };
  assert.deepStrictEqual(findUnsafeFieldMapUses([ok]), []);
  const noTextSearch = { eventName: {} };
  assert.strictEqual(buildDrizzleWhere({ field: 'textSearch', operator: 'contains', value: 'a' }, noTextSearch), undefined);
});
