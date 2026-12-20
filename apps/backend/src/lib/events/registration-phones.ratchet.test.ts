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

/** The argument text of every `console.*(...)` call in a source, found by balancing the parentheses (a template string may hold one). */
export function logCallArguments(source: string): string[] {
  const out: string[] = [];
  for (const match of source.matchAll(/console\.\w+\(/g)) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (depth > 0 && i < source.length) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')') depth--;
      i++;
    }
    out.push(source.slice(start, i - 1));
  }
  return out;
}

// What a log call must not carry: a number, or text a model or a caption wrote. Counts, ids, enums and flags are fine; model text is allowed
// only through the scrub (`scrubContactData`, or `cleanName` of schedule-count-log.ts, which calls it).
const MODEL_TEXT = /\b(?:e164|phoneE164|phone|eventName|organizerName|organizerHandle|contactInfo|description|caption|postTitle|sourceText|rawPayload|url)\b|\.(?:location|title|content)\b/i;
const SCRUBBED = /scrubContactData|cleanName\(/;

// Every non-test file of `apps/backend/src` that this story's diff touches (`git diff --name-only <base>..HEAD`), plus the pure phone code.
// `schema/resolvers.ts` is left out on purpose: the diff adds no log call there (only the takedown transaction); its other log lines predate
// the story, and the one that names a URL is the manual scrape of a pasted link, which is the moderator's own input.
const LOGGING_FILES = [
  'apps/backend/src/lib/ai-processor/build-extracted-event-message.ts',
  'apps/backend/src/lib/ai-processor/build-reextraction-preview.ts',
  'apps/backend/src/lib/ai-processor/process-ai-job.ts',
  'apps/backend/src/lib/ai-processor/process-extraction-step.ts',
  'apps/backend/src/lib/ai-processor/process-manual-extraction-job.ts',
  'apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts',
  'apps/backend/src/lib/ai-processor/tier-merge-step.ts',
  'apps/backend/src/lib/ai-processor/write-extraction-audit-log.ts',
  'apps/backend/src/lib/events/delete-expired-registration-phones.ts',
  'apps/backend/src/lib/events/merge-events.ts',
  'apps/backend/src/lib/events/registration-options.ts',
  'apps/backend/src/lib/events/schedule-count-log.ts',
  'apps/backend/src/lib/events/set-event-primary-post.ts',
  'apps/backend/src/lib/extraction/apply-post-reextraction.ts',
  'apps/backend/src/lib/job-engine/run-job-engine-sweep.ts',
  'apps/backend/src/lib/layer2/read-post.ts',
  'packages/domain/src/events/select-registration-phones.ts',
  'packages/domain/src/events/scrub-event-payload.ts',
];

test('no log call of a file this story touches carries a number or unscrubbed model text', () => {
  for (const file of LOGGING_FILES) {
    const source = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    for (const call of logCallArguments(source)) {
      if (SCRUBBED.test(call)) continue;
      assert.ok(!MODEL_TEXT.test(call), `${file}: a log call names a number or model text without the scrub: ${call.replace(/\s+/g, ' ').slice(0, 100)}`);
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

test('the log scan reads balanced calls and flags model text, a number or a URL, but not a scrubbed name or a count', () => {
  const calls = logCallArguments('console.info(`a ${f(x)} name="${input.eventName}"`);\nconsole.warn("n=" + count, err);');
  assert.strictEqual(calls.length, 2);
  assert.ok(MODEL_TEXT.test(calls[0]) && !MODEL_TEXT.test(calls[1]));
  assert.ok(MODEL_TEXT.test('failed for ${phoneE164}') && MODEL_TEXT.test('${url}') && MODEL_TEXT.test('x ${event.location}'));
  assert.ok(SCRUBBED.test('name="${cleanName(input.eventName)}"') && SCRUBBED.test('${scrubContactData(address).text}'));
  assert.ok(!MODEL_TEXT.test('post=${message.postId} count=${removed.length} locationIndex=${i}'));
});

test('findImporters recognises the import forms it scans for', () => {
  const sample = { a: `import x from 'libphonenumber-js/max';`, b: `const y = await import('libphonenumber-js');`, c: `import z from 'other';` };
  assert.deepStrictEqual(findImporters(sample, /libphonenumber-js/), ['a', 'b']);
});
