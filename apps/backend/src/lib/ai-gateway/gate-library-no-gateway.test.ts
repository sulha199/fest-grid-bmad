import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Story 11.2 (AC 22, AD-32): the gate's library modules never name the gateway client; only `scripts/run-extraction-replay-gate.ts` imports
// it and passes it in. Check C of no-vendor-call-bypasses-wrapper.ratchet.test.ts scans apps/backend/src for the same.
const LIBRARY = [
  'gate-arms.ts',
  'gate-baseline-variant.ts',
  'gate-files.ts',
  'gate-highlight.ts',
  'extraction-replay-gate-run.ts',
  'extraction-replay-gate-score.ts',
  'extraction-replay-gate-commands.ts',
];

test('no gate library module references callGeminiGenerateContent or imports the gateway client', () => {
  for (const file of LIBRARY) {
    const source = readFileSync(join(__dirname, file), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!code.includes('callGeminiGenerateContent'), `${file} names the gateway call`);
    assert.ok(!/from '\.\/gemini-client\.js'|import\('\.\/gemini-client\.js'\)/.test(code), `${file} imports the gateway client`);
  }
});

test('the entry point is the one file that imports the gateway client', () => {
  const script = readFileSync(join(__dirname, '..', '..', '..', 'scripts', 'run-extraction-replay-gate.ts'), 'utf8');
  assert.ok(script.includes("import('../src/lib/ai-gateway/gemini-client.js')"));
  assert.ok(script.includes('callGeminiGenerateContent'));
});
