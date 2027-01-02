import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBucket } from './build-bucket.js';
import { DISCOVERY_ALGO_VERSION } from './config.js';
import { GOLDEN_ALGO_VERSION, GOLDEN_OUTPUT } from './__tests__/golden.js';
import { SAVED_AREA, buildInput, generatedCandidates, signal } from './__tests__/fixtures.js';

const RULE = 'The order of the golden fixture changed: bump `DISCOVERY_ALGO_VERSION` and update the golden (src/discovery/__tests__/golden.ts). AD-64 rule 3.';

test('golden output: the order of a fixed fixture is pinned', () => {
  const output = buildBucket(
    buildInput({
      candidates: { anytime: generatedCandidates(60, 21), today: generatedCandidates(30, 22), next7: generatedCandidates(30, 23) },
      signals: [signal('fav-1', 'FAVORITE', ['MUSIC'], ['CONCERT']), signal('read-1', 'READ_10S', ['ART'], ['WORKSHOP'])],
      areas: [SAVED_AREA],
      discoveredIds: ['gen-0003', 'gen-0010'],
    }),
  );
  assert.deepEqual(output, GOLDEN_OUTPUT, RULE);
});

test('golden output: the golden was written for the current DISCOVERY_ALGO_VERSION', () => {
  assert.equal(GOLDEN_ALGO_VERSION, DISCOVERY_ALGO_VERSION, RULE);
});
