import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBucket } from './build-bucket.js';
import { DEFAULT_DISCOVERY_CONFIG, type BuildSlot, type DiscoveryConfig } from './config.js';
import { seededHash } from './seeded-order.js';
import type { DiscoveryCandidate } from './types.js';
import {
  CENTRE,
  EXAMPLE_SIGNALS,
  NOW,
  SAVED_AREA,
  TODAY,
  buildInput,
  candidate,
  example1Candidates,
  generatedCandidates,
  inDays,
  notInterested,
  sameLists,
  signal,
  venueAt,
} from './__tests__/fixtures.js';

const withSlots = (slotsBuild: BuildSlot[], extra: Partial<DiscoveryConfig> = {}): DiscoveryConfig => ({
  ...DEFAULT_DISCOVERY_CONFIG,
  slotsBuild,
  ...extra,
});
const anonymousWithSlots = (slotsAnonymous: BuildSlot[]): DiscoveryConfig => ({
  ...DEFAULT_DISCOVERY_CONFIG,
  slotsAnonymous,
});
const anytime = (input: Parameters<typeof buildBucket>[0]) => buildBucket(input).anytime;
const example1 = (overrides = {}) =>
  buildInput({ candidates: sameLists(example1Candidates()), signals: EXAMPLE_SIGNALS, areas: [SAVED_AREA], ...overrides });

test('example 1: the match group is (interest and area), interest only, then area only: A B D C E G, F outside', () => {
  const ids = anytime(example1({ config: withSlots(['M']) }));
  assert.deepEqual(ids, ['A', 'B', 'D', 'C', 'E', 'G', 'F']);
});

test('example 2: the 10-card mix M M S M N M S M X M on the example candidates', () => {
  // M: A, B; S: F (2 days); M: D; N: G (newest post); M: C; S: E; then nothing is left
  assert.deepEqual(anytime(example1()), ['A', 'B', 'F', 'D', 'G', 'C', 'E']);
});

test('example 2: every slot is filled by its own group first, then the match group, then date', () => {
  const candidates = [
    ...Array.from({ length: 5 }, (_, i) =>
      candidate(`match-${i}`, { categories: ['MUSIC'], startDate: inDays(20 + i), postedAt: `2026-10-0${i + 1}T00:00:00.000Z` }),
    ),
    candidate('soon-1', { categories: ['FOOD'], startDate: inDays(1), postedAt: '2026-10-10T00:00:00.000Z' }),
    candidate('soon-2', { categories: ['FOOD'], startDate: inDays(2), postedAt: '2026-10-11T00:00:00.000Z' }),
    candidate('new-1', { categories: ['FOOD'], startDate: inDays(40), postedAt: '2026-12-23T00:00:00.000Z' }),
    candidate('explore-1', { categories: ['FOOD'], startDate: inDays(50), postedAt: '2026-09-01T00:00:00.000Z' }),
  ];
  const signals = [signal('fav', 'FAVORITE', ['MUSIC'])];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), signals }));
  // slots:  M        M        S         M        N        M        S         M        X
  assert.deepEqual(ids, ['match-0', 'match-1', 'soon-1', 'match-2', 'new-1', 'match-3', 'soon-2', 'match-4', 'explore-1']);
});

test('example 3: an account cap skips the third card of one account while another can take the slot', () => {
  const candidates = [
    candidate('A1', { categories: ['MUSIC'], accountId: 'acc-1', startDate: inDays(1) }),
    candidate('A2', { categories: ['MUSIC'], accountId: 'acc-1', startDate: inDays(2) }),
    candidate('A3', { categories: ['MUSIC'], accountId: 'acc-1', startDate: inDays(3) }),
    candidate('B', { categories: ['MUSIC'], accountId: 'acc-2', startDate: inDays(4) }),
  ];
  const signals = [signal('fav', 'FAVORITE', ['MUSIC'])];
  const input = buildInput({ candidates: sameLists(candidates), signals, config: withSlots(['M']) });
  assert.deepEqual(anytime(input), ['A1', 'A2', 'B', 'A3']);
  const onlyOneAccount = buildInput({ candidates: sameLists(candidates.slice(0, 3)), signals, config: withSlots(['M']) });
  assert.deepEqual(anytime(onlyOneAccount), ['A1', 'A2', 'A3'], 'nothing else is left: the cap gives way');
});

test('an account is capped at 20 in a list; a null account has no cap', () => {
  const crowded = Array.from({ length: 25 }, (_, i) => candidate(`a${String(i).padStart(2, '0')}`, { accountId: 'acc-1', startDate: inDays(i) }));
  const others = Array.from({ length: 5 }, (_, i) => candidate(`b${i}`, { accountId: 'acc-2', startDate: inDays(30 + i) }));
  const config = { ...DEFAULT_DISCOVERY_CONFIG, accountCapPerWindow: 100 };
  const ids = anytime(buildInput({ candidates: sameLists([...crowded, ...others]), config }));
  assert.equal(ids.length, 30);
  assert.deepEqual(ids.slice(0, 20), crowded.slice(0, 20).map((c) => c.id));
  assert.deepEqual(ids.slice(20, 25), others.map((c) => c.id));
  assert.deepEqual(ids.slice(25), crowded.slice(20).map((c) => c.id), 'the cap gives way when nothing else is left');

  const nullAccount = Array.from({ length: 6 }, (_, i) => candidate(`n${i}`, { startDate: inDays(i) }));
  assert.deepEqual(anytime(buildInput({ candidates: sameLists(nullAccount) })), nullAccount.map((c) => c.id));
});

test('example 4: at most 2 religion or holiday cards in any 10, giving way only when nothing else is left', () => {
  const neutral = [
    candidate('N1', { categories: ['RELIGION_AND_SPIRITUALITY'], startDate: inDays(1) }),
    candidate('N2', { categories: ['HOLIDAY'], startDate: inDays(2) }),
    candidate('N3', { categories: ['RELIGION_AND_SPIRITUALITY'], startDate: inDays(3) }),
    candidate('N4', { categories: ['HOLIDAY', 'MUSIC'], startDate: inDays(4) }),
    candidate('N5', { categories: ['HOLIDAY'], startDate: inDays(5) }),
  ];
  const plain = Array.from({ length: 8 }, (_, i) => candidate(`P${i + 1}`, { categories: ['FOOD'], startDate: inDays(6 + i) }));
  const ids = anytime(buildInput({ candidates: sameLists([...neutral, ...plain]) }));
  assert.deepEqual(ids, ['N1', 'N2', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'N3', 'N4', 'N5']);
});

test('example 5: three marks of Music in 7 days make Music weaker, not hidden', () => {
  const candidates = [
    candidate('music', { categories: ['MUSIC'], startDate: inDays(1) }),
    candidate('sports', { categories: ['SPORTS'], startDate: inDays(2) }),
  ];
  const signals = [signal('fav-music', 'FAVORITE', ['MUSIC']), signal('fav-sports', 'FAVORITE', ['SPORTS'])];
  const config = withSlots(['M']);
  const plain = buildInput({ candidates: sameLists(candidates), signals, config });
  assert.deepEqual(anytime(plain), ['music', 'sports'], 'equal points: the earlier date leads');
  const marks = [1, 2, 3].map((d, i) => notInterested(`x${i}`, ['MUSIC'], new Date(NOW.getTime() - d * 86_400_000).toISOString()));
  assert.deepEqual(anytime({ ...plain, notInterested: marks }), ['sports', 'music']);
});

test('example 6: a discovered event goes below every undiscovered one, unless it starts within 3 days', () => {
  const ids = anytime(example1({ discoveredIds: ['A', 'F'] }));
  // undiscovered pool B D F C G E (F starts in 2 days, so it is not demoted), then A
  assert.deepEqual(ids, ['B', 'D', 'F', 'C', 'G', 'E', 'A']);
  assert.equal(ids.at(-1), 'A', 'A, 12 days away and never opened, is last');
  assert.equal(ids.indexOf('F'), 2, 'F, 2 days away, keeps the starting-soon slot');
});

test('discovered events fill from the discovered pool only when the undiscovered ones run out, by the same rules', () => {
  const far = (id: string, day: number) => candidate(id, { categories: ['FOOD'], startDate: inDays(day) });
  const candidates = [far('d1', 10), far('u1', 20), far('d2', 11), far('u2', 21)];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), discoveredIds: ['d1', 'd2'] }));
  assert.deepEqual(ids, ['u1', 'u2', 'd1', 'd2']);
  const allDiscovered = buildInput({ candidates: sameLists(candidates), discoveredIds: ['d1', 'd2', 'u1', 'u2'] });
  const noneDiscovered = buildInput({ candidates: sameLists(candidates) });
  assert.deepEqual(anytime(allDiscovered), anytime(noneDiscovered));
});

test('a discovered event that starts within 3 days is not demoted, 4 days is; a month date is always demoted', () => {
  const now = new Date('2027-04-28T05:00:00.000Z');
  const candidates = [
    candidate('month', { startDate: '2027-05-01', datePrecision: 'month' }),
    candidate('three', { startDate: '2027-05-01' }),
    candidate('four', { startDate: '2027-05-02' }),
    candidate('later', { startDate: '2027-05-10' }),
  ];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), discoveredIds: ['month', 'three', 'four'], now }));
  assert.deepEqual(ids, ['three', 'later', 'month', 'four']);
});

test('a discovered event that was opened, favorited or added to the calendar is not demoted', () => {
  const candidates = [candidate('opened', { startDate: inDays(10) }), candidate('other', { startDate: inDays(20) })];
  const signals = [signal('opened', 'READ_5S', ['FOOD'])];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), signals, discoveredIds: ['opened', 'other'] }));
  assert.deepEqual(ids, ['opened', 'other']);
});

test('an event opened for any length (openedIds) is not demoted, like a signal event', () => {
  const candidates = [candidate('opened', { startDate: inDays(10) }), candidate('other', { startDate: inDays(20) })];
  const input = buildInput({ candidates: sameLists(candidates), discoveredIds: ['opened'] });
  assert.deepEqual(anytime(input), ['other', 'opened']);
  assert.deepEqual(anytime({ ...input, openedIds: ['opened'] }), ['opened', 'other']);
  assert.deepEqual(anytime({ ...input, mode: 'ANONYMOUS', openedIds: ['opened'] }), ['opened', 'other']);
});

test('the anonymous list keeps no discovered record: discoveredIds is ignored', () => {
  const candidates = [candidate('near', { startDate: inDays(10) }), candidate('far', { startDate: inDays(20) })];
  const input = buildInput({ candidates: sameLists(candidates), mode: 'ANONYMOUS', userSeed: 'anonymous' });
  assert.deepEqual(anytime({ ...input, discoveredIds: ['near'] }), anytime(input));
  assert.deepEqual(anytime({ ...input, discoveredIds: ['near'] }), ['near', 'far']);
});

test('a discovered event ranks below every undiscovered one even when that breaks a cap (AD-64 rule 6)', () => {
  const account = (id: string, accountId: string, day: number) =>
    candidate(id, { accountId, startDate: inDays(day) });
  const candidates = [account('u1', 'acc', 10), account('u2', 'acc', 11), account('u3', 'acc', 12), account('d1', 'other', 13)];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), discoveredIds: ['d1'] }));
  assert.deepEqual(ids, ['u1', 'u2', 'u3', 'd1'], 'u3 is the third of one account in 10 cards, yet it leads the discovered d1');
});

test('an unparseable postedAt sorts like a missing one', () => {
  const candidates = [
    candidate('bad', { postedAt: 'not a date', startDate: inDays(10) }),
    candidate('good', { postedAt: '2026-12-20T00:00:00.000Z', startDate: inDays(20) }),
  ];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), config: anonymousWithSlots(['N']), mode: 'ANONYMOUS', userSeed: 'anonymous' }));
  assert.deepEqual(ids, ['good', 'bad']);
});

test('example 9: no signal gives in area by start date, then the rest by start date, no slot mix', () => {
  assert.deepEqual(anytime(example1({ signals: [] })), ['E', 'G', 'D', 'A', 'B', 'F', 'C']);
});

test('example 9: with no area it is start date only; a religion-only calendar entry is no signal', () => {
  const dateOnly = ['F', 'E', 'G', 'D', 'C', 'A', 'B'];
  assert.deepEqual(anytime(example1({ signals: [], areas: [] })), dateOnly);
  const religionOnly = [EXAMPLE_SIGNALS[3]];
  assert.deepEqual(anytime(example1({ signals: religionOnly, areas: [] })), dateOnly);
  assert.deepEqual(anytime(example1({ signals: religionOnly })), ['E', 'G', 'D', 'A', 'B', 'F', 'C']);
});

test('the browser location counts as an area within 30 km, for a signed-in user only', () => {
  const candidates = [
    candidate('far', { startDate: inDays(1), venues: [venueAt(31)] }),
    candidate('near', { startDate: inDays(2), venues: [venueAt(29)] }),
  ];
  const input = buildInput({ candidates: sameLists(candidates), browserLocation: CENTRE });
  assert.deepEqual(anytime(input), ['near', 'far']);
  assert.deepEqual(anytime({ ...input, mode: 'ANONYMOUS' }), ['far', 'near'], 'anonymous ignores the location');
  assert.deepEqual(anytime({ ...input, browserLocation: undefined }), ['far', 'near']);
});

test('anonymous: the 10-card mix D D S D N D S D D D, signals, areas and the browser location ignored', () => {
  const ids = anytime(example1({ mode: 'ANONYMOUS', browserLocation: CENTRE }));
  // date order F E G D C A B; S = F E G D; N = newest post first
  assert.deepEqual(ids, ['F', 'E', 'G', 'D', 'C', 'A', 'B']);
  const without = anytime(example1({ mode: 'ANONYMOUS', signals: [], areas: [], browserLocation: null }));
  assert.deepEqual(ids, without);
});

test('anonymous: S and N take their own slots (positions 3, 5 and 7), exploration is off', () => {
  const candidates = Array.from({ length: 12 }, (_, i) =>
    candidate(`e${String(i).padStart(2, '0')}`, {
      startDate: inDays(i < 4 ? 20 + i : i < 8 ? 40 + i : 1 + (i - 8)),
      postedAt: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00.000Z`,
    }),
  );
  const ids = anytime(buildInput({ mode: 'ANONYMOUS', userSeed: 'anonymous', candidates: sameLists(candidates) }));
  // date order e08 e09 e10 e11 (days 1-4) e00..e03 (20-23) e04..e07 (44-47); slots D D S D N D S D D D
  assert.deepEqual(ids, ['e08', 'e09', 'e10', 'e11', 'e07', 'e00', 'e01', 'e02', 'e03', 'e04', 'e05', 'e06']);
  // position 4 is the N slot: the newest unused post (e07), not the next date (e00)
});

test('S: starting soon is 0 to 7 days on a day-precision date; yesterday, 8 days, a month date and no date are not', () => {
  const candidates = [
    candidate('past', { startDate: inDays(-1) }),
    candidate('today', { startDate: inDays(0) }),
    candidate('month', { startDate: inDays(3), datePrecision: 'month' }),
    candidate('seven', { startDate: inDays(7) }),
    candidate('eight', { startDate: inDays(8) }),
    candidate('undated', { startDate: null }),
  ];
  const ids = anytime(buildInput({ mode: 'ANONYMOUS', candidates: sameLists(candidates), config: anonymousWithSlots(['S']) }));
  assert.deepEqual(ids, ['today', 'seven', 'past', 'month', 'eight', 'undated']);
});

test('example 10: on 28 April a month-only "May 2027" is not starting soon and sorts after the day events of its date', () => {
  const now = new Date('2027-04-28T05:00:00.000Z');
  const config = anonymousWithSlots(['S']);
  const month = candidate('H', { startDate: '2027-05-01', datePrecision: 'month' });
  const day = candidate('I', { startDate: '2027-05-02' });
  const later = candidate('J', { startDate: '2027-05-05' });
  const asMonth = anytime(buildInput({ mode: 'ANONYMOUS', candidates: sameLists([month, day, later]), config, now }));
  assert.deepEqual(asMonth, ['I', 'J', 'H']);
  const asDay = anytime(buildInput({ mode: 'ANONYMOUS', candidates: sameLists([{ ...month, datePrecision: 'day' }, day, later]), config, now }));
  assert.deepEqual(asDay, ['H', 'I', 'J']);
  const sameDate = candidate('K', { startDate: '2027-05-01' });
  assert.deepEqual(
    anytime(buildInput({ candidates: sameLists([{ ...month, id: 'A-month' }, { ...sameDate, id: 'Z-day' }]), now })),
    ['Z-day', 'A-month'],
    'on the same date the day-precision event comes first even with a later id',
  );
});

test('the viewer day comes from the zone: 12:00 UTC is already the 25th in Auckland', () => {
  const now = new Date('2026-12-24T12:00:00.000Z');
  const candidates = [candidate('yesterday', { startDate: '2026-12-24' }), candidate('today', { startDate: '2026-12-25' })];
  const config = anonymousWithSlots(['S']);
  const base = buildInput({ mode: 'ANONYMOUS', candidates: sameLists(candidates), config, now });
  assert.deepEqual(anytime({ ...base, timeZone: 'UTC' }), ['yesterday', 'today']);
  assert.deepEqual(anytime({ ...base, timeZone: 'Pacific/Auckland' }), ['today', 'yesterday']);
  assert.deepEqual(anytime({ ...base, timeZone: 'Not/AZone' }), ['yesterday', 'today'], 'an invalid zone falls back to UTC');
});

test('newly posted: newest first, no post time last, equal times by id', () => {
  const candidates = [
    candidate('n-null-b', { postedAt: null, startDate: inDays(1) }),
    candidate('n-old', { postedAt: '2026-12-01T00:00:00.000Z', startDate: inDays(2) }),
    candidate('n-null-a', { postedAt: null, startDate: inDays(3) }),
    candidate('n-new-b', { postedAt: '2026-12-20T00:00:00.000Z', startDate: inDays(4) }),
    candidate('n-new-a', { postedAt: '2026-12-20T00:00:00.000Z', startDate: inDays(5) }),
  ];
  const ids = anytime(buildInput({ mode: 'ANONYMOUS', candidates: sameLists(candidates), config: anonymousWithSlots(['N']) }));
  assert.deepEqual(ids, ['n-new-a', 'n-new-b', 'n-old', 'n-null-a', 'n-null-b']);
});

test('exploration: interest-0 candidates in the order of the seeded hash of user, viewer day and event id', () => {
  const explorers = ['x1', 'x2', 'x3', 'x4', 'x5'].map((id, i) => candidate(id, { categories: ['FOOD'], startDate: inDays(30 + i) }));
  const liked = candidate('liked', { categories: ['MUSIC'], startDate: inDays(40) });
  const signals = [signal('fav', 'FAVORITE', ['MUSIC'])];
  const expected = (seed: string) =>
    [...explorers].map((c) => c.id).sort((a, b) => seededHash(seed, TODAY, a) - seededHash(seed, TODAY, b));
  const run = (userSeed: string) =>
    anytime(buildInput({ candidates: sameLists([liked, ...explorers]), signals, userSeed, config: withSlots(['X']) }));
  assert.deepEqual(run('user-1'), [...expected('user-1'), 'liked']);
  assert.deepEqual(run('user-2'), [...expected('user-2'), 'liked']);
  assert.notDeepEqual(expected('user-1'), expected('user-2'), 'the seed changes the order');
  assert.deepEqual(run('user-1'), run('user-1'));
});

test('the match group breaks ties by interest, then date, then id', () => {
  const candidates = [
    candidate('b', { categories: ['MUSIC'], startDate: inDays(5) }),
    candidate('a', { categories: ['MUSIC'], startDate: inDays(5) }),
    candidate('later', { categories: ['MUSIC'], startDate: inDays(6) }),
    candidate('strong', { categories: ['SPORTS'], startDate: inDays(30) }),
  ];
  const signals = [signal('fav', 'FAVORITE', ['SPORTS']), signal('r1', 'READ_10S', ['MUSIC'])];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), signals, config: withSlots(['M']) }));
  assert.deepEqual(ids, ['strong', 'a', 'b', 'later']);
});

test('lists are ranked independently; empty arrays, no candidates and fewer candidates than slots are fine', () => {
  const result = buildBucket(
    buildInput({
      candidates: { anytime: [candidate('a1')], today: [], next7: [candidate('n1'), candidate('n2')] },
    }),
  );
  assert.deepEqual(result, { anytime: ['a1'], today: [], next7: ['n1', 'n2'] });
  assert.deepEqual(buildBucket(buildInput()), { anytime: [], today: [], next7: [] });
});

test('a candidate id repeated in an array is placed once', () => {
  const twice = [candidate('a', { startDate: inDays(1) }), candidate('a', { startDate: inDays(1) }), candidate('b', { startDate: inDays(2) })];
  assert.deepEqual(anytime(buildInput({ candidates: sameLists(twice) })), ['a', 'b']);
});

test('null start date sorts last and is never starting soon; a venue-less candidate is not in area', () => {
  const candidates = [
    candidate('undated', { startDate: null, venues: [venueAt(1)] }),
    candidate('dated', { startDate: inDays(30), venues: [] }),
    candidate('dated-in-area', { startDate: inDays(40), venues: [venueAt(1)] }),
  ];
  const ids = anytime(buildInput({ candidates: sameLists(candidates), areas: [SAVED_AREA] }));
  // no signal: in area by date (the undated one last), then the venue-less one
  assert.deepEqual(ids, ['dated-in-area', 'undated', 'dated']);
  const anonymous = anytime(buildInput({ mode: 'ANONYMOUS', candidates: sameLists(candidates), config: anonymousWithSlots(['S']) }));
  assert.deepEqual(anonymous, ['dated', 'dated-in-area', 'undated'], 'the undated candidate is never starting soon and sorts last');
});

test('at most 200 new ids per list, never a repeat, same input gives the same output', () => {
  const candidates = generatedCandidates(5000, 11);
  const signals = [signal('fav-1', 'FAVORITE', ['MUSIC'], ['CONCERT']), signal('read-1', 'READ_10S', ['ART'], ['WORKSHOP'])];
  const input = buildInput({ candidates: sameLists(candidates), signals, areas: [SAVED_AREA] });
  const first = buildBucket(input);
  for (const list of [first.anytime, first.today, first.next7]) {
    assert.equal(list.length, 200);
    assert.equal(new Set(list).size, 200);
  }
  assert.deepEqual(buildBucket(input), first);
  assert.equal(anytime({ ...input, config: withSlots(['M'], { maxNewIdsPerList: 7 }) }).length, 7);
});

test('a passed limit ranks that many ids per list and does not change the ids before it', () => {
  for (const mode of ['ANONYMOUS', 'USER'] as const) {
    const input = buildInput({ candidates: sameLists(generatedCandidates(2500, 11)), mode, userSeed: 'anonymous' });
    const lists = buildBucket({ ...input, limit: 2000 });
    for (const list of [lists.anytime, lists.today, lists.next7]) {
      assert.equal(list.length, 2000);
      assert.equal(new Set(list).size, 2000);
    }
    const short = buildBucket(input);
    assert.equal(short.anytime.length, 200);
    assert.deepEqual(lists.anytime.slice(0, 200), short.anytime);
  }
});

test('invariant: no 10 consecutive cards break the account or the religion and holiday cap when others are available', () => {
  const candidates = generatedCandidates(400, 3, 60);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const signals = [signal('fav-1', 'FAVORITE', ['MUSIC'], ['CONCERT']), signal('read-1', 'READ_10S', ['ART'], ['WORKSHOP'])];
  const modes = [
    buildInput({ candidates: sameLists(candidates), signals, areas: [SAVED_AREA], discoveredIds: candidates.slice(0, 60).map((c) => c.id) }),
    buildInput({ candidates: sameLists(candidates), areas: [SAVED_AREA] }),
    buildInput({ candidates: sameLists(candidates), mode: 'ANONYMOUS', userSeed: 'anonymous' }),
  ];
  for (const input of modes) {
    const ids = anytime(input);
    ids.forEach((_, i) => {
      const window = ids.slice(Math.max(0, i - 9), i + 1).map((id) => byId.get(id) as DiscoveryCandidate);
      const perAccount = new Map<string, number>();
      for (const c of window) if (c.accountId !== null) perAccount.set(c.accountId, (perAccount.get(c.accountId) ?? 0) + 1);
      assert.ok([...perAccount.values()].every((n) => n <= 2), `account cap broken at card ${i} (${input.mode})`);
      const neutral = window.filter((c) => c.categories.some((k) => k === 'HOLIDAY' || k === 'RELIGION_AND_SPIRITUALITY'));
      assert.ok(neutral.length <= 2, `religion/holiday cap broken at card ${i} (${input.mode})`);
    });
    const perAccount = new Map<string, number>();
    for (const id of ids) {
      const accountId = (byId.get(id) as DiscoveryCandidate).accountId;
      if (accountId !== null) perAccount.set(accountId, (perAccount.get(accountId) ?? 0) + 1);
    }
    assert.ok([...perAccount.values()].every((n) => n <= 20));
  }
});

test('a build with no signal, no area and no discovered ids is exactly date order for the example candidates', () => {
  const ids = anytime(buildInput({ candidates: sameLists(example1Candidates()) }));
  assert.deepEqual(ids, ['F', 'E', 'G', 'D', 'C', 'A', 'B']);
});

test('exploration: two events with the same seeded hash are ordered by id', () => {
  // found by brute force: the 32-bit hash of these two ids is equal for user-1 on 2026-12-24
  assert.equal(seededHash('user-1', TODAY, 'c611589'), seededHash('user-1', TODAY, 'c1080306'));
  const pair = [candidate('c611589', { categories: ['FOOD'] }), candidate('c1080306', { categories: ['FOOD'] })];
  const signals = [signal('fav', 'FAVORITE', ['MUSIC'])];
  const input = buildInput({ candidates: sameLists(pair), signals, config: withSlots(['X']) });
  assert.deepEqual(anytime(input), ['c1080306', 'c611589']);
  assert.deepEqual(anytime({ ...input, candidates: sameLists([...pair].reverse()) }), ['c1080306', 'c611589']);
});
