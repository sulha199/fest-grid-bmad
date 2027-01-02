import test from 'node:test';
import * as assert from 'node:assert';
import postgres from 'postgres';
import { bandOf, crossPairs, isCandidate, samplePairs, scoreKeys, type CrossPair } from './measure-event-group-cross-similarity.js';
import type { SeriesEvent } from './measure-event-group-series-gaps.js';

// Epic 13 local POC, step 5: fictional rows. The scoring test needs the local test database (pg_trgm).
function fake(id: string, over: Partial<SeriesEvent> = {}): SeriesEvent {
  return { id, name: id, key: 'zorbel night market', stub: false, postId: `post-${id}`, accountId: id, url: null, createdAt: new Date('2090-01-01'), start: '2090-03-10', end: '2090-03-11', place: `Aula ${id}`, activity: null, ...over };
}

test('a candidate needs two accounts, two named places and dates at most 30 days apart', () => {
  const a = fake('alpha');
  assert.strictEqual(isCandidate(a, fake('beta')), true);
  assert.strictEqual(isCandidate(a, fake('beta', { start: '2090-04-10', end: '2090-04-10' })), true);
  assert.strictEqual(isCandidate(a, fake('beta', { start: '2090-04-11', end: '2090-04-11' })), false);
  assert.strictEqual(isCandidate(fake('beta', { start: '2090-04-11', end: null }), a), false);
  assert.strictEqual(isCandidate(a, fake('beta', { accountId: 'alpha' })), false);
  assert.strictEqual(isCandidate(a, fake('beta', { place: 'Aula alpha' })), false);
  assert.strictEqual(isCandidate(a, fake('beta', { place: null })), false);
  assert.strictEqual(isCandidate(a, fake('beta', { stub: true })), false);
});

test('pairs the events of two scored keys that are candidates', () => {
  const list = [fake('alpha'), fake('beta', { key: 'zorbel night markets' }), fake('gamma', { key: 'zorbel night markets', stub: true })];
  const pairs = crossPairs(list, [{ a: 'zorbel night market', b: 'zorbel night markets', score: 0.86 }]);
  assert.deepStrictEqual(pairs.map((p) => [p.first.id, p.second.id, p.score]), [['alpha', 'beta', 0.86]]);
});

test('the sample takes turns over the score bands, one pair per key pair and each event once, the same on every run', () => {
  assert.deepStrictEqual([0.75, 0.7999, 0.8, 0.85, 0.9, 0.95].map(bandOf), [0, 0, 1, 2, 3, 3]);
  const make = (score: number, n: number): CrossPair => ({ score, first: fake(`a${score}${n}`, { key: `k${score}${n}` }), second: fake(`b${score}${n}`, { key: `l${score}${n}` }) });
  const pairs = [0.76, 0.81, 0.86, 0.91].flatMap((score) => [1, 2, 3, 4, 5].map((n) => make(score, n)));
  const twin = { ...make(0.91, 1), second: fake('twin', { key: 'l0.911' }) };
  const sample = samplePairs([...pairs, twin], 8);
  assert.deepStrictEqual(sample.map((p) => bandOf(p.score)).sort(), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.strictEqual(new Set(sample.flatMap((p) => [p.first.id, p.second.id])).size, 16);
  assert.deepStrictEqual(samplePairs([...pairs, twin].reverse(), 8).map((p) => p.first.id), sample.map((p) => p.first.id));
  assert.strictEqual(samplePairs(pairs, 100).length, 20);
});

test('scores the keys with pg_trgm and keeps only the range', async () => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    const scores = await scoreKeys(sql, ['zorbel night market', 'zorbel night markets', 'zorbel night market', 'quillon choir evening', '']);
    assert.strictEqual(scores.length, 1);
    assert.deepStrictEqual([scores[0].a, scores[0].b], ['zorbel night market', 'zorbel night markets']);
    assert.ok(scores[0].score >= 0.75 && scores[0].score <= 0.95);
  } finally {
    await sql.end();
  }
});
