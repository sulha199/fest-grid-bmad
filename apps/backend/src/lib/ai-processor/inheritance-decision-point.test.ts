import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Story 11.19 (AC 7): the default-location decision is made once, in resolveAccountAndLocations, reached through
// buildExtractedEventMessage by processAiJob, the re-extract Apply and the stepped path. The first two are covered end to end
// (build-extracted-event-message.test.ts, apply-post-reextraction.test.ts); the stepped path has no suite (it needs the queue,
// Gemini and a cursor), so this guard pins the wiring: nothing but the builder may call the resolver, and every caller of the
// builder passes the post id the PUBLISHER lookup needs.
const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

test('only buildExtractedEventMessage calls resolveAccountAndLocations', () => {
  const callers = sourceFiles(SRC)
    .filter((file) => /\bresolveAccountAndLocations\s*\(/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(SRC, file).split('\\').join('/'))
    .sort();
  assert.deepStrictEqual(callers, ['lib/ai-processor/build-extracted-event-message.ts', 'lib/ai-processor/resolve-account-and-locations.ts']);
});

test('the builder passes the post id and the inherited default, never the plain default, to the transform', () => {
  const source = readFileSync(join(SRC, 'lib/ai-processor/build-extracted-event-message.ts'), 'utf8');
  assert.match(source, /postId: context\.postId/);
  assert.match(source, /transformGeminiResponseToEventInfo\(event, \{[^}]*inheritedDefaultLocation,/s);
  assert.doesNotMatch(source, /transformGeminiResponseToEventInfo\(event, \{[^}]*\bdefaultLocation,/s);
});

test('the three write paths reach the builder with a post id', () => {
  for (const file of ['lib/ai-processor/process-ai-job.ts', 'lib/ai-processor/process-extraction-step.ts', 'lib/extraction/apply-post-reextraction.ts']) {
    const source = readFileSync(join(SRC, file), 'utf8');
    const call = source.match(/buildExtractedEventMessage\([^)]*\{[^}]*\}/s);
    assert.ok(call, `${file} calls buildExtractedEventMessage`);
    assert.match(call[0], /\bpostId\b/, `${file} passes postId`);
  }
});
