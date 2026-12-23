import test from 'node:test';
import assert from 'node:assert/strict';
import { decideMatchTier, evaluateStubRepeat, minScheduleDayDifference, type MatchScheduleLike, type MatchDecisionInput } from './match-scoring.js';

/**
 * Story 11.33 (AC 8), the identity ratchet: "dedup decisions are identical with every row `day`". The precision-aware functions are run
 * on a grid of day-row fixtures twice, with `datePrecision` absent and with it explicitly `day`, and compared with the REFERENCE below:
 * the body of `minScheduleDayDifference` as it was before Story 11.33, frozen here. A tier, a score, a signal or a distance that moves
 * for an all-`day` input fails this test. Fictional dates only (May 2093).
 */
function referenceMinScheduleDayDifference(newSchedules: MatchScheduleLike[], candidateSchedules: MatchScheduleLike[]): number {
  let min = Infinity;
  for (const a of newSchedules) {
    if (!a.eventStartDate) continue;
    const aTime = Date.parse(`${a.eventStartDate}T00:00:00Z`);
    if (Number.isNaN(aTime)) continue;
    for (const b of candidateSchedules) {
      if (!b.eventStartDate) continue;
      const bTime = Date.parse(`${b.eventStartDate}T00:00:00Z`);
      if (Number.isNaN(bTime)) continue;
      const diffDays = Math.abs(aTime - bTime) / 86_400_000;
      if (diffDays < min) min = diffDays;
    }
  }
  return min;
}

const DATES = ['2093-05-01', '2093-05-02', '2093-05-03', '2093-05-10', '2093-06-01', null, 'not-a-date'] as const;
const withDay = (list: MatchScheduleLike[]): MatchScheduleLike[] => list.map((s) => ({ ...s, datePrecision: 'day' as const }));
const GRID: Array<[MatchScheduleLike[], MatchScheduleLike[]]> = [];
for (const a of DATES) for (const b of DATES) GRID.push([[{ eventStartDate: a }], [{ eventStartDate: b }]]);
GRID.push([[], [{ eventStartDate: '2093-05-01' }]], [[{ eventStartDate: '2093-05-01' }, { eventStartDate: '2093-05-10' }], [{ eventStartDate: '2093-05-03' }, { eventStartDate: '2093-05-11' }]]);

test('minScheduleDayDifference with every row day equals the pre-11.33 function, absent or explicit', () => {
  for (const [a, b] of GRID) {
    const expected = referenceMinScheduleDayDifference(a, b);
    assert.equal(minScheduleDayDifference(a, b), expected);
    assert.equal(minScheduleDayDifference(withDay(a), withDay(b)), expected);
  }
});

test('decideMatchTier: the tier, the score and the signals are identical with every row day', () => {
  const base: Omit<MatchDecisionInput, 'minDayDiff' | 'newVenues' | 'candidateVenues'> = {
    organizerMatch: true,
    sharedLink: false,
    nameSimilarity: 0.9,
    newEventName: 'Spring Night Market',
    candidateEventName: 'Spring Night Market',
    windowDays: 2,
    newIsStub: true,
    candidateIsStub: true,
  };
  for (const [a, b] of GRID) {
    for (const venue of [null, 'Hall A']) {
      const newVenues = a.map((s) => ({ ...s, location: venue }));
      const candidateVenues = b.map((s) => ({ ...s, location: venue }));
      const reference = decideMatchTier({ ...base, minDayDiff: referenceMinScheduleDayDifference(a, b), newVenues, candidateVenues });
      const plain = decideMatchTier({ ...base, minDayDiff: minScheduleDayDifference(newVenues, candidateVenues), newVenues, candidateVenues });
      const explicit = decideMatchTier({
        ...base,
        minDayDiff: minScheduleDayDifference(withDay(newVenues), withDay(candidateVenues)),
        newVenues: withDay(newVenues) as typeof newVenues,
        candidateVenues: withDay(candidateVenues) as typeof candidateVenues,
      });
      assert.deepEqual(plain, reference);
      assert.deepEqual(explicit, reference);
    }
  }
});

test('evaluateStubRepeat is identical with every row day', () => {
  for (const [a, b] of GRID) {
    for (const venue of [null, 'Hall A']) {
      const input = (x: MatchScheduleLike[], y: MatchScheduleLike[]) => ({
        newIsStub: true,
        candidateIsStub: true,
        newEventName: 'Spring Night Market',
        candidateEventName: 'Spring Night Market',
        newSchedules: x.map((s) => ({ ...s, location: venue })),
        candidateSchedules: y.map((s) => ({ ...s, location: venue })),
      });
      assert.equal(evaluateStubRepeat(input(withDay(a), withDay(b))), evaluateStubRepeat(input(a, b)));
    }
  }
});

test('negative control: the ratchet can fail (a month row moves the distance away from the reference)', () => {
  const month = [{ eventStartDate: '2093-05-01', datePrecision: 'month' as const }];
  const day = [{ eventStartDate: '2093-05-01' }];
  assert.notEqual(minScheduleDayDifference(month, day), referenceMinScheduleDayDifference(month, day));
});
