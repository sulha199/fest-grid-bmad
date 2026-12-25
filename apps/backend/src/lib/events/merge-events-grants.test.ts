import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Story 12.1, AC 10 -- `mergeEvents` runs in production as `dedup_review_apply`, whose write grants are an explicit list
// (docs/infrastructure/3-database.md, "Write access for the dedup review apply"). A table `mergeEvents` writes that the list does not name
// makes every AI-reviewed merge fail with a permission error and roll back. This test reads both as text and fails on the difference.

// The backend tests run with the working directory `apps/backend` (as `corrections.test.ts` relies on).
const backendRoot = process.cwd();
const repoRoot = join(backendRoot, '..', '..');

/** Tables passed to `.update(`, `.insert(` or `.delete(` inside the body of `mergeEvents` (undo is a moderator action, checked apart). */
function tablesWritten(source: string): { update: Set<string>; insert: Set<string>; delete: Set<string> } {
  const out = { update: new Set<string>(), insert: new Set<string>(), delete: new Set<string>() };
  for (const match of source.matchAll(/\.(update|insert|delete)\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/g)) {
    out[match[1] as 'update' | 'insert' | 'delete'].add(match[2]);
  }
  return out;
}

function toTableName(identifier: string): string {
  return identifier.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** The table names in `` `UPDATE` on `a`, `b` and `c` `` (and the same for INSERT) of the documented paragraph. */
function documentedTables(doc: string, privilege: 'UPDATE' | 'INSERT'): Set<string> {
  const section = doc.slice(doc.indexOf('## Write access for the dedup review apply'), doc.indexOf('## Write access for data scripts'));
  const sentence = section.match(new RegExp('`' + privilege + '` on ([^;.]*)'))?.[1] ?? '';
  const names = Array.from(sentence.matchAll(/`([a-z_]+)`/g)).map((m) => m[1]);
  return new Set(names);
}

test('every table mergeEvents writes is named in the documented dedup_review_apply grants', () => {
  const source = readFileSync(join(backendRoot, 'src', 'lib', 'events', 'merge-events.ts'), 'utf8');
  const mergeBody = source.slice(source.indexOf('export async function mergeEvents('), source.indexOf('export async function undoEventMerge('));
  const undoBody = source.slice(source.indexOf('export async function undoEventMerge('));
  const doc = readFileSync(join(repoRoot, 'docs', 'infrastructure', '3-database.md'), 'utf8');

  const documentedUpdate = documentedTables(doc, 'UPDATE');
  const documentedInsert = documentedTables(doc, 'INSERT');
  assert.ok(documentedUpdate.has('events') && documentedInsert.has('schedules'), 'the documented lists were parsed');

  const written = tablesWritten(mergeBody);
  assert.strictEqual(written.delete.size, 0, 'mergeEvents never deletes: the role has no DELETE');
  for (const table of written.update) {
    assert.ok(documentedUpdate.has(toTableName(table)), `mergeEvents updates ${table}, which the documented UPDATE list does not name`);
  }
  for (const table of written.insert) {
    assert.ok(documentedInsert.has(toTableName(table)), `mergeEvents inserts into ${table}, which the documented INSERT list does not name`);
  }
  assert.ok(written.update.has('registrationOptions'), 'the Story 12.1 step is seen by this scan');

  // The one undo-only exception: the role never undoes a merge (a moderator does, as the owner role).
  // Story 11.35: it also deletes the copied month rows of the journal (`schedules`, owner role, no new grant for `dedup_review_apply`).
  assert.deepStrictEqual([...tablesWritten(undoBody).delete].sort(), ['eventSlugAliases', 'schedules']);
});

test('every table refreshEventDerivedFields writes (it runs at the end of mergeEvents) is granted, or named in the owner-run grant paragraph (Story 11.13)', () => {
  const source = readFileSync(join(backendRoot, 'src', 'lib', 'events', 'refresh-event-derived-fields.ts'), 'utf8');
  const doc = readFileSync(join(repoRoot, 'docs', 'infrastructure', '3-database.md'), 'utf8');
  assert.ok(readFileSync(join(backendRoot, 'src', 'lib', 'events', 'merge-events.ts'), 'utf8').includes('refreshEventDerivedFields('), 'mergeEvents calls the refresh');
  const paragraph = doc.match(/\*\s+\*\*Owner-run grant for Story 11\.13[^\n]*/)?.[0] ?? '';
  const ownerRun = new Set(Array.from(paragraph.matchAll(/GRANT UPDATE ON ([a-z_]+) TO dedup_review_apply/g)).map((m) => m[1]));
  const documentedUpdate = documentedTables(doc, 'UPDATE');
  const written = tablesWritten(source);
  assert.deepStrictEqual([...written.insert, ...written.delete], [], 'the refresh never inserts or deletes: the role has neither');
  assert.ok(written.update.has('schedules') && written.update.has('events'), 'the scan sees the refresh writes');
  for (const table of written.update) {
    const name = toTableName(table);
    assert.ok(documentedUpdate.has(name) || ownerRun.has(name), `the refresh updates ${table}, which neither the UPDATE list nor the owner-run grant names`);
  }
});

test('the scan itself catches an undocumented table', () => {
  const written = tablesWritten('await executor.update(brandNewTable).set({});');
  assert.deepStrictEqual([...written.update], ['brandNewTable']);
  assert.ok(!documentedTables('## Write access for the dedup review apply\n`UPDATE` on `events`;\n## Write access for data scripts', 'UPDATE').has('brand_new_table'));
});
