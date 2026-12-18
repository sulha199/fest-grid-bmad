import test from 'node:test';
import * as assert from 'node:assert';
import { classifyScope, summarizeScope, FAST_PATH_MAX_TIER, SHARED_CONSUMER_THRESHOLD } from './src/rules/style-scope.js';

test('classifyScope: tokens and global styles are tier 4, whatever the consumers', () => {
  for (const path of [
    'apps/web/src/app/globals.css',
    'apps/web/tailwind.config.ts',
    'design-artifacts/UX-festgrid-run-1/DESIGN.md',
    'packages/ui/src/core/ambient-capability-banner-tokens.ts',
    'packages/ui/src/core/overlay-z.ts',
  ]) {
    const v = classifyScope(path, 0);
    assert.strictEqual(v.tier, 4, path);
    assert.strictEqual(v.fastPathAllowed, false, path);
  }
});

test('classifyScope: the shared primitives are tier 3 even with one consumer (their look is every consumer\'s default)', () => {
  const v = classifyScope('packages/ui/src/core/ui/button.tsx', 1);
  assert.strictEqual(v.tier, 3);
  assert.strictEqual(v.fastPathAllowed, false);
});

test('classifyScope: a core component is tier 3 from 3 consumers, tier 2 below', () => {
  assert.strictEqual(classifyScope('packages/ui/src/core/page-container.tsx', 3).tier, 3);
  assert.strictEqual(classifyScope('packages/ui/src/core/page-container.tsx', 2).tier, 2);
});

test('classifyScope: a feature component by consumers: 0-1 local, 2-5 component-wide, 6+ shared', () => {
  const path = 'packages/ui/src/features/events/EventActionPanel.tsx';
  assert.deepStrictEqual([0, 1, 2, 5, SHARED_CONSUMER_THRESHOLD].map((n) => classifyScope(path, n).tier), [1, 1, 2, 2, 3]);
});

test('classifyScope: a file outside the UI trees is tier 1 however many files import it (tooling carries no style)', () => {
  assert.strictEqual(classifyScope('packages/visual-audit/src/manifest.ts', 40).tier, 1);
  assert.strictEqual(classifyScope('packages/domain/src/events.ts', 40).tier, 1);
  assert.strictEqual(classifyScope('apps/web/src/features/events/EventDetailWrapper.tsx', 6).tier, 3);
});

test('classifyScope: a test file ships no style, so it is tier 1 even inside a primitive folder', () => {
  assert.strictEqual(classifyScope('packages/ui/src/core/ui/icon-button.test.tsx', 40).tier, 1);
  assert.strictEqual(classifyScope('packages/visual-audit/manifests-proof.spec.ts', 0).tier, 1);
});

test('classifyScope: a token name beats the test pattern (a token file is never "just a test")', () => {
  assert.strictEqual(classifyScope('packages/ui/src/core/ambient-capability-banner-tokens.test.ts', 0).tier, 1);
  assert.strictEqual(classifyScope('packages/ui/src/core/ambient-capability-banner-tokens.ts', 0).tier, 4);
});

test('summarizeScope: the widest file decides and is named; the fast path stops above tier 2', () => {
  const s = summarizeScope([
    classifyScope('packages/ui/src/features/events/EventActionPanel.tsx', 3),
    classifyScope('packages/ui/src/core/ui/button.tsx', 9),
    classifyScope('packages/ui/src/features/events/EventActionPanel.test.tsx', 0),
  ]);
  assert.strictEqual(s.tier, 3);
  assert.strictEqual(s.fastPathAllowed, false);
  assert.deepStrictEqual(s.decidedBy, ['packages/ui/src/core/ui/button.tsx']);
});

test('summarizeScope: tier 2 is allowed, an empty change is tier 1 decided by nothing', () => {
  assert.strictEqual(summarizeScope([classifyScope('packages/ui/src/features/events/EventActionPanel.tsx', 3)]).fastPathAllowed, true);
  const empty = summarizeScope([]);
  assert.strictEqual(empty.tier, 1);
  assert.deepStrictEqual(empty.decidedBy, []);
  assert.strictEqual(FAST_PATH_MAX_TIER, 2);
});

import { exportedNames, importedNames } from './src/cli/classify-style-scope.js';

test('exportedNames: declarations and export lists, without noise names', () => {
  const source = `
    export function EventActionPanel() {}
    export const BAR_HEIGHT_CLASS = 'h-4';
    export type EventActionPanelProps = {};
    const a = 1; const b = 2;
    export { a as AliasA, type TypeB } ;
    export const cn = () => 1;
  `;
  assert.deepStrictEqual(exportedNames(source).sort(), ['AliasA', 'BAR_HEIGHT_CLASS', 'EventActionPanel', 'EventActionPanelProps', 'TypeB']);
});

test('importedNames: named, default, aliased and multi-line imports, and re-exports from a barrel', () => {
  const source = `
    import { Button, type ButtonProps } from '../core/ui/button';
    import Foo from './foo';
    import {
      EventActionPanel as Panel,
      EventActionPanelSkeleton,
    } from '@festgrid/ui';
    export { Bar } from './bar';
  `;
  const names = importedNames(source);
  for (const n of ['Button', 'ButtonProps', 'Foo', 'EventActionPanel', 'EventActionPanelSkeleton']) assert.ok(names.has(n), n);
  assert.ok(!names.has('Panel'), 'the local alias is not the exported name');
});
