import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Story 11.15 (V5, gate point 6) -- the layer 2 tools are LOCAL ONLY: nothing under `apps/backend/src` outside `lib/layer2/` and the
 * definition itself may import `lib/layer2/`, `backfill-active-events-reread` or the data-script harness, so no Lambda bundle can reach a
 * process spawn of the Claude CLI. The AD-32 ratchets cover the Gemini SDK and the vendor callers, not a spawn, so this is its own guard.
 * A regex scan of the non-test `.ts` files (like the other shape ratchets), not a proof against dynamic imports built from strings.
 */
const SRC = path.resolve(__dirname, '..', '..');
const FORBIDDEN = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"][^'"]*(?:\/layer2\/|backfill-active-events-reread|data-script-harness|data-scripts\/)[^'"]*['"]/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [full] : [];
  });
}

test('no file outside lib/layer2 and lib/data-scripts imports the layer 2 tools or the harness', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const relative = path.relative(SRC, file).split(path.sep).join('/');
    if (relative.startsWith('lib/layer2/') || relative.startsWith('lib/data-scripts/')) continue;
    // Story 11.16: `lib/pin-repair/` is itself local only (see `pin-repair-local-only.ratchet.test.ts`) and reads the harness's selector and
    // `jsonbOf`; `data-script-runner.ts` is the one test helper that runs a definition through the harness. Neither reaches a Lambda.
    // No other file of `lib/test-support/` is exempt (review patch).
    if (relative.startsWith('lib/pin-repair/') || relative === 'lib/test-support/data-script-runner.ts') continue;
    if (FORBIDDEN.test(fs.readFileSync(file, 'utf8'))) offenders.push(relative);
  }
  assert.deepEqual(offenders, [], 'a Lambda-reachable file imports a local-only layer 2 tool');
});

test('the layer 2 folder is not imported by the data-script folder except the one definition', () => {
  const importers = sourceFiles(path.join(SRC, 'lib', 'data-scripts'))
    .filter((file) => /\/layer2\//.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.basename(file));
  assert.deepEqual(importers, ['backfill-active-events-reread.ts']);
});

test('the scan would catch a violation (the pattern matches an import line)', () => {
  assert.ok(FORBIDDEN.test("import { x } from '../layer2/local-model-reader.js';"));
  assert.ok(!FORBIDDEN.test("import { x } from '../events/merge-events.js';"));
});
