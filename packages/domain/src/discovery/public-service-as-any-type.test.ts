import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBucket } from './build-bucket.js';
import { SAVED_AREA, buildInput, candidate, example1Candidates, inDays, sameLists, signal } from './__tests__/fixtures.js';

// Story 11.40 (AC 6, owner 2026-12-25): a PUBLIC_SERVICE event is shown mixed with the others, so the discovery module treats the
// type string like any other. `types` are free strings there; there is no allow-list and no special case.

const anytime = (input: Parameters<typeof buildBucket>[0]) => buildBucket(input).anytime;

test('giving a candidate the type PUBLIC_SERVICE leaves the order unchanged compared with any other type string', () => {
  const base = example1Candidates();
  for (const target of base) {
    const run = (type: string) =>
      anytime(
        buildInput({
          candidates: sameLists(base.map((c) => (c.id === target.id ? { ...c, types: [type] } : c))),
          areas: [SAVED_AREA],
          signals: [signal('fav', 'FAVORITE', ['MUSIC'], ['CONCERT'])],
        }),
      );
    const ids = run('PUBLIC_SERVICE');
    assert.equal(ids.length, base.length);
    assert.deepEqual(ids, run('SOME_OTHER_TYPE'), `candidate ${target.id}`);
  }
});

test('an interest signal on a PUBLIC_SERVICE event raises candidates of that type like a signal on any other type', () => {
  // The signal event has a category of its own; the candidates share no category with it, so only the type can match.
  const run = (type: string) => {
    const candidates = [
      candidate('soon-other', { categories: ['FOOD'], types: ['WORKSHOP'], startDate: inDays(5) }),
      candidate('later-same-type', { categories: ['ART'], types: [type], startDate: inDays(40) }),
    ];
    return anytime(buildInput({ candidates: sameLists(candidates), signals: [signal('fav', 'FAVORITE', ['MUSIC'], [type])] }));
  };
  const publicService = run('PUBLIC_SERVICE');
  assert.deepEqual(publicService, run('BAZAAR'));
  // The matching candidate comes first although it starts 35 days later than the other one.
  assert.deepEqual(publicService, ['later-same-type', 'soon-other']);
});
