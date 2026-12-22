import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';

// Story 12.8a (Task 3.4) -- source-scan ratchet, in the pattern of `registration-phones.ratchet.test.ts`:
//  1. the caption-blank file logs nothing (the job-engine sweep logs the count);
//  2. `posts.content` is set to `null` by non-test code only in the files listed here, each with its reason.

const srcRoot = path.resolve(process.cwd(), 'src');
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'coverage', 'generated', '.turbo']);

function collect(dir: string, out: Record<string, string>) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) out[path.relative(srcRoot, full)] = fs.readFileSync(full, 'utf8');
  }
}

/** Every file allowed to write `posts.content = NULL`, with the reason. Add a file here only on purpose. */
const ALLOWED_CONTENT_NULL_WRITERS: Record<string, string> = {
  'lib/posts/blank-expired-post-captions.ts': 'Story 12.8a: the retention blank, 30 days after the last linked event ends',
  'lib/ai-processor/process-ai-job.ts': 'the CURATOR_GUIDE caption is cleared at extraction (privacy)',
  'lib/ai-processor/process-extraction-step.ts': 'the stepped extraction clears the CURATOR_GUIDE caption',
  'lib/ai-processor/resume-stalled-chains.ts': 'the resume pass clears the CURATOR_GUIDE caption',
};

test('posts.content is set to null only by the files this ratchet lists', () => {
  const files: Record<string, string> = {};
  collect(srcRoot, files);
  assert.ok(Object.keys(files).length > 200, 'the scan found the backend sources');
  const writers = Object.entries(files)
    .filter(([, source]) => /\.update\(\s*posts\s*\)\s*\.set\(\s*\{[^}]*\bcontent\s*:\s*null\b/.test(source))
    .map(([file]) => file.split(path.sep).join('/'))
    .sort();
  assert.deepStrictEqual(writers, Object.keys(ALLOWED_CONTENT_NULL_WRITERS).sort());
});

test('the caption-blank file makes no console call', () => {
  const source = fs.readFileSync(path.join(srcRoot, 'lib/posts/blank-expired-post-captions.ts'), 'utf8');
  assert.ok(!/console\./.test(source));
});

test('the scan recognises a null write and ignores an update that sets another column', () => {
  const rx = /\.update\(\s*posts\s*\)\s*\.set\(\s*\{[^}]*\bcontent\s*:\s*null\b/;
  assert.ok(rx.test('await db.update(posts).set({ content: null }).where(x)'));
  assert.ok(!rx.test('await db.update(posts).set({ imageUrl: null }).where(x)'));
});
