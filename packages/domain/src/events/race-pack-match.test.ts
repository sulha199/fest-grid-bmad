import { test } from 'node:test';
import assert from 'node:assert';
import {
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_NONE,
  DATE_WINDOW_DAYS,
  RACE_PACK_ACTIVITY_TYPE,
  RACE_PACK_DATE_WINDOW_DAYS,
  RACE_PACK_NEVER_WRITTEN_FIELDS,
  decideMatchTier,
  isRacePackEvent,
  isRacePackMainCandidate,
  selectRacePackNameInput,
} from './index.js';
import { readFileSync } from 'node:fs';

test('isRacePackEvent is true only for the exact pickup value', () => {
  assert.strictEqual(isRacePackEvent('RACE_PACK_COLLECTION'), true);
  assert.strictEqual(isRacePackEvent('NONE'), false);
  assert.strictEqual(isRacePackEvent('race_pack_collection'), false);
  assert.strictEqual(isRacePackEvent(null), false);
  assert.strictEqual(isRacePackEvent(undefined), false);
});

test('isRacePackMainCandidate accepts null and NONE only', () => {
  assert.strictEqual(isRacePackMainCandidate(null), true);
  assert.strictEqual(isRacePackMainCandidate(undefined), true);
  assert.strictEqual(isRacePackMainCandidate('NONE'), true);
  for (const type of ACTIVITY_TYPES.filter((t) => t !== 'NONE')) {
    assert.strictEqual(isRacePackMainCandidate(type), false, type);
  }
  assert.strictEqual(isRacePackMainCandidate('SOMETHING_ELSE'), false);
});

test('selectRacePackNameInput prefers the trimmed core name, else the raw name', () => {
  assert.strictEqual(selectRacePackNameInput({ coreEventName: '  Alpha Run ', eventName: 'Alpha Run Pickup' }), 'Alpha Run');
  assert.strictEqual(selectRacePackNameInput({ coreEventName: '   ', eventName: ' Alpha Run Pickup ' }), 'Alpha Run Pickup');
  assert.strictEqual(selectRacePackNameInput({ coreEventName: null, eventName: 'Alpha Run Pickup' }), 'Alpha Run Pickup');
  assert.strictEqual(selectRacePackNameInput({ eventName: 'Alpha Run Pickup' }), 'Alpha Run Pickup');
  assert.strictEqual(selectRacePackNameInput({ coreEventName: '', eventName: '' }), '');
  assert.strictEqual(selectRacePackNameInput({ coreEventName: null, eventName: null }), '');
});

test('the window is the approved 7 days and the shared window is still 2', () => {
  assert.strictEqual(RACE_PACK_DATE_WINDOW_DAYS, 7);
  assert.strictEqual(DATE_WINDOW_DAYS, 2);
});

test('the never-written list is exactly the approved fields', () => {
  assert.deepStrictEqual([...RACE_PACK_NEVER_WRITTEN_FIELDS].sort(), ['activityType', 'coreEventName', 'location']);
});

test('the pickup and NONE literals have one source, looked up by member name', () => {
  assert.strictEqual(RACE_PACK_ACTIVITY_TYPE, 'RACE_PACK_COLLECTION');
  assert.strictEqual(ACTIVITY_TYPE_NONE, 'NONE');
  assert.ok(ACTIVITY_TYPES.includes(RACE_PACK_ACTIVITY_TYPE), 'the pickup is a member of the closed list');
  assert.ok(ACTIVITY_TYPES.includes(ACTIVITY_TYPE_NONE), 'NONE is a member of the closed list');
  // compute-display-flags must import the constant, not keep a copy of the literal.
  const source = readFileSync(new URL('./compute-display-flags.ts', import.meta.url), 'utf8');
  assert.match(source, /ACTIVITY_TYPE_RACE_PACK_COLLECTION/);
  assert.ok(!source.includes("'RACE_PACK_COLLECTION'"), 'no private copy of the pickup literal');
  const matchSource = readFileSync(new URL('./race-pack-match.ts', import.meta.url), 'utf8');
  assert.ok(!matchSource.includes("'NONE'"), 'race-pack-match.ts names NONE through the constant');
});

// Measured scoring (story AC 5, table of Dev Notes "Measured scoring"). Name similarity 1.0.
type Row = { label: string; organizer: boolean; link: boolean; venue: boolean; tiers: [string, string, string] };
const ROWS: Row[] = [
  { label: 'organizer only', organizer: true, link: false, venue: false, tiers: ['mid', 'mid', 'mid'] },
  { label: 'organizer + link', organizer: true, link: true, venue: false, tiers: ['high', 'high', 'mid'] },
  { label: 'organizer + venue', organizer: true, link: false, venue: true, tiers: ['high', 'mid', 'mid'] },
  { label: 'organizer + link + venue', organizer: true, link: true, venue: true, tiers: ['high', 'high', 'high'] },
  { label: 'link + venue', organizer: false, link: true, venue: true, tiers: ['mid', 'mid', 'mid'] },
  { label: 'link only', organizer: false, link: true, venue: false, tiers: ['mid', 'low', 'low'] },
  { label: 'venue only', organizer: false, link: false, venue: true, tiers: ['low', 'low', 'low'] },
  { label: 'nothing', organizer: false, link: false, venue: false, tiers: ['low', 'low', 'low'] },
];
const venueA = [{ location: 'Alpha Park', latitude: null, longitude: null }];
const venueB = [{ location: 'Beta Hall', latitude: null, longitude: null }];

function decisionFor(row: Row, gap: number, windowDays: number) {
  return decideMatchTier({
    organizerMatch: row.organizer,
    sharedLink: row.link,
    nameSimilarity: 1,
    minDayDiff: gap,
    newEventName: 'Alpha Run',
    candidateEventName: 'Alpha Run',
    newVenues: venueA as never,
    candidateVenues: (row.venue ? venueA : venueB) as never,
    windowDays,
  });
}
const tierFor = (row: Row, gap: number, windowDays: number) => decisionFor(row, gap, windowDays).tier;

test('measured scoring table: tier by signal combination and day gap (race window)', () => {
  for (const row of ROWS) {
    [0, 1, 2, 5, 7].forEach((gap, index) => {
      const expected = row.tiers[Math.min(index, 2)];
      // The table lists the scored tier: the same-day mid-to-high promotion (gap 0) is the existing rule and has its own test below.
      assert.strictEqual(decisionFor(row, gap, RACE_PACK_DATE_WINDOW_DAYS).scoredTier, expected, `${row.label} gap ${gap}`);
    });
  }
});

test('a high at 5 days stays high with the race window and is capped to mid with 2', () => {
  const row = ROWS[3];
  assert.strictEqual(tierFor(row, 5, RACE_PACK_DATE_WINDOW_DAYS), 'high');
  assert.strictEqual(tierFor(row, 5, DATE_WINDOW_DAYS), 'mid');
});

test('the mid-to-high promotion applies to a pickup only on the same day, and only to an auto-linkable pair', () => {
  for (const row of ROWS) {
    for (const gap of [1, 2, 5, 7]) {
      assert.notStrictEqual(decisionFor(row, gap, RACE_PACK_DATE_WINDOW_DAYS).promotionRule, 'mid-to-high', `${row.label} gap ${gap}`);
    }
    // Same day (gap 0): names are identical (auto-linkable), no venue conflict unless the venues differ; organizer or link needed.
    const decision = decisionFor(row, 0, RACE_PACK_DATE_WINDOW_DAYS);
    const lifted = decision.scoredTier === 'mid' && (row.organizer || row.link) && !decision.venueConflict;
    assert.strictEqual(decision.promotionRule, lifted ? 'mid-to-high' : null, `${row.label} gap 0`);
    assert.strictEqual(decision.tier, lifted ? 'high' : decision.scoredTier, `${row.label} gap 0 tier`);
  }
  // A concrete case: a same-day pickup of the organizer's account, same name, no link, a main event with no stored venue: lifted to high.
  const same = decideMatchTier({
    organizerMatch: true,
    sharedLink: false,
    nameSimilarity: 1,
    minDayDiff: 0,
    newEventName: 'Alpha Run',
    candidateEventName: 'Alpha Run',
    newVenues: venueA as never,
    candidateVenues: [],
    windowDays: RACE_PACK_DATE_WINDOW_DAYS,
  });
  assert.strictEqual(same.scoredTier, 'mid');
  assert.strictEqual(same.venueConflict, false);
  assert.strictEqual(same.promotionRule, 'mid-to-high');
  assert.strictEqual(same.tier, 'high');
});

test('false-candidate cost of widening: neighbours of a weekly series admitted per window', () => {
  // A fictional weekly series, one event every 7 days; the pickup sits 1 day before event 5 of 9.
  const series = Array.from({ length: 9 }, (_, i) => i * 7);
  const pickup = series[4] - 1;
  const admitted = (windowDays: number) => series.filter((d) => Math.abs(d - pickup) <= windowDays).length;
  assert.deepStrictEqual([2, 3, 5, 7, 10, 14].map(admitted), [1, 1, 1, 2, 3, 4]);
});
