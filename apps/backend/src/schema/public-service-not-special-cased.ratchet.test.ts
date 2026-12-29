import test from 'node:test';
import * as assert from 'node:assert';
import { join } from 'path';
import { REPO_ROOT, collectFiles, isScriptSourceFile, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 11.39 (AC 6, AD-58, AD-59): `PUBLIC_SERVICE` is displayed mixed with the other events. The list query, the display flags and the
 * discovery ranking do not special-case the type, so the token `PUBLIC_SERVICE` (or `EventType.PUBLIC_SERVICE`) appears in none of their
 * non-test sources. A regex scan, not an AST parse: it catches the token, not every way to reach the value (a string built at run time).
 * Story 11.40 (the reader) and any later story that wants the type treated apart must change this ratchet on purpose.
 */
const TOKEN = /\bPUBLIC_SERVICE\b/;
const accept = (name: string): boolean => isScriptSourceFile(name);

const FILES = [join(REPO_ROOT, 'packages/domain/src/events/compute-display-flags.ts'), join(REPO_ROOT, 'packages/domain/src/events/buildEventsQueryCondition.ts')];
const FOLDERS = [join(REPO_ROOT, 'packages/domain/src/discovery'), join(REPO_ROOT, 'apps/backend/src/lib/discovery')];

export function findSpecialCasing(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => TOKEN.test(f.content)).map((f) => f.path);
}

function scanned(): ScannedFile[] {
  const folderFiles = collectFiles(FOLDERS, accept);
  const single = FILES.flatMap((file) => collectFiles([join(file, '..')], (name) => join(file, '..', name) === file));
  return [...folderFiles, ...single];
}

test('the list query, the display flags and the discovery ranking do not name PUBLIC_SERVICE', () => {
  const files = scanned();
  const paths = files.map((f) => f.path);
  assert.ok(paths.includes('packages/domain/src/events/compute-display-flags.ts'), 'compute-display-flags.ts not scanned: the paths are wrong');
  assert.ok(paths.includes('packages/domain/src/events/buildEventsQueryCondition.ts'), 'buildEventsQueryCondition.ts not scanned: the paths are wrong');
  assert.ok(paths.some((p) => p.startsWith('packages/domain/src/discovery/')), 'no domain discovery file scanned: the paths are wrong');
  assert.ok(paths.some((p) => p.startsWith('apps/backend/src/lib/discovery/')), 'no backend discovery file scanned: the paths are wrong');
  assert.ok(!paths.some((p) => /\.test\./.test(p)), 'tests are not scanned');
  assert.deepStrictEqual(findSpecialCasing(files), [], 'The list query, display flags and discovery ranking show Public Service mixed with other events (owner, 2026-12-25): do not special-case the type.');
});

test('negative control: the token is caught in each kind of file, a longer name is not', () => {
  for (const path of ['packages/domain/src/events/compute-display-flags.ts', 'packages/domain/src/discovery/rank.ts', 'apps/backend/src/lib/discovery/x.ts']) {
    assert.deepStrictEqual(findSpecialCasing([{ path, content: "if (types.includes('PUBLIC_SERVICE')) return;" }]), [path]);
    assert.deepStrictEqual(findSpecialCasing([{ path, content: 'if (types.includes(EventType.PUBLIC_SERVICE)) return;' }]), [path]);
  }
  assert.deepStrictEqual(findSpecialCasing([{ path: 'a.ts', content: 'PUBLIC_SERVICE_NOTICE' }]), []);
});
