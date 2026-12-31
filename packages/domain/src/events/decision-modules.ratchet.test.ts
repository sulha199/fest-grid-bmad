import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// The decision modules hold nothing the rest of the app imports: helpers, query constants and types live elsewhere (match-signals.ts,
// event-group-config.ts, match-types.ts, event-group-types.ts). Only the barrel and other decision modules import a decision module.
const SRC = fileURLToPath(new URL('..', import.meta.url));
const DECISION_MODULES = ['match-scoring', 'core-name-match', 'month-placeholder-match', 'tier-merge', 'event-group-detectors', 'series-key', 'venue-text-match'];
/** The AI dedup review rules belong to the review workflow and are built on the decision modules. */
const ALSO_ALLOWED = ['dedup-review-apply', 'dedup-review-evidence'];
const IMPORT = new RegExp(`\\bfrom\\s*'[^']*/(${DECISION_MODULES.join('|')})\\.js'`);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !/\.(test|reference)\.ts$/.test(path) ? [path] : [];
  });
}

test('only decision modules import a decision module', () => {
  const allowed = new Set([...DECISION_MODULES, ...ALSO_ALLOWED].map((name) => `events/${name}.ts`).concat('events/index.ts'));
  const offenders = sourceFiles(SRC)
    .map((file) => ({ file: relative(SRC, file).replace(/\\/g, '/'), found: IMPORT.exec(readFileSync(file, 'utf8'))?.[1] }))
    .filter((entry) => entry.found !== undefined && !allowed.has(entry.file))
    .map((entry) => `${entry.file}: ${entry.found}`);
  assert.deepStrictEqual(offenders, []);
});

test('negative control: the scan sees an import and a type import, and passes on the shared files', () => {
  assert.ok(IMPORT.test("import { decideMatchTier } from './match-scoring.js';"));
  assert.ok(IMPORT.test("import type { TierMergeContext } from '../events/tier-merge.js';"));
  assert.strictEqual(IMPORT.test("import { minScheduleDayDifference } from './match-signals.js';"), false);
});
