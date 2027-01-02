import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Every `index.ts` barrel is a public entry point (see the `exports` map in package.json). Loading
// each one proves the surface still resolves, and keeps the barrels inside the 100% coverage gate
// (`.c8rc.json`) instead of excusing them from it.
const srcDir = dirname(fileURLToPath(import.meta.url));

function findBarrels(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return findBarrels(path);
    return entry === 'index.ts' ? [path] : [];
  });
}

const barrels = findBarrels(srcDir);

test('finds the root barrel and every sub-path barrel declared in package.json exports', () => {
  assert.ok(barrels.length >= 12, `expected at least 12 barrels, found ${barrels.length}`);
  assert.ok(barrels.includes(join(srcDir, 'index.ts')));
});

for (const barrel of barrels) {
  test(`barrel ${barrel.slice(srcDir.length + 1)} loads`, async () => {
    const loaded = await import(pathToFileURL(barrel).href);
    assert.equal(typeof loaded, 'object');
  });
}

test('./scout is declared in package.json exports, points at dist/scout/index.js and exposes the Story 16.4 surface', async () => {
  const pkg = JSON.parse(readFileSync(join(dirname(srcDir), 'package.json'), 'utf8')) as {
    exports: Record<string, { types: string; default: string }>;
  };
  assert.deepEqual(pkg.exports['./scout'], { types: './dist/scout/index.d.ts', default: './dist/scout/index.js' });
  const scout = await import(pathToFileURL(join(srcDir, 'scout', 'index.ts')).href);
  for (const name of [
    'normalizeScoutFilterParts', 'validateScoutFilterParts', 'keywordHasLetterOrDigit', 'evaluateScoutFilterCap',
    'buildScoutCondition', 'findScoutFilterProblem', 'buildScoutListKey', 'hasDeviceMoved', 'buildPickedPlaceLabel',
    // Story 16.9
    'isUsableCoordinates', 'evaluateScoutEntry', 'canCheckScoutList', 'shouldRefreshDevicePosition', 'isScoutPositionWaitOver',
    // Story 16.9 follow-up round
    'deriveScoutListInputs', 'pickScoutAnchor', 'isHeldScoutListCurrent',
    // Story 16.10
    'collectScoutDistancePlaces', 'resolveScoutCardDistanceKm',
  ]) {
    assert.equal(typeof scout[name], 'function', name);
  }
  assert.equal(typeof scout.ScoutFilterCapReachedError, 'function');
  assert.equal(scout.SCOUT_CONDITION_FIELDS.length, 7);
  assert.equal(typeof (await import(pathToFileURL(join(srcDir, 'events', 'index.ts')).href)).buildHeaderTimeCondition, 'function');
  // The barrel re-exports every constant of config.ts, and every runtime export of the other Story 16.4
  // modules, not a sample: a dropped `export` line shows up here.
  const config = await import(pathToFileURL(join(srcDir, 'scout', 'config.ts')).href);
  assert.equal(Object.keys(config).length, 9);
  for (const [name, value] of Object.entries(config)) assert.equal(scout[name], value, name);
  for (const file of ['scout-filter-input', 'scout-filter-cap', 'build-scout-condition', 'scout-list-key', 'picked-place-label', 'scout-list-policy', 'scout-card-distance']) {
    const source = await import(pathToFileURL(join(srcDir, 'scout', `${file}.ts`)).href);
    // `compileScoutFilter` is module-internal on purpose: the barrel names only the public functions.
    for (const name of Object.keys(source).filter((n) => n !== 'compileScoutFilter')) assert.equal(name in scout, true, `${file}: ${name}`);
  }
  // Sub-path only: the package root does not carry it.
  const root = await import(pathToFileURL(join(srcDir, 'index.ts')).href);
  assert.equal(root.buildScoutCondition, undefined);
});
