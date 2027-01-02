import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 15.2 (AC 2, AD-69 rule 1): the switch DISCOVERY_PERSONALIZATION_ENABLED is read in one place, `src/env.ts`
// (`isDiscoveryPersonalizationOn`); Stories 15.4, 15.5, 15.11 and 15.12 import that function. A source scan with comments stripped, modelled on
// `events/dedup-tier-single-derivation.ratchet.test.ts`; not a full guarantee. The backend tests run with `apps/backend` as the working directory.
const SRC = resolve(process.cwd(), 'src');

function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return productionFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const SWITCH_READ = /process\.env\b[^;\n]*DISCOVERY_PERSONALIZATION_ENABLED|process\.env\[\s*['"]DISCOVERY_PERSONALIZATION_ENABLED['"]\s*\]/;

export function readsTheSwitch(source: string): boolean {
  return SWITCH_READ.test(stripComments(source));
}

test('the switch DISCOVERY_PERSONALIZATION_ENABLED is read in env.ts only', () => {
  const readers = productionFiles(SRC)
    .filter((file) => readsTheSwitch(readFileSync(file, 'utf8')))
    .map((file) => file.slice(SRC.length + 1));
  assert.deepStrictEqual(readers, ['env.ts']);
  const env = readFileSync(join(SRC, 'env.ts'), 'utf8');
  assert.ok(env.includes("process.env.DISCOVERY_PERSONALIZATION_ENABLED === 'true'"));
});

test('negative control: the scan fails on a direct read and passes on comments', () => {
  assert.strictEqual(readsTheSwitch("const on = process.env.DISCOVERY_PERSONALIZATION_ENABLED === 'true';"), true);
  assert.strictEqual(readsTheSwitch("const on = process.env['DISCOVERY_PERSONALIZATION_ENABLED'];"), true);
  assert.strictEqual(readsTheSwitch('// process.env.DISCOVERY_PERSONALIZATION_ENABLED is read in env.ts'), false);
  assert.strictEqual(readsTheSwitch('const on = isDiscoveryPersonalizationOn();'), false);
});
