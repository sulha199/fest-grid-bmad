import test from 'node:test';
import * as assert from 'node:assert';
import { join } from 'path';
import { REPO_ROOT, collectFiles, isScriptSourceFile, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 11.13 (AC 18c, AD-60 Rule 5): the matching inputs are never displayed. No `.graphql` type under `apps/backend/src/schema` and no source
 * (not tests) under `packages/ui` or `apps/web` names `coreEventName`, `core_event_name`, `activityType`, `registrationAudience` or
 * `participationMode`. Story 13.1 adds the series key and the detection state (AD-63 Rule 8). Story 11.4 adds the last two columns; the ratchet holds from now on. Story 11.39 adds `publicService` (never stored: the
 * answer is applied to `events.types` and goes no further). Generated files and tests are not scanned.
 */
const MATCHING_INPUT = /\b(coreEventName|core_event_name|activityType|registrationAudience|participationMode|publicService|seriesKey|series_key|groupDetectionState|group_detection_state)\b/;
const SOURCE = /\.(ts|tsx|mts|js|jsx|mjs|graphql)$/;
const accept = (name: string): boolean => (isScriptSourceFile(name) || SOURCE.test(name)) && !/\.(test|spec)\.|\.d\.ts$/.test(name);
const ROOTS = ['apps/backend/src/schema', 'packages/ui/src', 'apps/web/src'].map((r) => join(REPO_ROOT, r));

/** Under the backend schema folder only the `.graphql` types count (the resolvers legitimately read the columns); under UI and web every source does. */
function isDisplaySurface(path: string): boolean {
  return path.startsWith('apps/backend/src/schema/') ? path.endsWith('.graphql') : true;
}

export function findExposures(files: readonly ScannedFile[]): string[] {
  return files.filter((f) => isDisplaySurface(f.path) && MATCHING_INPUT.test(f.content)).map((f) => f.path);
}

test('no list or GraphQL field exposes the matching inputs', () => {
  const files = collectFiles(ROOTS, accept);
  assert.ok(files.some((f) => f.path.endsWith('.graphql')), 'no .graphql file scanned: the roots are wrong');
  assert.ok(files.some((f) => f.path.startsWith('apps/web')), 'no web file scanned: the roots are wrong');
  assert.deepStrictEqual(findExposures(files), [], 'A matching input (AD-60) is never a field of a GraphQL type or a UI source: remove it from these files.');
});

test('negative controls: each name in a .graphql, UI or web file is caught; a resolver or a test is not scanned', () => {
  for (const name of ['coreEventName', 'core_event_name', 'activityType', 'registrationAudience', 'participationMode', 'publicService', 'seriesKey', 'series_key', 'groupDetectionState', 'group_detection_state']) {
    assert.deepStrictEqual(findExposures([{ path: 'apps/backend/src/schema/events.graphql', content: `type Event {\n  ${name}: String\n}` }]), ['apps/backend/src/schema/events.graphql'], name);
    assert.deepStrictEqual(findExposures([{ path: 'apps/web/src/a.tsx', content: `const x = e.${name};` }]), ['apps/web/src/a.tsx'], name);
    assert.deepStrictEqual(findExposures([{ path: 'packages/ui/src/a.ts', content: `${name}: 1` }]), ['packages/ui/src/a.ts'], name);
  }
  assert.deepStrictEqual(findExposures([{ path: 'apps/backend/src/schema/resolvers.ts', content: 'activityType' }]), []);
  assert.deepStrictEqual(findExposures([{ path: 'apps/web/src/a.tsx', content: 'activityTypeLabel' }]), []);
  assert.ok(!accept('a.test.ts') && !accept('a.spec.tsx') && !accept('a.d.ts') && accept('a.graphql') && accept('a.tsx'));
});
