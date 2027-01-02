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
  'lib/posts/persist-scraped-post.ts': 'a rescrape backfill passes a variable to `.set(`; it holds only video and image links, never `content` (pinned by the rescrape test)',
  'lib/ai-processor/resume-stalled-chains.ts': 'the resume pass clears the CURATOR_GUIDE caption',
  'lib/moderation-bridge/reextract/pending.ts': 'the Claude re-read that finishes a stranded post clears the CURATOR_GUIDE caption (privacy)',
};

/**
 * Every shape of a write to `posts.content = NULL` the scan knows. Each is matched on source text, so a shape needs an allow-list entry:
 *  - `.update(posts).set({ ... content: null ... })` with the braces balanced (a nested object before `content` is walked over);
 *  - `.update(posts).set(<anything but an object literal>)`, e.g. a variable: its content is not visible here;
 *  - raw SQL `UPDATE posts SET ... content = NULL`.
 */
function writesContentNull(source: string): boolean {
  if (/\bUPDATE\s+(?:"?public"?\.)?"?posts"?\s+SET\b[^;`]*?\bcontent\s*=\s*NULL\b/i.test(source)) return true;
  const start = /\.update\(\s*posts\s*\)\s*\.set\(\s*/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    const rest = source.slice(m.index + m[0].length);
    if (rest[0] !== '{') return true; // not an object literal: unreadable here
    let depth = 0;
    let end = rest.length;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '{') depth++;
      else if (rest[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    if (/\bcontent\s*:\s*null\b/.test(rest.slice(0, end))) return true;
  }
  return false;
}

test('posts.content is set to null only by the files this ratchet lists', () => {
  const files: Record<string, string> = {};
  collect(srcRoot, files);
  assert.ok(Object.keys(files).length > 200, 'the scan found the backend sources');
  const writers = Object.entries(files)
    .filter(([, source]) => writesContentNull(source))
    .map(([file]) => file.split(path.sep).join('/'))
    .sort();
  assert.deepStrictEqual(writers, Object.keys(ALLOWED_CONTENT_NULL_WRITERS).sort());
});

test('the caption-blank file makes no console call', () => {
  const source = fs.readFileSync(path.join(srcRoot, 'lib/posts/blank-expired-post-captions.ts'), 'utf8');
  assert.ok(!/console\./.test(source));
});

test('the scan recognises each shape of a null write and ignores an update that sets another column', () => {
  assert.ok(writesContentNull('await db.update(posts).set({ content: null }).where(x)'), 'plain object literal');
  assert.ok(writesContentNull('await db.update(posts).set({ x: { a: 1 }, content: null }).where(x)'), 'nested object before content');
  assert.ok(writesContentNull('await db.update(posts).set(patch).where(x)'), 'a variable argument');
  assert.ok(writesContentNull('await db.execute(sql`UPDATE posts SET content = NULL WHERE id = ${id}`)'), 'raw SQL');
  assert.ok(!writesContentNull('await db.update(posts).set({ imageUrl: null }).where(x)'));
  assert.ok(!writesContentNull('await db.update(posts).set({ content: next }).where(x)'), 'a non-null value');
  assert.ok(!writesContentNull('await db.execute(sql`UPDATE posts SET image_url = NULL`)'));
});
