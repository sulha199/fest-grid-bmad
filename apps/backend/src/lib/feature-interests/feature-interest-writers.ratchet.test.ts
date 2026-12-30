import test from 'node:test';
import * as assert from 'node:assert';
import { join } from 'path';
import { REPO_ROOT, collectFiles, extractCallArguments, isScriptSourceFile, type ScannedFile } from '../test-support/source-scan.js';

/**
 * Story 16.11 (A9, AD-74 rule 5; answers the Story 16.5 deferred finding). Two rules, by regex scan of the non-test sources under
 * `apps/backend/src` (not an AST parse: it does not see a table reached through an alias or a statement built elsewhere):
 *  1. only `lib/feature-interests/feature-interest-store.ts` inserts into, updates or deletes from `featureInterests` (or `feature_interests` in raw SQL);
 *  2. only `lib/scout/sync-notification-interest.ts` passes the bell id to `setFeatureInterestRow`.
 */
const STORE = 'apps/backend/src/lib/feature-interests/feature-interest-store.ts';
const SYNC = 'apps/backend/src/lib/scout/sync-notification-interest.ts';
const ROOT = join(REPO_ROOT, 'apps/backend/src');
const SCAN_FLOOR = 300;

const TABLE_WRITE = /\.\s*(?:insert|update|delete)\s*\(\s*(?:\w+\s*\.\s*)?featureInterests\b/;
const RAW_WRITE = /\b(?:insert\s+into|update|delete\s+from)\s+"?feature_interests\b/i;
const BELL_ID = /scout_filter_notification|SCOUT_NOTIFICATION_FEATURE_ID/;

/** Files that write the table directly. */
export function findTableWriters(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => TABLE_WRITE.test(f.content) || RAW_WRITE.test(f.content)).map((f) => f.path);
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

const files = collectFiles([ROOT], isScriptSourceFile);

test('only feature-interest-store.ts writes feature_interests', () => {
  assert.ok(files.length > SCAN_FLOOR, `the scan found only ${files.length} files: the root is wrong`);
  assert.ok(files.some((f) => f.path === STORE), 'the scan reaches the store');
  assert.deepStrictEqual(findTableWriters(files).filter((p) => p !== STORE), [], 'another file writes feature_interests: go through setFeatureInterestRow');
  assert.ok(findTableWriters(files).includes(STORE), 'the store is seen writing, so the pattern still matches real code');
});

test('only sync-notification-interest.ts passes the bell id to setFeatureInterestRow', () => {
  assert.deepStrictEqual(findBellWriterCallers(files).filter((p) => p !== SYNC), [], 'the bell id is written only by syncScoutNotificationInterest');
  assert.ok(findBellWriterCallers(files).includes(SYNC), 'the sync is seen passing the id, so the pattern still matches real code');
});

test('negative cases: a made-up offending source is caught', () => {
  const bad = (content: string): ScannedFile[] => [{ path: 'apps/backend/src/lib/made-up.ts', content }];
  assert.deepStrictEqual(findTableWriters(bad('await db.insert(featureInterests).values({ userId })')), ['apps/backend/src/lib/made-up.ts']);
  assert.deepStrictEqual(findTableWriters(bad('await tx.delete(schema.featureInterests).where(x)')), ['apps/backend/src/lib/made-up.ts']);
  assert.deepStrictEqual(findTableWriters(bad('await db.execute(sql`DELETE FROM feature_interests WHERE true`)')), ['apps/backend/src/lib/made-up.ts']);
  assert.deepStrictEqual(findTableWriters(bad('await db.select().from(featureInterests)')), [], 'a read is fine');
  assert.deepStrictEqual(findBellWriterCallers(bad("await setFeatureInterestRow(tx, { userId, featureId: 'scout_filter_notification', interested: true })")), ['apps/backend/src/lib/made-up.ts']);
  assert.deepStrictEqual(findBellWriterCallers(bad('await setFeatureInterestRow(tx, { userId, featureId: SCOUT_NOTIFICATION_FEATURE_ID, interested })')), ['apps/backend/src/lib/made-up.ts']);
  assert.deepStrictEqual(findBellWriterCallers(bad('await setFeatureInterestRow(db, { userId, featureId, interested })')), [], 'a variable id is the general mutation, which refuses the bell id');
});
