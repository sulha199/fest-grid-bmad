import test from 'node:test';
import * as assert from 'node:assert';
import {
  areActivityTypesCompatible,
  areNamesAutoLinkable,
  classifyMatchTier,
  computeMatchScore,
  decideMatchTier,
  decideMatchTierWithCoreName,
  namesContradict,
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

  await t.test('indirect case (AC 5): the raw names pass areNamesAutoLinkable and the raw leg admits the pair, today is low, the clue gives mid, never high', () => {
    // Same account, two days apart (date proximity 0), raw similarity 0.35 (above the 0.3 floor): today scores 0.4 + 0.35 / 2 * 0.25 < 0.45.
    const input = base({
      newEventName: 'Sunrise Festival',
      candidateEventName: 'Sunrise Festival (Opening Weekend Special Programme)',
      nameSimilarity: 0.35,
      minDayDiff: 2,
    });
    assert.strictEqual(areNamesAutoLinkable(input.newEventName, input.candidateEventName, 0.9), true, 'the names normalise alike (bracket text only)');
    const result = decideMatchTierWithCoreName(input);
    assert.strictEqual(result.today.tier, 'low');
    assert.strictEqual(result.today.promotedByRule, false);
    assert.strictEqual(result.coreGate, null);
    assert.strictEqual(result.withClue.tier, 'mid');
    assert.strictEqual(result.coreLift, true);
    assert.ok(result.withClue.score > result.today.score, 'a lift carries the clue score');
  });

  await t.test('the clue only lifts: equal tier with a higher core similarity keeps today\'s score', () => {
    const input = base({ sharedLink: true, nameSimilarity: 0.2, minDayDiff: 2, coreNameSimilarity: 0.9 });
    const result = decideMatchTierWithCoreName(input);
    assert.strictEqual(result.today.tier, 'mid');
    assert.strictEqual(result.withClue.tier, 'mid');
    assert.strictEqual(result.coreLift, false);
    assert.strictEqual(result.withClue.score, result.today.score, 'no lift: today\'s score, not the recomputed clue score');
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

/** Hand-written from AC 1: weights 0.40 / 0.20 / 0.25 / 0.15, thresholds 0.75 / 0.45, date proximity 1 - days / 2. */
function referenceScore(i: CoreNameMatchInput, venueMatch: boolean, similarity: number): number {
  const proximity = Number.isFinite(i.minDayDiff) ? Math.min(1, Math.max(0, 1 - i.minDayDiff / 2)) : 0;
  return (i.organizerMatch ? 0.4 : 0) + (i.sharedLink ? 0.2 : 0) + ((similarity + proximity) / 2) * 0.25 + (venueMatch ? 0.15 : 0);
}

function referenceTokens(name: string): number {
  return name
    .toLowerCase()
    .replace(/[(\[][^)\]]*[)\]]/g, ' ')
    .replace(/\b(19|20)\d{2}\b/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((token) => token !== '').length;
}

function referenceDecision(i: CoreNameMatchInput, todayTier: MatchTier, venueMatch: boolean): { gate: string | null; tier: MatchTier } {
  if (i.coreNameSimilarity === null) return { gate: null, tier: todayTier };
  const core = (stored: string | null | undefined, raw: string) => (stored ?? '').trim() === '' ? raw : (stored as string);
  const newCore = core(i.newCoreName, i.newEventName);
  const candidateCore = core(i.candidateCoreName, i.candidateEventName);
  const activity = (type: string | null | undefined) => ((type ?? '').trim().toUpperCase() || 'NONE');
  let gate: string | null = null;
  if (referenceTokens(newCore) < 2 || referenceTokens(candidateCore) < 2) gate = 'short-core';
  else if (namesContradict(i.newEventName, i.candidateEventName) || namesContradict(newCore, candidateCore)) gate = 'contradiction';
  else if (activity(i.newActivityType) !== activity(i.candidateActivityType)) gate = 'activity-mismatch';
  else if (!i.organizerMatch && !i.sharedLink && !venueMatch) gate = 'no-anchor';
  else if (!(i.minDayDiff <= i.windowDays)) gate = 'outside-window';
  if (gate !== null) return { gate, tier: todayTier };
  const score = referenceScore(i, venueMatch, i.nameSimilarity > i.coreNameSimilarity ? i.nameSimilarity : i.coreNameSimilarity);
  const clue: MatchTier = score >= 0.45 ? 'mid' : 'low'; // 0.75 and above would be high, capped to mid (D1)
  return { gate: null, tier: RANK[clue] > RANK[todayTier] ? clue : todayTier };
}

test('table: hand-picked inputs, one expected tier per gate and per lift', () => {
  const cases: Array<[string, Partial<CoreNameMatchInput>, string | null, MatchTier]> = [
    ['all gates hold, organizer, same day', {}, null, 'mid'],
    ['one-word core', { newCoreName: 'Festival' }, 'short-core', 'low'],
    ['core of only a year and a bracket', { candidateCoreName: 'Festival 2027 (Main)' }, 'short-core', 'low'],
    ['numbered series', { newEventName: 'Sunrise Festival Day 1', candidateEventName: 'Sunrise Festival Day 2' }, 'contradiction', 'low'],
    ['activity types differ', { candidateActivityType: 'REGISTRATION' }, 'activity-mismatch', 'low'],
    ['no organizer, link or venue', { organizerMatch: false }, 'no-anchor', 'low'],
    ['anchor but three days apart', { minDayDiff: 3 }, 'outside-window', 'low'],
    ['organizer only at two days, clue similarity 1: 0.4 + 0.125 = 0.525', { minDayDiff: 2 }, null, 'mid'],
    ['venue only at two days: 0.15 + 0.125 = 0.275 stays low', { organizerMatch: false, newVenues: HALL, candidateVenues: HALL, minDayDiff: 2 }, null, 'low'],
  ];
  for (const [label, overrides, gate, tier] of cases) {
    const result = decideMatchTierWithCoreName(base(overrides));
    assert.strictEqual(result.coreGate, gate, label);
    assert.strictEqual(result.withClue.tier, tier, label);
  }
});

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

    // An independent reference written from AC 1 (own gate order, own token count, own arithmetic from the spine weights), not the implementation's helpers.
    const expected = referenceDecision(input, result.today.tier, result.today.venueMatch);
    assert.strictEqual(result.coreGate, expected.gate);
    assert.strictEqual(result.withClue.tier, expected.tier);
    assert.strictEqual(result.coreLift, RANK[result.withClue.tier] > RANK[today]);
    if (result.coreLift) lifted++;
  }
  assert.ok(lifted > 0, 'the generator must reach the lifting branch');
});
