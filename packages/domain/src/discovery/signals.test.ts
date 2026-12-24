import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInterestModel, isInArea, loweredCategories, selectDemotedIds } from './signals.js';
import { DEFAULT_DISCOVERY_CONFIG as config } from './config.js';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import {
  CENTRE,
  EXAMPLE_SIGNALS,
  NOW,
  TODAY,
  candidate,
  example1Candidates,
  inDays,
  notInterested,
  signal,
  venueAt,
} from './__tests__/fixtures.js';

const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const musicMarks = (...daysAgo: number[]) => daysAgo.map((d, i) => notInterested(`m${i}`, ['MUSIC'], ago(d)));

const fav = (id: string, categories: string[], types: string[] = [], at = ago(30)) =>
  signal(id, 'FAVORITE', categories, types, at);

test('example 1: interest of every candidate, a signal event counted once per candidate', () => {
  const model = buildInterestModel(EXAMPLE_SIGNALS, [], NOW, config);
  const interest = Object.fromEntries(example1Candidates().map((c) => [c.id, model.interestOf(c)]));
  assert.deepEqual(interest, { A: 7, B: 2, C: 7, D: 1, E: 0, F: 0, G: 0 });
  assert.equal(model.countingEvents, 3, 'the religion-only calendar entry does not count');
});

test('a signal event counts once at its highest points, whatever the signals it has', () => {
  const signals = [
    signal('e1', 'READ_5S', ['MUSIC'], ['CONCERT']),
    signal('e1', 'FAVORITE', ['MUSIC'], ['CONCERT']),
    signal('e1', 'READ_10S', ['MUSIC'], ['CONCERT']),
  ];
  const model = buildInterestModel(signals, [], NOW, config);
  assert.equal(model.interestOf(candidate('c', { categories: ['MUSIC'], types: ['CONCERT'] })), 5);
  assert.equal(model.countingEvents, 1);
});

test('a read does not count once the event is Not interested; a favorite still does', () => {
  const marks = [notInterested('e1', ['MUSIC'], ago(60)), notInterested('e2', ['MUSIC'], ago(60))];
  const signals = [signal('e1', 'READ_10S', ['MUSIC']), signal('e2', 'FAVORITE', ['MUSIC'])];
  const model = buildInterestModel(signals, marks, NOW, config);
  assert.equal(model.interestOf(candidate('c', { categories: ['MUSIC'] })), 5);
  assert.equal(model.countingEvents, 1);
});

test('religion-only and holiday-only signal events add no interest, their types included', () => {
  const signals = [
    signal('r', 'FAVORITE', ['RELIGION_AND_SPIRITUALITY'], ['TALK']),
    signal('h', 'CALENDAR', ['HOLIDAY'], ['PARADE']),
    signal('none', 'FAVORITE', [], ['TALK']),
  ];
  const model = buildInterestModel(signals, [], NOW, config);
  assert.equal(model.countingEvents, 0);
  assert.equal(model.interestOf(candidate('c', { categories: ['MUSIC'], types: ['TALK', 'PARADE'] })), 0);
});

test('a neutral category of the candidate never matches, its types still do', () => {
  const model = buildInterestModel([fav('e1', ['RELIGION_AND_SPIRITUALITY', 'MUSIC'], ['TALK'])], [], NOW, config);
  assert.equal(model.interestOf(candidate('c', { categories: ['RELIGION_AND_SPIRITUALITY'] })), 0);
  assert.equal(model.interestOf(candidate('c', { categories: ['RELIGION_AND_SPIRITUALITY'], types: ['TALK'] })), 5);
  assert.equal(model.interestOf(candidate('c', { categories: ['HOLIDAY', 'MUSIC'] })), 5);
});

test('several signal events sharing only a type, and none sharing anything', () => {
  const model = buildInterestModel(
    [fav('e1', ['MUSIC'], ['WORKSHOP']), signal('e2', 'READ_5S', ['ART'], ['WORKSHOP'])],
    [],
    NOW,
    config,
  );
  assert.equal(model.interestOf(candidate('c', { categories: ['FOOD'], types: ['WORKSHOP'] })), 6);
  assert.equal(model.interestOf(candidate('c', { categories: ['FOOD'], types: ['BAZAAR'] })), 0);
});

test('example 5: three Music marks in 7 days halve the points of every signal event sharing Music', () => {
  const marks = musicMarks(1, 2, 3);
  const model = buildInterestModel(EXAMPLE_SIGNALS, marks, NOW, config);
  const interest = Object.fromEntries(example1Candidates().map((c) => [c.id, model.interestOf(c)]));
  assert.equal(interest.A, 3.5, '5 / 2 + 2 / 2');
  assert.equal(interest.C, 3.5);
  assert.equal(interest.B, 2, 'B shares only the Workshop type');
  assert.equal(interest.D, 1);
});

test('lowered category: exactly 7 days between the first and the third mark counts, a little more does not', () => {
  const exactlySeven = musicMarks(8, 5, 1); // marks at -8, -5, -1 days: spread 7 days
  const justOver = [...musicMarks(8, 5), notInterested('m9', ['MUSIC'], new Date(NOW.getTime() - 0.99 * DAY + 1).toISOString())];
  assert.deepEqual([...loweredCategories([], exactlySeven, NOW, config)], ['MUSIC']);
  // the third mark at -0.99 days + 1 ms is 7 days and 1 ms after the first: not within 7 days
  assert.deepEqual([...loweredCategories([], justOver, NOW, config)], []);
});

test('lowered category: the group is lowered for 14 days, exactly 14 days old is over', () => {
  const lastMarkAt = (daysOld: number) => musicMarks(daysOld + 2, daysOld + 1, daysOld);
  assert.equal(loweredCategories([], lastMarkAt(13.99), NOW, config).has('MUSIC'), true);
  assert.equal(loweredCategories([], lastMarkAt(14), NOW, config).has('MUSIC'), false);
  assert.equal(loweredCategories([], lastMarkAt(30), NOW, config).has('MUSIC'), false);
});

test('lowered category: two marks are not enough, nor are three spread over more than 7 days', () => {
  assert.equal(loweredCategories([], musicMarks(1, 2), NOW, config).size, 0);
  assert.equal(loweredCategories([], musicMarks(1, 5, 9), NOW, config).size, 0);
  assert.equal(loweredCategories([], [], NOW, config).size, 0);
});

test('lowered category: the latest group counts, an older group in the window is looked at when the latest is spread', () => {
  // marks at -12, -11, -10 days (a group) and -1 day (alone): the latest group completes at -10 days: lowered.
  assert.equal(loweredCategories([], musicMarks(12, 11, 10, 1), NOW, config).has('MUSIC'), true);
  // the same group, but now 15 days later: 14 days passed since the group completed.
  assert.equal(loweredCategories([], musicMarks(27, 26, 25, 1), NOW, config).has('MUSIC'), false);
});

test('a favorite or a calendar addition restores the category at once and resets the count', () => {
  const marks = musicMarks(3, 2, 1);
  assert.equal(loweredCategories([fav('x', ['MUSIC'], [], ago(0.5))], marks, NOW, config).has('MUSIC'), false);
  assert.equal(
    loweredCategories([signal('x', 'CALENDAR', ['MUSIC'], [], ago(0.5))], marks, NOW, config).has('MUSIC'),
    false,
  );
  // an addition between the marks leaves 2 marks after it
  assert.equal(loweredCategories([fav('x', ['MUSIC'], [], ago(2.5))], marks, NOW, config).has('MUSIC'), false);
  // three marks after the addition lower it again
  const more = [...marks, ...musicMarks(0.5).map((m) => ({ ...m, eventId: 'later' }))];
  assert.equal(loweredCategories([fav('x', ['MUSIC'], [], ago(3.5))], more, NOW, config).has('MUSIC'), true);
});

test('restoring signals: the latest one counts, older ones, other categories and reads do not restore', () => {
  const marks = musicMarks(3, 2, 1);
  const olderFirst = [fav('a', ['MUSIC'], [], ago(10)), fav('b', ['MUSIC'], [], ago(20))];
  assert.equal(loweredCategories(olderFirst, marks, NOW, config).has('MUSIC'), true, 'both are before the marks');
  assert.equal(loweredCategories([fav('a', ['ART'], [], ago(0.5))], marks, NOW, config).has('MUSIC'), true);
  assert.equal(loweredCategories([signal('a', 'READ_10S', ['MUSIC'], [], ago(0.5))], marks, NOW, config).has('MUSIC'), true);
});

test('an event with two categories counts as a mark for both; neutral categories are never lowered', () => {
  const marks = [1, 2, 3].map((d, i) => notInterested(`m${i}`, ['MUSIC', 'ART', 'HOLIDAY'], ago(d)));
  assert.deepEqual([...loweredCategories([], marks, NOW, config)].sort(), ['ART', 'MUSIC']);
});

test('a lowered category weakens only the signal events that share it with the candidate', () => {
  const model = buildInterestModel(
    [fav('music', ['MUSIC'], ['CONCERT']), fav('sports', ['SPORTS'], ['RACE'])],
    musicMarks(1, 2, 3),
    NOW,
    config,
  );
  assert.equal(model.interestOf(candidate('c', { categories: ['MUSIC', 'SPORTS'] })), 2.5 + 5);
  assert.equal(model.interestOf(candidate('c', { categories: ['SPORTS'], types: ['CONCERT'] })), 5 + 5, 'shares only the type');
});

test('isInArea: a saved radius, the 30 km browser location, any venue, no venue', () => {
  const area = { ...CENTRE, radiusKm: 10 };
  const venueCandidate = (...km: number[]) => candidate('c', { venues: km.map(venueAt) });
  assert.equal(isInArea(venueCandidate(9.9), [area], null, config), true);
  assert.equal(isInArea(venueCandidate(10.5), [area], null, config), false);
  assert.equal(isInArea(venueCandidate(80, 3), [area], undefined, config), true);
  assert.equal(isInArea(venueCandidate(), [area], CENTRE, config), false);
  assert.equal(isInArea(venueCandidate(25), [], CENTRE, config), true);
  assert.equal(isInArea(venueCandidate(31), [], CENTRE, config), false);
  assert.equal(isInArea(venueCandidate(25), [], null, config), false);
  assert.equal(isInArea(venueCandidate(25), [{ ...CENTRE, radiusKm: 1 }], CENTRE, config), true);
});

test('isInArea: a venue at exactly the radius or the near distance is in (<= is inclusive)', () => {
  const edge = venueAt(7);
  const exact = computeDistanceKm(edge, CENTRE);
  const edgeCandidate = candidate('c', { venues: [edge] });
  assert.equal(isInArea(edgeCandidate, [{ ...CENTRE, radiusKm: exact }], null, config), true);
  assert.equal(isInArea(edgeCandidate, [], CENTRE, { ...config, areaNearKm: exact }), true);
});

test('loweredCategories skips marks and additions with an unparseable time', () => {
  const marks = [
    ...musicMarks(1, 2, 3),
    notInterested('bad', ['MUSIC'], 'not-a-date'),
  ];
  assert.deepEqual([...loweredCategories([], marks, NOW, config)], ['MUSIC']);
  const badFav = [fav('x', ['MUSIC'], [], 'not-a-date')];
  assert.deepEqual([...loweredCategories(badFav, musicMarks(1, 2, 3), NOW, config)], ['MUSIC']);
});

test('selectDemotedIds: discovered ids minus starts within 3 days (day precision) and signal events', () => {
  const candidates = [
    candidate('far', { startDate: inDays(12) }),
    candidate('soon', { startDate: inDays(3) }),
    candidate('four', { startDate: inDays(4) }),
    candidate('month', { startDate: inDays(1), datePrecision: 'month' }),
    candidate('opened', { startDate: inDays(30) }),
    candidate('undated', { startDate: null }),
  ];
  const demoted = selectDemotedIds({
    discoveredIds: ['far', 'soon', 'four', 'month', 'opened', 'undated', 'gone', 'not-a-candidate'],
    candidates,
    signalEventIds: ['opened', 'gone'],
    today: TODAY,
    config,
  });
  assert.deepEqual([...demoted].sort(), ['far', 'four', 'month', 'not-a-candidate', 'undated']);
});
