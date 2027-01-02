import test from 'node:test';
import assert from 'node:assert/strict';
import { decideMatchTier, evaluateStubRepeat } from './match-scoring.js';
import { minScheduleDayDifference } from './match-signals.js';
import type { MatchDecisionInput, MatchScheduleLike, StubRepeatInput } from './match-types.js';
import {
  decideMatchTier as referenceDecideMatchTier,
  evaluateStubRepeat as referenceEvaluateStubRepeat,
  minScheduleDayDifference as referenceMinScheduleDayDifference,
} from './__tests__/match-scoring.pre-11-33.reference.js';

/**
 * Story 11.33 (AC 8), the identity ratchet: "dedup decisions are identical with every row `day`". The current `minScheduleDayDifference`,
 * `decideMatchTier` and `evaluateStubRepeat` are run on a grid of day-row fixtures, once with `datePrecision` absent and once with it
 * explicitly `day`, and compared with the REFERENCE: the whole of `match-scoring.ts` as it was before Story 11.33, frozen in
 * `__tests__/match-scoring.pre-11-33.reference.ts` (the three reference functions and every helper they call). A tier, a score, a signal,
 * a promotion rule, a stub-repeat reason or a distance that moves for an all-`day` input fails this test on this fixed grid, wherever in the
 * functions of `match-scoring.ts` the change sits. The venue helper `../venue-text-match.js` is imported LIVE by the frozen copy, so it is NOT
 * frozen. The grid is new (rule-0-style cases of this story), not the existing fixtures. Fictional dates only (May 2093).
 */
const DATES = ['2093-05-01', '2093-05-02', '2093-05-03', '2093-05-10', '2093-06-01', null, 'not-a-date'] as const;
/** Same place, no venue text, and two different places (the venue-conflict branch reads the date distance of each schedule pair). */
const VENUE_PAIRS: Array<[string | null, string | null]> = [[null, null], ['Hall A', 'Hall A'], ['Hall A', 'Hall B']];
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

test('decideMatchTier: the tier, the score, the signals and the promotion are identical with every row day (against the frozen pre-11.33 decideMatchTier)', () => {
  const bases: Array<Omit<MatchDecisionInput, 'minDayDiff' | 'newVenues' | 'candidateVenues'>> = [
    { organizerMatch: true, sharedLink: false, nameSimilarity: 0.9, newEventName: 'Spring Night Market', candidateEventName: 'Spring Night Market', windowDays: 2, newIsStub: true, candidateIsStub: true },
    { organizerMatch: true, sharedLink: false, nameSimilarity: 0.9, newEventName: 'Spring Night Market', candidateEventName: 'Spring Night Market', windowDays: 2 },
    { organizerMatch: false, sharedLink: true, nameSimilarity: 0.3, newEventName: 'Spring Night Market', candidateEventName: 'Autumn Book Fair', windowDays: 90 },
    { organizerMatch: false, sharedLink: false, nameSimilarity: 0.95, newEventName: 'Spring Night Market 2', candidateEventName: 'Spring Night Market 3', windowDays: 2, newIsStub: true },
  ];
  const tiers = new Set<string>();
  const rules = new Set<string | null>();
  for (const base of bases) {
    for (const [a, b] of GRID) {
      for (const [newVenue, candidateVenue] of VENUE_PAIRS) {
        const newVenues = a.map((s) => ({ ...s, location: newVenue }));
        const candidateVenues = b.map((s) => ({ ...s, location: candidateVenue }));
        const reference = referenceDecideMatchTier({ ...base, minDayDiff: referenceMinScheduleDayDifference(a, b), newVenues, candidateVenues });
        const plain = decideMatchTier({ ...base, minDayDiff: minScheduleDayDifference(newVenues, candidateVenues), newVenues, candidateVenues });
        const explicit = decideMatchTier({
          ...base,
          minDayDiff: minScheduleDayDifference(withDay(newVenues), withDay(candidateVenues)),
          newVenues: withDay(newVenues) as typeof newVenues,
          candidateVenues: withDay(candidateVenues) as typeof candidateVenues,
        });
        assert.deepEqual(plain, reference);
        assert.deepEqual(explicit, reference);
        tiers.add(reference.tier);
        rules.add(reference.promotionRule);
      }
    }
  }
  // A tour: several dates with one venue each. The venue-conflict branch compares only the pairs inside the date window, so the distance of
  // EACH schedule pair (`pairDayDifference`) decides here, not only the minimum.
  const tours: Array<[Array<MatchScheduleLike & { location: string }>, Array<MatchScheduleLike & { location: string }>]> = [
    [[{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-10', location: 'Hall B' }], [{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-10', location: 'Hall C' }]],
    [[{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-10', location: 'Hall B' }], [{ eventStartDate: '2093-05-02', location: 'Hall C' }, { eventStartDate: '2093-05-20', location: 'Hall B' }]],
    [[{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-03', location: 'Hall B' }], [{ eventStartDate: '2093-05-03', location: 'Hall C' }, { eventStartDate: '2093-05-30', location: 'Hall A' }]],
    [[{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-04', location: 'Hall B' }], [{ eventStartDate: '2093-05-03', location: 'Hall C' }, { eventStartDate: '2093-05-30', location: 'Hall A' }]],
    // The one pair inside the window (exactly `windowDays` apart) conflicts; a pair outside it is compatible: a distance off by one day flips the answer.
    [[{ eventStartDate: '2093-05-01', location: 'Hall A' }, { eventStartDate: '2093-05-20', location: 'Hall B' }], [{ eventStartDate: '2093-05-03', location: 'Hall C' }, { eventStartDate: '2093-05-30', location: 'Hall A' }]],
  ];
  const conflicts = new Set<boolean>();
  for (const base of bases) {
    for (const [newVenues, candidateVenues] of tours) {
      const reference = referenceDecideMatchTier({ ...base, minDayDiff: referenceMinScheduleDayDifference(newVenues, candidateVenues), newVenues, candidateVenues });
      const plain = decideMatchTier({ ...base, minDayDiff: minScheduleDayDifference(newVenues, candidateVenues), newVenues, candidateVenues });
      const explicit = decideMatchTier({
        ...base,
        minDayDiff: minScheduleDayDifference(withDay(newVenues), withDay(candidateVenues)),
        newVenues: withDay(newVenues) as typeof newVenues,
        candidateVenues: withDay(candidateVenues) as typeof candidateVenues,
      });
      assert.deepEqual(plain, reference);
      assert.deepEqual(explicit, reference);
      conflicts.add(reference.venueConflict);
    }
  }
  assert.ok(conflicts.has(true) && conflicts.has(false), 'the tours reach a venue conflict and a no-conflict answer');
  // Not vacuous: the grid reaches more than one tier and a promotion rule, so a frozen answer that never varies cannot pass.
  assert.ok(tiers.size >= 2, `the grid reaches several tiers (got ${[...tiers].join(',')})`);
  assert.ok(rules.has('stub-repeat') || rules.has('mid-to-high'), 'the grid reaches a promotion rule');
});

test('evaluateStubRepeat is identical with every row day (against the frozen pre-11.33 evaluateStubRepeat)', () => {
  const reasons = new Set<string>();
  const names: Array<[string, string]> = [['Spring Night Market', 'Spring Night Market'], ['Spring Night Market', 'Autumn Book Fair']];
  for (const [newName, candidateName] of names) {
    for (const [a, b] of GRID) {
      for (const [newVenue, candidateVenue] of VENUE_PAIRS) {
        for (const times of [[null, null], ['18:00', '18:00'], ['18:00', '21:00']] as const) {
          const input = (x: MatchScheduleLike[], y: MatchScheduleLike[]): StubRepeatInput => ({
            newIsStub: true,
            candidateIsStub: true,
            newEventName: newName,
            candidateEventName: candidateName,
            newSchedules: x.map((s) => ({ ...s, location: newVenue, eventStartTime: times[0] })),
            candidateSchedules: y.map((s) => ({ ...s, location: candidateVenue, eventStartTime: times[1] })),
          });
          const reference = referenceEvaluateStubRepeat(input(a, b));
          assert.equal(evaluateStubRepeat(input(a, b)), reference);
          assert.equal(evaluateStubRepeat(input(withDay(a), withDay(b))), reference);
          reasons.add(reference);
        }
      }
    }
  }
  assert.ok(reasons.has('match') && reasons.size >= 3, `the grid reaches a match and several near-miss reasons (got ${[...reasons].join(',')})`);
});

test('negative control: the ratchet can fail (a month row moves the distance, the tier input and the stub repeat away from the reference)', () => {
  const month = [{ eventStartDate: '2093-05-01', datePrecision: 'month' as const }];
  const day = [{ eventStartDate: '2093-05-01' }];
  assert.notEqual(minScheduleDayDifference(month, day), referenceMinScheduleDayDifference(month, day));
  const stub = (x: MatchScheduleLike[], y: MatchScheduleLike[]): StubRepeatInput => ({
    newIsStub: true,
    candidateIsStub: true,
    newEventName: 'Spring Night Market',
    candidateEventName: 'Spring Night Market',
    newSchedules: x.map((s) => ({ ...s, location: 'Hall A' })),
    candidateSchedules: y.map((s) => ({ ...s, location: 'Hall A' })),
  });
  assert.equal(referenceEvaluateStubRepeat(stub(month, day)), 'match', 'the pre-11.33 function links a month stub with a day stub on the 1st');
  assert.notEqual(evaluateStubRepeat(stub(month, day)), 'match', 'the current one does not');
});
