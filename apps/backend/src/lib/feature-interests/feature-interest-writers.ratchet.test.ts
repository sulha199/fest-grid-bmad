import test from 'node:test';
import * as assert from 'node:assert';
import { join, relative, sep } from 'path';
import { REPO_ROOT, collectFiles, extractCallArguments, isScriptSourceFile, type ScannedFile } from '../test-support/source-scan.js';

/**
 * Story 16.11 (A9, AD-74 rule 5; answers the Story 16.5 deferred finding). Rules, by regex scan of the non-test sources under
 * `apps/backend/src` (not an AST parse: a table built by code the patterns cannot see still passes):
 *  1. only `lib/feature-interests/feature-interest-store.ts` inserts into, updates or deletes from `featureInterests` (or `feature_interests` in raw SQL,
 *     also schema-qualified or quoted), and no other file uses the table object except in a `.from()` read (so an alias such as `const t = featureInterests` fails);
 *     The store's own writes are pinned too: exactly one insert and one delete of the table, no update, no raw write;
 *  2. only `lib/scout/sync-notification-interest.ts` passes the bell id to `setFeatureInterestRow`: no other file holds the literal `'scout_filter_notification'`
 *     next to the writer (`assert-settable-feature-id.ts` holds it only to refuse it), none names `SCOUT_NOTIFICATION_FEATURE_ID`, none imports the writer
 *     under another name (`setFeatureInterestRow as ...`), and every call of the writer outside the store passes a plain object literal (no spread, no argument built elsewhere);
 *  3. the sync assumes the caller holds `lockUserRow`: only `lib/scout/scout-filter-store.ts` (its two writers, delete-restore and the bell) may call it,
 *     and `lockUserRow(` comes before each call inside the same function.
 * Comments are stripped before matching, outside strings only.
 */
const STORE = 'apps/backend/src/lib/feature-interests/feature-interest-store.ts';
const SYNC = 'apps/backend/src/lib/scout/sync-notification-interest.ts';
const SCOUT_STORE = 'apps/backend/src/lib/scout/scout-filter-store.ts';
const ROOT_RELATIVE = 'apps/backend/src';
const ROOT = join(REPO_ROOT, ROOT_RELATIVE);
const SCAN_FLOOR = 300;

const ASSERT_ID = 'apps/backend/src/lib/feature-interests/assert-settable-feature-id.ts';
const BELL_LITERAL = /['"`]scout_filter_notification['"`]/;

const TABLE_WRITE = /\.\s*(?:insert|update|delete)\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/;
/** `insert into`, `update`, `delete from`, `merge into`, `truncate [table] [only]`, then an optional schema (quoted or not), then the table (quoted or not). */
const RAW_WRITE = /\b(?:insert\s+into|update|delete\s+from|merge\s+into|truncate(?:\s+table)?(?:\s+only)?)\s+(?:"?\w+"?\s*\.\s*)?"?feature_interests\b/i;
const BELL_ID = /scout_filter_notification|SCOUT_NOTIFICATION_FEATURE_ID|BELL_FEATURE_ID/;
const IMPORT_STATEMENT = /\bimport\s+(?:type\s+)?(?:[\w*\s,{}]*?)\s*from\s*['"][^'"]+['"]\s*;?/g;
const TABLE_READ = /\.\s*(?:from|innerJoin|leftJoin|rightJoin|fullJoin)\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/g;

/**
 * The source without comments. A comment marker inside a string or template literal is kept (a `sql` template holding a block-comment
 * opener cannot hide a real write after it). Known limit: a regular-expression literal that contains a quote character confuses the quote
 * tracking (the rest of the line may be read as a string); no file under the scan root has one next to these patterns, and the negative cases pin the rest.
 */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

const code = (f: ScannedFile): string => stripComments(f.content);

/** Files that write the table directly, or hold the table object in any form but a read (an alias, an argument, an export). */
export function findTableWriters(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => {
      const text = code(f);
      if (TABLE_WRITE.test(text) || RAW_WRITE.test(text)) return true;
      if (f.path === STORE) return false;
      const rest = text.replace(IMPORT_STATEMENT, '').replace(TABLE_READ, '');
      return /\bfeatureInterests\b/.test(rest);
    })
    .map((f) => f.path);
}

/** The second top-level argument of a call, given the text between its parentheses. */
function secondArgument(args: string): string {
  let depth = 0;
  let start = -1;
  for (let i = 0; i < args.length; i++) {
    const ch = args[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) {
      if (start === -1) start = i + 1;
      else return args.slice(start, i).trim();
    }
  }
  return start === -1 ? '' : args.slice(start).trim();
}

/** The argument text of every call of `setFeatureInterestRow(` in the (comment-free) text; the declaration itself is not a call. */
function writerCalls(text: string): string[] {
  const calls: string[] = [];
  const call = /\bsetFeatureInterestRow\s*\(/g;
  let hit: RegExpExecArray | null;
  while ((hit = call.exec(text)) !== null) {
    if (/\bfunction\s+$/.test(text.slice(0, hit.index))) continue;
    calls.push(extractCallArguments(text, hit.index + hit[0].length));
  }
  return calls;
}

/**
 * Files that could write the bell id through the single writer: a call whose arguments name the id (the literal or a constant), or any file
 * (other than `assert-settable-feature-id.ts`, which holds the literal only to REFUSE it and never touches the writer) that holds the literal
 * and also uses `setFeatureInterestRow` in any form, so an id kept in a local variable or imported under another name is caught too.
 */
export function findBellWriterCallers(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => {
      const text = code(f);
      if (writerCalls(text).some((args) => BELL_ID.test(args))) return true;
      return f.path !== ASSERT_ID && BELL_LITERAL.test(text) && /\bsetFeatureInterestRow\b/.test(text);
    })
    .map((f) => f.path);
}

/** Files that call the writer with an argument that is not a plain object literal (built elsewhere or spread), which the scan could not read. */
export function findOpaqueWriterCalls(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => writerCalls(code(f)).some((args) => {
      const arg = secondArgument(args);
      return !arg.startsWith('{') || arg.includes('...');
    }))
    .map((f) => f.path);
}

/** Files that take the bell id constant or the writer under another name, which would let the id reach the writer unseen. */
export function findBellIdEscapes(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => /\b(?:SCOUT_NOTIFICATION_FEATURE_ID|BELL_FEATURE_ID)\b/.test(code(f)) || /\bsetFeatureInterestRow\s+as\b/.test(code(f)))
    .map((f) => f.path);
}

/** Files that call the sync. */
export function findSyncCallers(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => /\bsyncScoutNotificationInterest\b/.test(code(f))).map((f) => f.path);
}

/** Number of calls of the sync in a text that do not have `lockUserRow(` earlier in the same function (the nearest `function` declaration before the call). */
export function countSyncCallsWithoutLock(text: string): number {
  let unlocked = 0;
  const call = /\bsyncScoutNotificationInterest\s*\(/g;
  let hit: RegExpExecArray | null;
  while ((hit = call.exec(text)) !== null) {
    const before = text.slice(0, hit.index);
    const functionStart = before.search(/\bfunction\s+\w+(?![\s\S]*\bfunction\s+\w+)/);
    if (!/\blockUserRow\s*\(/.test(before.slice(Math.max(functionStart, 0)))) unlocked++;
  }
  return unlocked;
}

/** How many calls of each kind a text makes (used to pin the store's own writes). */
export function countStoreWrites(text: string): { insert: number; update: number; delete: number; raw: number } {
  const count = (re: RegExp): number => (text.match(re) ?? []).length;
  return {
    insert: count(/\.\s*insert\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/g),
    update: count(/\.\s*update\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/g),
    delete: count(/\.\s*delete\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/g),
    raw: RAW_WRITE.test(text) ? 1 : 0,
  };
}

const files = collectFiles([ROOT], isScriptSourceFile);

test('the scan reads the right root', () => {
  console.log(`[ratchet] scanned ${files.length} files under ${ROOT_RELATIVE}`);
  assert.strictEqual(relative(REPO_ROOT, ROOT).split(sep).join('/'), ROOT_RELATIVE);
  assert.ok(files.length > SCAN_FLOOR, `the scan found only ${files.length} files: the root is wrong`);
  assert.ok(files.every((f) => f.path.startsWith(`${ROOT_RELATIVE}/`)), 'every scanned file is under the root');
  for (const known of [STORE, SYNC, SCOUT_STORE, 'apps/backend/src/schema/resolver-modules/users.ts']) assert.ok(files.some((f) => f.path === known), `the scan reaches ${known}`);
});

test('only feature-interest-store.ts writes feature_interests', () => {
  assert.deepStrictEqual(findTableWriters(files).filter((p) => p !== STORE), [], 'another file writes or holds feature_interests: go through setFeatureInterestRow');
  assert.ok(findTableWriters(files).includes(STORE), 'the store is seen writing, so the pattern still matches real code');
  assert.deepStrictEqual(countStoreWrites(code(files.find((f) => f.path === STORE)!)), { insert: 1, update: 0, delete: 1, raw: 0 }, 'the store has exactly one insert and one delete of feature_interests: a new write there is a new writer, add it here on purpose');
});

test('only sync-notification-interest.ts passes the bell id to setFeatureInterestRow', () => {
  assert.deepStrictEqual(findBellWriterCallers(files).filter((p) => p !== SYNC), [], 'the bell id is written only by syncScoutNotificationInterest');
  assert.ok(findBellWriterCallers(files).includes(SYNC), 'the sync is seen passing the id, so the pattern still matches real code');
  assert.deepStrictEqual(findOpaqueWriterCalls(files).filter((p) => p !== STORE), [], 'every call of the writer passes a plain object literal');
  // `assert-settable-feature-id.ts` is allowed by name: its private `BELL_FEATURE_ID` exists only to REFUSE the bell id in the general mutation and never reaches the writer.
  assert.deepStrictEqual(findBellIdEscapes(files).filter((p) => p !== SYNC && p !== ASSERT_ID), [], 'the bell id constant and the writer stay inside the sync');
  assert.ok(findBellIdEscapes(files).includes(SYNC), 'the sync is seen holding the constant');
});

test('only scout-filter-store.ts (which holds the user lock) calls the sync', () => {
  assert.deepStrictEqual(findSyncCallers(files).filter((p) => p !== SYNC), [SCOUT_STORE], 'a new caller of the sync must hold lockUserRow and be added here on purpose');
  const store = code(files.find((f) => f.path === SCOUT_STORE)!);
  assert.strictEqual((store.match(/\bsyncScoutNotificationInterest\s*\(/g) ?? []).length, 2, 'exactly the two known call sites (delete and restore, the bell)');
  assert.strictEqual(countSyncCallsWithoutLock(store), 0, 'lockUserRow( comes before each call of the sync inside the same function');
});

test('negative cases: a made-up offending source is caught', () => {
  const bad = (content: string): ScannedFile[] => [{ path: 'apps/backend/src/lib/made-up.ts', content }];
  const hit = ['apps/backend/src/lib/made-up.ts'];
  assert.deepStrictEqual(findTableWriters(bad('await db.insert(featureInterests).values({ userId })')), hit);
  assert.deepStrictEqual(findTableWriters(bad('await tx.delete(schema.featureInterests).where(x)')), hit);
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`DELETE FROM feature_interests WHERE true`)')), hit);
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`delete from public.feature_interests where true`)')), hit, 'schema-qualified');
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`INSERT INTO "public"."feature_interests" (user_id) values (1)`)')), hit, 'quoted and qualified');
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`update "feature_interests" set feature_id = 1`)')), hit, 'quoted');
  assert.deepStrictEqual(findTableWriters(bad("import { featureInterests } from '@festgrid/database';\nconst t = featureInterests;\nawait db.insert(t).values({})")), hit, 'an alias of the table');
  assert.deepStrictEqual(findTableWriters(bad("import { featureInterests } from '@festgrid/database';\nawait db.select().from(featureInterests);")), [], 'a read is fine');
  assert.deepStrictEqual(findTableWriters(bad("import { featureInterests } from '@festgrid/database';\nawait db.select().from(a).leftJoin(featureInterests, x);")), [], 'a join read is fine');
  assert.deepStrictEqual(findBellWriterCallers(bad("await setFeatureInterestRow(tx, { userId, featureId: 'scout_filter_notification', interested: true })")), hit);
  assert.deepStrictEqual(findBellWriterCallers(bad('await setFeatureInterestRow(tx, { userId, featureId: SCOUT_NOTIFICATION_FEATURE_ID, interested })')), hit);
  assert.deepStrictEqual(findBellWriterCallers(bad('await setFeatureInterestRow(db, { userId, featureId, interested })')), [], 'a variable id is the general mutation, which refuses the bell id');
  assert.deepStrictEqual(findBellIdEscapes(bad("import { SCOUT_NOTIFICATION_FEATURE_ID } from '../scout/sync-notification-interest.js';\nconst featureId = SCOUT_NOTIFICATION_FEATURE_ID;")), hit, 'the id through a variable');
  assert.deepStrictEqual(findBellIdEscapes(bad("import { setFeatureInterestRow as write } from './feature-interest-store.js';")), hit, 'an aliased import of the writer');
  assert.deepStrictEqual(findBellIdEscapes(bad("import { setFeatureInterestRow } from './feature-interest-store.js';")), [], 'the plain import is fine');
  assert.deepStrictEqual(findSyncCallers(bad('await syncScoutNotificationInterest(tx, userId);')), hit, 'a caller of the sync');
  assert.deepStrictEqual(findSyncCallers(bad('// syncScoutNotificationInterest is named in a comment only\nawait somethingElse(tx, userId);')), [], 'a comment is not a call');
  assert.deepStrictEqual(findSyncCallers(bad('await somethingElse(tx, userId);')), []);
  // round 3 additions
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`TRUNCATE TABLE feature_interests`)')), hit, 'truncate');
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`truncate only public.feature_interests`)')), hit, 'truncate, qualified');
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`MERGE INTO feature_interests t USING x ON true`)')), hit, 'merge');
  assert.deepStrictEqual(findTableWriters(bad('const q = sql`/* not a comment */`;\nawait db.execute(sql`delete from feature_interests`)')), hit, 'a write after a string that holds a comment opener');
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`select \'/*\' as x`);\nawait db.execute(sql`delete from feature_interests`);\n// */')), hit, 'a comment opener inside a template does not hide the write behind it');
  assert.deepStrictEqual(findTableWriters(bad('// delete from feature_interests in a comment\n/* update feature_interests */')), [], 'comments are not writes');
  assert.deepStrictEqual(findBellWriterCallers(bad("import { setFeatureInterestRow } from './feature-interest-store.js';\nconst id = 'scout_filter_notification';\nawait setFeatureInterestRow(tx, { userId, featureId: id, interested: true });")), hit, 'the literal kept in a variable');
  assert.deepStrictEqual(findBellWriterCallers(bad("import { BELL_FEATURE_ID } from './assert-settable-feature-id.js';\nawait setFeatureInterestRow(tx, { userId, featureId: BELL_FEATURE_ID, interested: true });")), hit, 'the id imported from the assert file');
  assert.deepStrictEqual(findBellWriterCallers([{ path: ASSERT_ID, content: "const BELL_FEATURE_ID = 'scout_filter_notification';" }]), [], 'the assert file holds the literal to refuse it');
  assert.deepStrictEqual(findBellIdEscapes(bad("import { BELL_FEATURE_ID } from './assert-settable-feature-id.js';")), hit, 'the assert file constant outside its file');
  assert.deepStrictEqual(findOpaqueWriterCalls(bad('await setFeatureInterestRow(tx, args);')), hit, 'an argument built elsewhere');
  assert.deepStrictEqual(findOpaqueWriterCalls(bad('await setFeatureInterestRow(tx, { ...args, interested: true });')), hit, 'a spread');
  assert.deepStrictEqual(findOpaqueWriterCalls(bad('await setFeatureInterestRow(db, { userId, featureId, interested });')), [], 'a plain object literal is fine');
  assert.deepStrictEqual(findOpaqueWriterCalls(bad('export async function setFeatureInterestRow(executor: X, args: Y) {}')), [], 'the declaration is not a call');
  assert.strictEqual(countSyncCallsWithoutLock('async function a() { await lockUserRow(tx, u); await syncScoutNotificationInterest(tx, u); }'), 0);
  assert.strictEqual(countSyncCallsWithoutLock('async function a() { await syncScoutNotificationInterest(tx, u); await lockUserRow(tx, u); }'), 1, 'the lock after the call does not count');
  assert.strictEqual(countSyncCallsWithoutLock('async function a() { await lockUserRow(tx, u); }\nasync function b() { await syncScoutNotificationInterest(tx, u); }'), 1, 'a lock in another function does not count');
  assert.deepStrictEqual(countStoreWrites('await tx.insert(featureInterests).values(x); await tx.delete(featureInterests); await tx.update(featureInterests).set(y);'), { insert: 1, update: 1, delete: 1, raw: 0 });
});
