import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// AD-64 / AC 8: the module is pure. Production files import only the allowed modules and read no
// clock, no randomness and no Node-only API.
const dir = dirname(fileURLToPath(import.meta.url));
const production = readdirSync(dir).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));

const ALLOWED_IMPORTS = [
  /^\.\/[a-z-]+\.js$/,
  /^\.\.\/geolocation\/computeDistanceKm\.js$/,
  /^\.\.\/events\/buildEventsQueryCondition\.js$/,
];

test('the module has production files to check', () => {
  assert.ok(production.length >= 10);
});

for (const name of production) {
  const source = readFileSync(join(dir, name), 'utf8');

  test(`${name} imports only the allowed modules`, () => {
    const specifiers = [...source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
    for (const specifier of specifiers) {
      assert.ok(ALLOWED_IMPORTS.some((pattern) => pattern.test(specifier)), `${name} imports ${specifier}`);
    }
  });

  test(`${name} reads no clock and no randomness`, () => {
    assert.doesNotMatch(source, /Date\.now\(|new Date\(\)|Math\.random|crypto|process\./);
  });
}
