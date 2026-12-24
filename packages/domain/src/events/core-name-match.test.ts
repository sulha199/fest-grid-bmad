import test from 'node:test';
import * as assert from 'node:assert';
import {
  areActivityTypesCompatible,
  classifyMatchTier,
  computeMatchScore,
  decideMatchTier,
  decideMatchTierWithCoreName,
  type CoreNameMatchInput,
  type MatchTier,
} from './index.js';

const RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };
const PLACE = [{ eventStartDate: '2027-03-01' }];
const HALL = [{ location: 'Hall A', eventStartDate: '2027-03-01' }];

function base(overrides: Partial<CoreNameMatchInput> = {}): CoreNameMatchInput {
  return {
    organizerMatch: true,
    sharedLink: false,
    nameSimilarity: 0.2,
    minDayDiff: 2,
    newEventName: 'Sunrise Festival Opening Night',
    candidateEventName: 'Sunrise Festival Main Stage',
    newVenues: PLACE,
    candidateVenues: PLACE,
    windowDays: 2,
    newCoreName: 'Sunrise Festival',
    candidateCoreName: 'Sunrise Festival',
    newActivityType: null,
    candidateActivityType: 'NONE',
    coreNameSimilarity: 1,
    ...overrides,
  };
}

test('areActivityTypesCompatible', async (t) => {
  await t.test('null, undefined, blank and NONE are one class', () => {
    for (const a of [null, undefined, '', '  ', 'NONE', ' none ']) {
      for (const b of [null, undefined, '', 'NONE']) assert.strictEqual(areActivityTypesCompatible(a, b), true);
    }
  });
  await t.test('equal after trim and upper case', () => {
    assert.strictEqual(areActivityTypesCompatible('registration', ' REGISTRATION '), true);
  });
  await t.test('a non-NONE type against a main event or another type fails', () => {
    assert.strictEqual(areActivityTypesCompatible('REGISTRATION', null), false);
    assert.strictEqual(areActivityTypesCompatible('NONE', 'ANNOUNCEMENT'), false);
    assert.strictEqual(areActivityTypesCompatible('REGISTRATION', 'ANNOUNCEMENT'), false);
  });
});

test('decideMatchTierWithCoreName', async (t) => {
  await t.test('programme siblings: the clue lifts low to mid, never high (D1)', () => {
    const input = base();
    const result = decideMatchTierWithCoreName(input);
    assert.deepStrictEqual(result.today, decideMatchTier(input));
    assert.strictEqual(result.today.tier, 'low');
    assert.strictEqual(result.coreGate, null);
    assert.strictEqual(result.withClue.tier, 'mid');
    assert.strictEqual(result.coreLift, true);
  });

  await t.test('indirect case: raw names pass areNamesAutoLinkable, still mid', () => {
    const input = base({ newEventName: 'Sunrise Festival', candidateEventName: 'Sunrise Festival', nameSimilarity: 0.1 });
    const result = decideMatchTierWithCoreName(input);
    assert.strictEqual(result.today.tier, 'low');
    assert.strictEqual(result.withClue.tier, 'mid');
    assert.strictEqual(result.coreLift, true);
  });

  await t.test('a clue score that reaches high is capped to mid', () => {
    const input = base({ sharedLink: true, nameSimilarity: 0, minDayDiff: 0 });
    const result = decideMatchTierWithCoreName(input);
    assert.strictEqual(result.today.tier, 'mid');
    assert.strictEqual(classifyMatchTier(computeMatchScore({ organizerMatch: true, sharedLink: true, nameSimilarity: 1, minDayDiff: 0, venueMatch: false }).score), 'high');
    assert.strictEqual(result.withClue.tier, 'mid');
    assert.strictEqual(result.coreLift, false);
  });

  await t.test('today mid or high is never lowered', () => {
    const high = decideMatchTierWithCoreName(base({ nameSimilarity: 1, minDayDiff: 0, newEventName: 'Sunrise Festival', candidateEventName: 'Sunrise Festival' }));
    assert.strictEqual(high.today.tier, 'high');
    assert.strictEqual(high.withClue.tier, 'high');
    assert.strictEqual(high.coreLift, false);
  });

  await t.test('coreNameSimilarity null: the clue is not evaluated', () => {
    const input = base({ coreNameSimilarity: null });
    const result = decideMatchTierWithCoreName(input);
    assert.deepStrictEqual(result.withClue, { tier: result.today.tier, score: result.today.score });
    assert.strictEqual(result.coreGate, null);
    assert.strictEqual(result.coreLift, false);
  });

  await t.test('gate short-core: a one-word core on either side', () => {
    assert.strictEqual(decideMatchTierWithCoreName(base({ newCoreName: 'Festival' })).coreGate, 'short-core');
    assert.strictEqual(decideMatchTierWithCoreName(base({ candidateCoreName: 'Festival' })).coreGate, 'short-core');
    assert.strictEqual(decideMatchTierWithCoreName(base({ newCoreName: 'Festival' })).withClue.tier, 'low');
  });

  await t.test('gate contradiction: daily series on the raw pair, bracket qualifiers on the core pair', () => {
    const day = decideMatchTierWithCoreName(base({ newEventName: 'Sunrise Festival Day 1', candidateEventName: 'Sunrise Festival Day 2' }));
    assert.strictEqual(day.coreGate, 'contradiction');
    assert.strictEqual(day.withClue.tier, day.today.tier);
    const sessions = decideMatchTierWithCoreName(base({ newCoreName: 'Sunrise Festival (Morning)', candidateCoreName: 'Sunrise Festival (Evening)' }));
    assert.strictEqual(sessions.coreGate, 'contradiction');
    assert.strictEqual(sessions.coreLift, false);
  });

  await t.test('gate activity-mismatch: REGISTRATION against NONE', () => {
    const result = decideMatchTierWithCoreName(base({ newActivityType: 'REGISTRATION', candidateActivityType: 'NONE' }));
    assert.strictEqual(result.coreGate, 'activity-mismatch');
    assert.strictEqual(result.coreLift, false);
  });

  await t.test('a case variant of the same activity type stays compatible', () => {
    const result = decideMatchTierWithCoreName(base({ newActivityType: 'registration', candidateActivityType: 'REGISTRATION' }));
    assert.strictEqual(result.coreGate, null);
  });

  await t.test('gate no-anchor: no organizer, link or venue', () => {
    const result = decideMatchTierWithCoreName(
      base({ organizerMatch: false })
    );
    assert.strictEqual(result.coreGate, 'no-anchor');
  });

  await t.test('a venue match alone is an anchor', () => {
    assert.strictEqual(decideMatchTierWithCoreName(base({ organizerMatch: false, newVenues: HALL, candidateVenues: HALL })).coreGate, null);
  });

  await t.test('gate outside-window: shared link 30 days away, and no date pair', () => {
    const far = decideMatchTierWithCoreName(base({ organizerMatch: false, sharedLink: true, minDayDiff: 30 }));
    assert.strictEqual(far.coreGate, 'outside-window');
    assert.strictEqual(far.coreLift, false);
    assert.strictEqual(decideMatchTierWithCoreName(base({ minDayDiff: Infinity })).coreGate, 'outside-window');
  });

  await t.test('gates are checked in order: the first failing one is returned', () => {
    const all = base({
      newCoreName: 'Festival',
      newEventName: 'Sunrise Festival Day 1',
      candidateEventName: 'Sunrise Festival Day 2',
      newActivityType: 'REGISTRATION',
      organizerMatch: false,
      minDayDiff: 30,
    });
    assert.strictEqual(decideMatchTierWithCoreName(all).coreGate, 'short-core');
    const noShort = { ...all, newCoreName: 'Sunrise Festival' };
    assert.strictEqual(decideMatchTierWithCoreName(noShort).coreGate, 'contradiction');
    const noContra = { ...noShort, newEventName: 'Sunrise Festival Opening', candidateEventName: 'Sunrise Festival Closing' };
    assert.strictEqual(decideMatchTierWithCoreName(noContra).coreGate, 'activity-mismatch');
    const noActivity = { ...noContra, newActivityType: null };
    assert.strictEqual(decideMatchTierWithCoreName(noActivity).coreGate, 'no-anchor');
    const noAnchorGate = { ...noActivity, organizerMatch: true };
    assert.strictEqual(decideMatchTierWithCoreName(noAnchorGate).coreGate, 'outside-window');
  });

  await t.test('null and empty cores fall back to the raw name', () => {
    const viaNull = decideMatchTierWithCoreName(base({ newCoreName: null, candidateCoreName: undefined }));
    const viaEmpty = decideMatchTierWithCoreName(base({ newCoreName: '  ', candidateCoreName: '' }));
    assert.deepStrictEqual(viaNull, viaEmpty);
    assert.strictEqual(viaNull.coreGate, null);
  });

  await t.test('core equal to raw on both sides with the raw similarity: identical to today', () => {
    const input = base({ newCoreName: 'Sunrise Festival Opening Night', candidateCoreName: 'Sunrise Festival Main Stage', coreNameSimilarity: 0.2 });
    const result = decideMatchTierWithCoreName(input);
    assert.strictEqual(result.withClue.tier, result.today.tier);
    assert.strictEqual(result.withClue.score, result.today.score);
    assert.strictEqual(result.coreLift, false);
  });
});

// A seeded generator (no new dependency) for the property test.
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('property: the clue never produces high and never lowers a tier', () => {
  const rand = mulberry32(11300);
  const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)]!;
  const names = ['Sunrise Festival', 'Sunrise Festival Day 1', 'Sunrise Festival Day 2', 'Sunrise Run (Morning)', 'Sunrise Run (Evening)', 'Festival', 'Harbour Jazz Night', 'Harbour Jazz Night 2027'];
  const cores = [null, '', 'Sunrise Festival', 'Harbour Jazz', 'Jazz', 'Sunrise Run'];
  const activities = [null, '', 'NONE', 'none', 'REGISTRATION', 'registration', 'ANNOUNCEMENT'];
  const places = ['Hall A', 'Plaza Z', null];
  let lifted = 0;
  for (let i = 0; i < 4000; i++) {
    const newVenue = [{ location: pick(places), eventStartDate: '2027-03-01' }];
    const candidateVenue = [{ location: pick(places), eventStartDate: '2027-03-01' }];
    const input: CoreNameMatchInput = {
      organizerMatch: rand() < 0.5,
      sharedLink: rand() < 0.3,
      nameSimilarity: rand(),
      minDayDiff: pick([0, 1, 2, 3, 30, Infinity]),
      newEventName: pick(names),
      candidateEventName: pick(names),
      newVenues: newVenue,
      candidateVenues: candidateVenue,
      windowDays: 2,
      newIsStub: rand() < 0.2,
      candidateIsStub: rand() < 0.2,
      newCoreName: pick(cores),
      candidateCoreName: pick(cores),
      newActivityType: pick(activities),
      candidateActivityType: pick(activities),
      coreNameSimilarity: rand() < 0.1 ? null : rand(),
    };
    const result = decideMatchTierWithCoreName(input);
    const today = result.today.tier;
    assert.deepStrictEqual(result.today, decideMatchTier(input));
    assert.ok(RANK[result.withClue.tier] <= Math.max(RANK[today], RANK.mid));
    assert.ok(RANK[result.withClue.tier] >= RANK[today]);
    if (input.coreNameSimilarity === null || result.coreGate !== null) assert.strictEqual(result.withClue.tier, today);

    // The literal formula of the story: final = max(today, min(withClueTier, mid)).
    let literal: MatchTier = today;
    if (input.coreNameSimilarity !== null && result.coreGate === null) {
      const { tier } = computeMatchScore({
        organizerMatch: input.organizerMatch,
        sharedLink: input.sharedLink,
        nameSimilarity: Math.max(input.nameSimilarity, input.coreNameSimilarity),
        minDayDiff: input.minDayDiff,
        venueMatch: result.today.venueMatch,
      });
      const capped: MatchTier = RANK[tier] > RANK.mid ? 'mid' : tier;
      literal = RANK[capped] > RANK[today] ? capped : today;
    }
    assert.strictEqual(result.withClue.tier, literal);
    assert.strictEqual(result.coreLift, RANK[result.withClue.tier] > RANK[today]);
    if (result.coreLift) lifted++;
  }
  assert.ok(lifted > 0, 'the generator must reach the lifting branch');
});
