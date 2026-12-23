import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { importSpecifiers } from '../test-support/source-scan.js';

/**
 * Story 11.16 (V5, Task 9.1) -- the pin-repair tools are LOCAL ONLY. No file under `apps/backend/src` outside `lib/pin-repair/` and the two
 * definitions may import them, so no Lambda bundle reaches an answers-file reader, the clearing script or the re-geocode script; the
 * modules themselves open no connection of their own, call no Gemini or `callVendor`, and write only through the executor the harness gives
 * the definitions. A regex scan of the non-test `.ts` files (like the other shape ratchets), not a proof against dynamic imports built from strings.
 */
const SRC = path.resolve(__dirname, '..', '..');
const TOOLS = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"][^'"]*(?:\/pin-repair\/|clear-online-only-pins|regeocode-never-attempted-pins)[^'"]*['"]/;
const DEFINITIONS = ['lib/data-scripts/clear-online-only-pins.ts', 'lib/data-scripts/regeocode-never-attempted-pins.ts'];

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [full] : [];
  });
}
const rel = (file: string) => path.relative(SRC, file).split(path.sep).join('/');
const codeOnly = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('no file outside lib/pin-repair and the two definitions imports the pin-repair tools', () => {
  const offenders = sourceFiles(SRC)
    .filter((file) => !rel(file).startsWith('lib/pin-repair/') && !DEFINITIONS.includes(rel(file)))
    .filter((file) => TOOLS.test(fs.readFileSync(file, 'utf8')))
    .map(rel);
  assert.deepEqual(offenders, [], 'a Lambda-reachable file imports a local-only pin-repair tool');
});

test('the two definitions import only each other\'s tools they need, never the other definition', () => {
  const clear = fs.readFileSync(path.join(SRC, DEFINITIONS[0]), 'utf8');
  const regeocode = fs.readFileSync(path.join(SRC, DEFINITIONS[1]), 'utf8');
  assert.ok(!/regeocode-never-attempted-pins/.test(codeOnly(clear)));
  assert.ok(!/clear-online-only-pins/.test(codeOnly(regeocode)));
});

test('the pin-repair modules and the two definitions open no connection, call no Gemini and write only through the harness', () => {
  const files = [...sourceFiles(path.join(SRC, 'lib', 'pin-repair')), ...DEFINITIONS.map((file) => path.join(SRC, file))];
  assert.ok(files.length >= 4);
  for (const file of files) {
    const code = codeOnly(fs.readFileSync(file, 'utf8'));
    const imports = importSpecifiers(code).join('; '); // static, multi-line, dynamic and `require` forms
    assert.ok(!/db\/client/.test(imports), `${rel(file)} imports the module db`);
    assert.ok(!/callVendor|ai-gateway|@google\/genai|gemini/i.test(imports), `${rel(file)} imports a Gemini caller`);
    assert.ok(!/\b(?:db|tx|executor)\s*\.\s*(?:insert|update|delete)\(/.test(code), `${rel(file)} writes outside the harness`);
    assert.ok(!/\bfetch\(/.test(code), `${rel(file)} calls the network`);
  }
});

test('the import scan sees multi-line, dynamic and require forms, not only a one-line import (review round 3)', () => {
  const sample = "import {\n  a,\n  b,\n} from '../db/client.js';\nexport * from './x.js';\nimport './side.js';\nconst m = await import('postgres');\nconst r = require('adapter');\nimport type { T } from './t.js';";
  assert.deepEqual(importSpecifiers(sample).sort(), ['../db/client.js', './side.js', './t.js', './x.js', 'adapter', 'postgres']);
});

test('the scan would catch a violation (the pattern matches an import line)', () => {
  assert.ok(TOOLS.test("import { x } from '../pin-repair/pin-answer.js';"));
  assert.ok(TOOLS.test("import { definition } from '../data-scripts/clear-online-only-pins.js';"));
  assert.ok(!TOOLS.test("import { x } from '../events/merge-events.js';"));
});
