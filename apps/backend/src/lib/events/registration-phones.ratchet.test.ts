import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';

// Story 12.8 (AC 1, 6, 11; Task 7.2) -- source-scan ratchet, in the pattern of `registration-options.read.ratchet.test.ts`:
//  1. `libphonenumber-js` is imported only under `packages/domain/src/contact/` (the one detector, backend-only);
//  2. nothing under `apps/web` or `packages/ui` imports `@festgrid/domain/contact` or the library;
//  3. `registration_options.phone_e164` is written only by `registration-options.ts` (and the data-script harness);
//  4. no log call of the phone code carries a number, a caption or a URL (counts and ids only).

const repoRoot = path.resolve(process.cwd(), '../..');
const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.next', 'coverage', 'generated', '.turbo']);

function collect(dir: string, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (/\.(ts|tsx|mts|mjs|js)$/.test(entry.name) && entry.name !== 'registration-phones.ratchet.test.ts') out[path.relative(repoRoot, full)] = fs.readFileSync(full, 'utf8');
  }
}

function sourcesOf(roots: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const root of roots) collect(path.join(repoRoot, root), out);
  return out;
}

const isTest = (file: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes('__tests__');

/** Files that import a module matching `pattern` (an `import ... from '<module>'`, `import('<module>')` or `require('<module>')`). */
export function findImporters(files: Record<string, string>, pattern: RegExp): string[] {
  return Object.entries(files)
    .filter(([, source]) => new RegExp(`(?:from|import\\(|require\\()\\s*['"]${pattern.source}`).test(source))
    .map(([file]) => file);
}

test('libphonenumber-js is imported only under packages/domain/src/contact/', () => {
  const files = sourcesOf(['apps/backend/src', 'apps/backend/scripts', 'apps/web/src', 'apps/infrastructure/lib', 'packages']);
  const importers = findImporters(files, /libphonenumber-js/).filter((file) => !file.startsWith('packages/domain/src/contact/'));
  assert.deepStrictEqual(importers, []);
  assert.ok(findImporters(files, /libphonenumber-js/).length >= 1, 'the detector still imports it (the scan finds files)');
});

test('apps/web and packages/ui never import @festgrid/domain/contact (backend only)', () => {
  const files = sourcesOf(['apps/web/src', 'packages/ui/src', 'packages/analytics/src']);
  assert.ok(Object.keys(files).length > 100, 'the scan found the web sources');
  assert.deepStrictEqual(findImporters(files, /@festgrid\/domain\/contact/), []);
  assert.deepStrictEqual(findImporters(files, /(?:\.\.\/)+(?:packages\/)?domain\/src\/contact/), []);
});

test('phone_e164 is written only by registration-options.ts and the data-script harness', () => {
  const files = sourcesOf(['apps/backend/src', 'apps/backend/scripts']);
  const WRITE = /\.(?:values|set)\(\s*[^;]{0,400}?\bphoneE164\b\s*[:,}]/;
  const ALLOWED = (file: string) => file.endsWith('lib/events/registration-options.ts') || file.includes('lib/data-scripts/') || isTest(file);
  const writers = Object.entries(files)
    .filter(([file, source]) => !ALLOWED(file) && (WRITE.test(source) || /phone_e164\s*=/.test(source)))
    .map(([file]) => file);
  assert.deepStrictEqual(writers, []);
});

test('no log call of the phone code carries a number, a caption or a URL', () => {
  const phoneCode = [
    'apps/backend/src/lib/events/registration-options.ts',
    'apps/backend/src/lib/events/delete-expired-registration-phones.ts',
    'packages/domain/src/events/select-registration-phones.ts',
    'packages/domain/src/events/scrub-event-payload.ts',
  ];
  for (const file of phoneCode) {
    const source = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const calls = [...source.matchAll(/console\.\w+\(([^;]*)\)/g)].map((m) => m[1]);
    for (const call of calls) {
      assert.ok(!/e164|phone|caption|url|number|content/i.test(call), `${file}: a log call names a number, caption or URL: ${call.slice(0, 80)}`);
    }
  }
  // The pure contact folder never logs at all.
  const contact = sourcesOf(['packages/domain/src/contact']);
  for (const [file, source] of Object.entries(contact)) {
    if (!isTest(file)) assert.ok(!/console\./.test(source), `${file} must not log`);
  }
  // The sweep logs through the job-engine's counted step only (a count), never itself.
  const sweep = fs.readFileSync(path.join(repoRoot, 'apps/backend/src/lib/events/delete-expired-registration-phones.ts'), 'utf8');
  assert.ok(!/console\./.test(sweep));
});

test('findImporters recognises the import forms it scans for', () => {
  const sample = { a: `import x from 'libphonenumber-js/max';`, b: `const y = await import('libphonenumber-js');`, c: `import z from 'other';` };
  assert.deepStrictEqual(findImporters(sample, /libphonenumber-js/), ['a', 'b']);
});
