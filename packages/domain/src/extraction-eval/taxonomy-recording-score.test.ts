import { test } from 'node:test';
import assert from 'node:assert';
import {
  formatTaxonomyReport,
  parseTaxonomyLabels,
  readTaxonomyEvents,
  scoreTaxonomy,
  type TaxonomyCell,
  type TaxonomyLabels,
} from './taxonomy-recording-score.js';

// Everything here is fictional: made-up post ids, no caption, no URL.
// The set is the recorded posts, unless a test passes its own.
const score = (c: readonly TaxonomyCell[], l: TaxonomyLabels, set: readonly string[] = [...new Set(c.map((x) => x.postId))]) => scoreTaxonomy(c, l, set);
const ans = (types: string[], categories: string[]): string => JSON.stringify({ isEvent: true, events: [{ eventName: 'x', types, categories }] });
const cell = (postId: string, arm: 'A' | 'B', runIndex: number, text: string | undefined, outcome = 'answered'): TaxonomyCell => ({ postId, arm, runIndex, outcome, text });

const label = (kind: string, o: Partial<Omit<ReturnType<typeof base>, 'kind'>> = {}) => ({ ...base(kind), ...o });
const base = (kind: string) => ({ kind, expectedTypes: [] as string[], mustNotTypes: [] as string[], expectedCategories: [] as string[], mustNotCategories: [] as string[] });

// Sorted ids: p-a #1, p-b #2, p-c #3, p-d #4, p-e #5, p-f #6 (no label).
const labels: TaxonomyLabels = {
  'p-a': label('fun-run', { expectedTypes: ['ACTIVITY'], expectedCategories: ['SPORTS_AND_FITNESS'] }),
  'p-b': label('hike', { expectedCategories: ['NATURE_AND_ADVENTURE'], mustNotCategories: ['SCIENCE_AND_ENGINEERING'], mustNotTypes: ['ACTIVITY'] }),
  'p-c': label('none', { expectedTypes: ['COMPETITION'], expectedCategories: ['SPORTS_AND_FITNESS'] }),
  'p-d': label('parenting', { expectedCategories: ['PARENTING', 'FAMILY_AND_KIDS'] }),
  'p-e': label('none', { expectedCategories: ['SCIENCE_AND_ENGINEERING'], mustNotCategories: ['NATURE_AND_ADVENTURE'] }),
};

const cells: TaxonomyCell[] = [
  cell('p-a', 'A', 0, ans(['COMPETITION'], [])),
  cell('p-a', 'A', 1, ans(['ACTIVITY'], [])),
  cell('p-a', 'B', 0, ans(['ACTIVITY'], [])),
  cell('p-a', 'B', 1, ans(['ACTIVITY', 'COMPETITION'], [])),
  cell('p-b', 'A', 0, ans([], ['NATURE_AND_ADVENTURE'])),
  cell('p-b', 'A', 1, ans(['ACTIVITY'], ['SCIENCE_AND_ENGINEERING'])),
  cell('p-b', 'B', 0, ans([], ['NATURE_AND_ADVENTURE'])),
  cell('p-b', 'B', 1, undefined, 'capped'),
  cell('p-c', 'A', 0, ans(['COMPETITION'], [])),
  cell('p-c', 'A', 1, ans(['ACTIVITY'], [])),
  cell('p-c', 'B', 0, ans(['COMPETITION'], [])),
  cell('p-c', 'B', 1, 'not json'),
  cell('p-d', 'A', 0, ans([], ['PARENTING', 'FAMILY_AND_KIDS'])),
  cell('p-d', 'A', 1, ans([], ['FAMILY_AND_KIDS'])),
  cell('p-d', 'B', 0, ans([], ['PARENTING'])),
  cell('p-d', 'B', 1, ans([], ['PARENTING', 'FAMILY_AND_KIDS'])),
  cell('p-e', 'A', 0, ans([], ['SCIENCE_AND_ENGINEERING', 'NATURE_AND_ADVENTURE'])),
  cell('p-e', 'A', 1, ans([], ['SCIENCE_AND_ENGINEERING'])),
  cell('p-e', 'B', 0, ans([], ['SCIENCE_AND_ENGINEERING'])),
  cell('p-e', 'B', 1, ans([], ['NATURE_AND_ADVENTURE'])),
  cell('p-f', 'A', 0, '{"events":[]}'),
];

test('scoreTaxonomy counts the new values per arm (hand-calculated)', () => {
  const r = score(cells, labels);
  assert.strictEqual(r.postsInSet, 6);
  assert.strictEqual(r.postsLabelled, 5);
  assert.deepStrictEqual(r.postsWithoutLabels, [6]);

  const [activity, parenting, nature] = r.newValues;
  assert.strictEqual(activity!.value, 'ACTIVITY');
  assert.deepStrictEqual(activity!.labelledPosts, [1]);
  assert.deepStrictEqual(activity!.kindCounts, { 'fun-run': 1 });
  // Arm A: p-a runs: COMPETITION only (miss), ACTIVITY (hit). Forbidden on p-b run 1. Unlabelled on p-c run 1.
  assert.deepStrictEqual(activity!.A, { answeredRuns: 2, hitRuns: 1, missRuns: 1, postsWithMisses: [1], forbiddenRuns: 1, unlabelledRuns: 1 });
  assert.deepStrictEqual(activity!.B, { answeredRuns: 2, hitRuns: 2, missRuns: 0, postsWithMisses: [], forbiddenRuns: 0, unlabelledRuns: 0 });

  assert.strictEqual(parenting!.value, 'PARENTING');
  assert.deepStrictEqual(parenting!.labelledPosts, [4]);
  assert.deepStrictEqual(parenting!.A, { answeredRuns: 2, hitRuns: 1, missRuns: 1, postsWithMisses: [4], forbiddenRuns: 0, unlabelledRuns: 0 });
  assert.deepStrictEqual(parenting!.B, { answeredRuns: 2, hitRuns: 2, missRuns: 0, postsWithMisses: [], forbiddenRuns: 0, unlabelledRuns: 0 });

  assert.strictEqual(nature!.value, 'NATURE_AND_ADVENTURE');
  assert.deepStrictEqual(nature!.labelledPosts, [2]);
  // p-b: A answered twice (hit, miss), B answered once (the capped run is not a run). p-e forbids it: A run 0, B run 1 carry it.
  assert.deepStrictEqual(nature!.A, { answeredRuns: 2, hitRuns: 1, missRuns: 1, postsWithMisses: [2], forbiddenRuns: 1, unlabelledRuns: 0 });
  assert.deepStrictEqual(nature!.B, { answeredRuns: 1, hitRuns: 1, missRuns: 0, postsWithMisses: [], forbiddenRuns: 1, unlabelledRuns: 0 });
});

test('scoreTaxonomy counts false moves away from the watched values, only on posts with no new value', () => {
  const r = score(cells, labels);
  const [competition, family, science] = r.watched;
  assert.strictEqual(competition!.value, 'COMPETITION');
  assert.deepStrictEqual(competition!.posts, [3]);
  // p-c: arm A lost COMPETITION on run 1 and carries ACTIVITY there; arm B answered once (the unreadable run is not counted).
  assert.deepStrictEqual(competition!.A, { answeredRuns: 2, lostRuns: 1, lostToNewValueRuns: 1, postsWithLosses: [3] });
  assert.deepStrictEqual(competition!.B, { answeredRuns: 1, lostRuns: 0, lostToNewValueRuns: 0, postsWithLosses: [] });
  // p-d expects PARENTING too, so it is not a watched post.
  assert.strictEqual(family!.value, 'FAMILY_AND_KIDS');
  assert.deepStrictEqual(family!.posts, []);
  assert.deepStrictEqual(family!.A, { answeredRuns: 0, lostRuns: 0, lostToNewValueRuns: 0, postsWithLosses: [] });
  assert.strictEqual(science!.value, 'SCIENCE_AND_ENGINEERING');
  assert.deepStrictEqual(science!.posts, [5]);
  assert.deepStrictEqual(science!.A, { answeredRuns: 2, lostRuns: 0, lostToNewValueRuns: 0, postsWithLosses: [] });
  assert.deepStrictEqual(science!.B, { answeredRuns: 2, lostRuns: 1, lostToNewValueRuns: 1, postsWithLosses: [5] });
});

test('a lost run that carries no new value is a loss but not a move to a new value; posts are listed once and in order', () => {
  const only: TaxonomyCell[] = [
    cell('p-c', 'A', 0, ans(['FESTIVAL'], [])),
    cell('p-c', 'A', 1, ans([], [])),
    cell('p-g', 'A', 0, ans([], [])),
    cell('p-g', 'A', 1, ans([], [])),
  ];
  const l: TaxonomyLabels = { 'p-c': labels['p-c']!, 'p-g': label('none', { expectedTypes: ['COMPETITION'] }) };
  const competition = score(only, l).watched[0]!;
  assert.deepStrictEqual(competition.A, { answeredRuns: 4, lostRuns: 4, lostToNewValueRuns: 0, postsWithLosses: [1, 2] });
  const placed = score([cell('p-g', 'A', 0, ans([], [])), cell('p-g', 'A', 1, ans([], [])), cell('p-a', 'A', 0, ans([], [])), cell('p-a', 'A', 1, ans([], []))], labels).newValues[0]!;
  assert.deepStrictEqual(placed.A.postsWithMisses, [1]);
});

test('post misses are sorted by post number', () => {
  const l: TaxonomyLabels = {
    'p-1': label('a', { expectedCategories: ['PARENTING'] }),
    'p-2': label('a', { expectedCategories: ['PARENTING'] }),
  };
  const out = score([cell('p-2', 'A', 0, ans([], [])), cell('p-1', 'A', 0, ans([], []))], l);
  assert.deepStrictEqual(out.newValues[1]!.A.postsWithMisses, [1, 2]);
  const w: TaxonomyLabels = { 'p-1': label('a', { expectedCategories: ['FAMILY_AND_KIDS'] }), 'p-2': label('a', { expectedCategories: ['FAMILY_AND_KIDS'] }) };
  const out2 = score([cell('p-2', 'A', 0, ans([], [])), cell('p-1', 'A', 0, ans([], []))], w);
  assert.deepStrictEqual(out2.watched[1]!.A.postsWithLosses, [1, 2]);
});

test('readTaxonomyEvents reads tolerantly and returns null for anything that is not an event answer', () => {
  assert.strictEqual(readTaxonomyEvents(undefined), null);
  assert.strictEqual(readTaxonomyEvents('nope'), null);
  assert.strictEqual(readTaxonomyEvents('[]'), null);
  assert.strictEqual(readTaxonomyEvents('{"events":"x"}'), null);
  assert.deepStrictEqual(readTaxonomyEvents('{"events":[1,{"types":["A",2],"categories":"x"},{"categories":["B",3]}]}'), [
    { types: ['A'], categories: [] },
    { types: [], categories: ['B'] },
  ]);
});

test('parseTaxonomyLabels validates and defaults the lists', () => {
  assert.deepStrictEqual({ ...parseTaxonomyLabels({ x: { kind: 'hike', expectedCategories: ['NATURE_AND_ADVENTURE'] } }, 'f') }, {
    x: { kind: 'hike', expectedTypes: [], mustNotTypes: [], expectedCategories: ['NATURE_AND_ADVENTURE'], mustNotCategories: [] },
  });
  assert.throws(() => parseTaxonomyLabels([], 'f'), /f: taxonomy labels must be a JSON object/);
  assert.throws(() => parseTaxonomyLabels({ x: 'y' }, 'f'), /entry 1 needs a string kind/);
  assert.throws(() => parseTaxonomyLabels({ x: { kind: 1 } }, 'f'), /entry 1 needs a string kind/);
  assert.throws(() => parseTaxonomyLabels({ x: { kind: 'k', expectedTypes: 'ACTIVITY', mustNotTypes: [1] } }, 'f'), /expectedTypes must be a list of strings; entry 1: mustNotTypes/);
});

test('formatTaxonomyReport prints counts and #n only', () => {
  const text = formatTaxonomyReport(score(cells, labels)).join('\n');
  assert.match(text, /Posts in the set: 6; labelled: 5; without labels \(not scored\): #6\./);
  assert.match(text, /### ACTIVITY\nLabelled posts: 1 \(#1\); kinds: fun-run 1\./);
  assert.match(text, /- Arm A: runs 2, carry it 1, misses 1 \(posts #1\); on posts that forbid it 1; on other posts 1\./);
  assert.match(text, /### COMPETITION\nPosts: 1 \(#3\)\./);
  assert.match(text, /- Arm A: runs 2, lost it 1 \(of which to a new value 1; posts #3\)\./);
  assert.match(text, /### FAMILY_AND_KIDS\nPosts: 0 \(none\)\./);
  for (const id of ['p-a', 'p-b', 'p-c', 'p-d', 'p-e', 'p-f']) assert.ok(!text.includes(id), `${id} must not appear`);
  const bare = formatTaxonomyReport(score([], {})).join('\n');
  assert.match(bare, /Posts in the set: 0; labelled: 0; without labels \(not scored\): none\./);
  assert.match(bare, /Labelled posts: 0 \(none\)\./);
});

test('unreadable answered runs are counted per arm, with their post numbers, and in no figure', () => {
  const r = score(cells, labels);
  assert.deepStrictEqual(r.unreadable, { A: { runs: 0, posts: [] }, B: { runs: 1, posts: [3] } });
  const two = score([cell('p-b', 'A', 0, 'x'), cell('p-a', 'A', 0, undefined), cell('p-a', 'A', 1, 'x')], labels);
  assert.deepStrictEqual(two.unreadable.A, { runs: 3, posts: [1, 2] });
  assert.match(formatTaxonomyReport(two).join('\n'), /Arm A: unreadable answered runs \(counted nowhere below\): 3 \(posts #1, #2\)\./);
});

test('label entries that match no post of the set are reported by position, never by id', () => {
  const l: TaxonomyLabels = { 'p-a': labels['p-a']!, 'p-typo': label('none') };
  const r = score([cell('p-a', 'A', 0, ans([], []))], l);
  assert.deepStrictEqual(r.unmatchedLabelEntries, [2]);
  const text = formatTaxonomyReport(r).join('\n');
  assert.match(text, /match no post of the set: 1 \(entries 2 of the labels file\)\./);
  assert.ok(!text.includes('p-typo'));
});

test('posts are numbered over the frozen set, so a post with no cell does not shift the others', () => {
  const r = score([cell('p-c', 'A', 0, ans([], []))], labels, ['p-c', 'p-a', 'p-b']);
  assert.strictEqual(r.postsInSet, 3);
  assert.deepStrictEqual(r.watched[0]!.posts, [3]);
  assert.throws(() => score([cell('p-z', 'A', 0, ans([], []))], labels, ['p-a']), /not in the frozen set/);
});

test('a post id that names an object member is an ordinary id', () => {
  const l = parseTaxonomyLabels(JSON.parse('{"__proto__":{"kind":"none","expectedTypes":["COMPETITION"]}}'), 'f');
  const r = score([cell('__proto__', 'A', 0, ans([], [])), cell('constructor', 'A', 0, ans([], []))], l);
  assert.deepStrictEqual(r.postsWithoutLabels, [2]);
  assert.deepStrictEqual(r.watched[0]!.posts, [1]);
  assert.deepStrictEqual(score([cell('constructor', 'A', 0, ans([], []))], {}).postsWithoutLabels, [1]);
});
