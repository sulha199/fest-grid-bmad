import test from 'node:test';
import * as assert from 'node:assert';
import { join, relative, sep } from 'path';
import { REPO_ROOT, collectFiles, extractCallArguments, isScriptSourceFile, type ScannedFile } from '../test-support/source-scan.js';

/**
 * Story 16.11 (A9, AD-74 rule 5; answers the Story 16.5 deferred finding). Rules, by regex scan of the non-test sources under
 * `apps/backend/src` (not an AST parse: a table built by code the patterns cannot see still passes):
 *  1. only `lib/feature-interests/feature-interest-store.ts` inserts into, updates or deletes from `featureInterests` (or `feature_interests` in raw SQL,
 *     also schema-qualified or quoted), and no other file uses the table object except in a `.from()` read (so an alias such as `const t = featureInterests` fails);
 *  2. only `lib/scout/sync-notification-interest.ts` passes the bell id to `setFeatureInterestRow`, and no other file names `SCOUT_NOTIFICATION_FEATURE_ID`
 *     (so the id cannot travel through a variable), nor imports the writer under another name (`setFeatureInterestRow as ...`);
 *  3. the sync assumes the caller holds `lockUserRow`: only `lib/scout/scout-filter-store.ts` (its two writers, delete-restore and the bell) may call it.
 */
const STORE = 'apps/backend/src/lib/feature-interests/feature-interest-store.ts';
const SYNC = 'apps/backend/src/lib/scout/sync-notification-interest.ts';
const SCOUT_STORE = 'apps/backend/src/lib/scout/scout-filter-store.ts';
const ROOT_RELATIVE = 'apps/backend/src';
const ROOT = join(REPO_ROOT, ROOT_RELATIVE);
const SCAN_FLOOR = 300;

const TABLE_WRITE = /\.\s*(?:insert|update|delete)\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/;
/** `insert into`, `update`, `delete from`, then an optional schema (quoted or not), then the table (quoted or not). */
const RAW_WRITE = /\b(?:insert\s+into|update|delete\s+from)\s+(?:"?\w+"?\s*\.\s*)?"?feature_interests\b/i;
const BELL_ID = /scout_filter_notification|SCOUT_NOTIFICATION_FEATURE_ID/;
const IMPORT_STATEMENT = /\bimport\s+(?:type\s+)?(?:[\w*\s,{}]*?)\s*from\s*['"][^'"]+['"]\s*;?/g;
const TABLE_READ = /\.\s*(?:from|innerJoin|leftJoin|rightJoin|fullJoin)\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/g;

/** The code without comments (a comment may name a function; only a use counts). A `//` inside a string after a space is cut too: harmless for these patterns. */
function code(f: ScannedFile): string {
  return f.content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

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

/** Files that pass the bell id (the literal or its constant) inside a call of `setFeatureInterestRow`. */
export function findBellWriterCallers(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => {
      const call = /\bsetFeatureInterestRow\s*\(/g;
      let hit: RegExpExecArray | null;
      while ((hit = call.exec(f.content)) !== null) {
        if (BELL_ID.test(extractCallArguments(f.content, hit.index + hit[0].length))) return true;
      }
      return false;
    })
    .map((f) => f.path);
}

/** Files that take the bell id constant or the writer under another name, which would let the id reach the writer unseen. */
export function findBellIdEscapes(files: readonly ScannedFile[]): string[] {
  return files
    .filter((f) => /\bSCOUT_NOTIFICATION_FEATURE_ID\b/.test(code(f)) || /\bsetFeatureInterestRow\s+as\b/.test(code(f)))
    .map((f) => f.path);
}

/** Files that call the sync. */
export function findSyncCallers(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => /\bsyncScoutNotificationInterest\b/.test(code(f))).map((f) => f.path);
}

const files = collectFiles([ROOT], isScriptSourceFile);

test('the scan reads the right root', () => {
  console.log(`[ratchet] scanned ${files.length} files under ${ROOT_RELATIVE}`);
  assert.strictEqual(relative(REPO_ROOT, ROOT).split(sep).join('/'), ROOT_RELATIVE);
  assert.ok(files.length > SCAN_FLOOR, `the scan found only ${files.length} files: the root is wrong`);
  assert.ok(files.every((f) => f.path.startsWith(`${ROOT_RELATIVE}/`)), 'every scanned file is under the root');
  for (const known of [STORE, SYNC, SCOUT_STORE, 'apps/backend/src/schema/resolvers.ts']) assert.ok(files.some((f) => f.path === known), `the scan reaches ${known}`);
});

test('only feature-interest-store.ts writes feature_interests', () => {
  assert.deepStrictEqual(findTableWriters(files).filter((p) => p !== STORE), [], 'another file writes or holds feature_interests: go through setFeatureInterestRow');
  assert.ok(findTableWriters(files).includes(STORE), 'the store is seen writing, so the pattern still matches real code');
});

test('only sync-notification-interest.ts passes the bell id to setFeatureInterestRow', () => {
  assert.deepStrictEqual(findBellWriterCallers(files).filter((p) => p !== SYNC), [], 'the bell id is written only by syncScoutNotificationInterest');
  assert.ok(findBellWriterCallers(files).includes(SYNC), 'the sync is seen passing the id, so the pattern still matches real code');
  assert.deepStrictEqual(findBellIdEscapes(files).filter((p) => p !== SYNC), [], 'the bell id constant and the writer stay inside the sync');
  assert.ok(findBellIdEscapes(files).includes(SYNC), 'the sync is seen holding the constant');
});

test('only scout-filter-store.ts (which holds the user lock) calls the sync', () => {
  assert.deepStrictEqual(findSyncCallers(files).filter((p) => p !== SYNC), [SCOUT_STORE], 'a new caller of the sync must hold lockUserRow and be added here on purpose');
  const store = code(files.find((f) => f.path === SCOUT_STORE)!);
  assert.strictEqual((store.match(/\bsyncScoutNotificationInterest\s*\(/g) ?? []).length, 2, 'exactly the two known call sites (delete and restore, the bell)');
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
});
