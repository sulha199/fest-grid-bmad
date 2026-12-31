import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// The decision modules hold nothing the rest of the app imports: helpers, query constants and types live elsewhere (match-signals.ts,
// event-group-config.ts, match-types.ts, event-group-types.ts). Only the barrel and other decision modules import a decision module.
const SRC = fileURLToPath(new URL('..', import.meta.url));
const DECISION_MODULES = ['match-scoring', 'core-name-match', 'month-placeholder-match', 'tier-merge', 'event-group-detectors', 'series-key', 'venue-text-match'];
/** The AI dedup review rules belong to the review workflow and are built on the decision modules. */
const ALSO_ALLOWED = ['dedup-review-apply', 'dedup-review-evidence'];
/** Every module specifier a file names: static, type-only, re-export, side-effect, dynamic and `require`. */
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`]([^'"`\n]+)['"`]/g;

/** What a specifier in `file` (relative to src) may not be: a decision module, or a barrel that carries one. */
function forbidden(file: string, specifier: string): boolean {
  if (specifier.startsWith('@festgrid/domain')) return true;
  if (!specifier.startsWith('.')) return false;
  const target = posix.join(posix.dirname(file), specifier).replace(/\.(js|ts)$/, '');
  return ['events', 'events/index', 'index', '.'].includes(target) || DECISION_MODULES.some((name) => target === `events/${name}`);
}

const offending = (file: string, source: string): string[] =>
  [...source.matchAll(SPECIFIER)].map((match) => match[1]).filter((specifier) => forbidden(file, specifier));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !/\.(test|reference)\.ts$/.test(path) ? [path] : [];
  });
}

test('only decision modules import a decision module, directly or through a barrel', () => {
  // The two barrels re-export everything.
  const allowed = new Set([...DECISION_MODULES, ...ALSO_ALLOWED].map((name) => `events/${name}.ts`).concat('events/index.ts', 'index.ts'));
  const offenders = sourceFiles(SRC)
    .map((path) => ({ file: relative(SRC, path).replace(/\\/g, '/'), source: readFileSync(path, 'utf8') }))
    .filter(({ file }) => !allowed.has(file))
    .flatMap(({ file, source }) => offending(file, source).map((specifier) => `${file}: ${specifier}`));
  assert.deepStrictEqual(offenders, []);
});

test('negative control: the scan sees every import form and the barrels, and passes on the shared files', () => {
  for (const source of [
    "import { decideMatchTier } from './match-scoring.js';",
    'import type { TierMergeContext } from "./tier-merge.js";',
    "const { buildSeriesKey } = await import('./series-key.js');",
    "import './core-name-match.js';",
    "import { decideMatchTier } from './index.js';",
    "import { planGroupAssignment } from '@festgrid/domain/events';",
  ]) {
    assert.strictEqual(offending('events/match-signals.ts', source).length, 1, source);
  }
  assert.deepStrictEqual(offending('events/match-signals.ts', "import { x } from './match-types.js';"), []);
});
