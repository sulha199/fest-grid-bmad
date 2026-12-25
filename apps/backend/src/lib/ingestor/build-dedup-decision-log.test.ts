import test from 'node:test';
import * as assert from 'node:assert';
import { buildDedupDecisionLog, DEDUP_DECISION_LOG_EVENT } from './build-dedup-decision-log.js';
import type { MatchResult } from '../events/match-event-to-existing.js';

function matchResult(overrides: Partial<Omit<MatchResult, 'candidate'>> = {}, signals: Partial<MatchResult['signals']> = {}): MatchResult {
  return {
    candidate: { id: 'candidate-id', eventName: 'A Private Event Name' } as MatchResult['candidate'],
    score: 0.65,
    tier: 'high',
    ...overrides,
    signals: {
      scoredTier: 'mid',
      promotedByRule: true,
      promotionRule: 'mid-to-high',
      stubRepeat: false,
      nameSimilarity: 1,
      minDayDiff: 0,
      organizerMatch: true,
      sharedLink: false,
      venueMatch: false,
      venueConflict: false,
      racePackLink: false,
      windowDays: 2,
      ...signals,
    },
  };
}

test('buildDedupDecisionLog', async (t) => {
  await t.test('a promoted high is a linked outcome that carries the promotion flag and every signal', () => {
    const log = buildDedupDecisionLog(matchResult(), null, 'post-1');
    assert.deepStrictEqual(log, {
      event: DEDUP_DECISION_LOG_EVENT,
      outcome: 'linked',
      tier: 'high',
      scoredTier: 'mid',
      score: 0.65,
      promotedByRule: true,
      promotionRule: 'mid-to-high',
      nameSimilarity: 1,
      minDayDiff: 0,
      organizerMatch: true,
      sharedLink: false,
      venueMatch: false,
      venueConflict: false,
      candidateEventId: 'candidate-id',
      newEventId: null,
      postId: 'post-1',
      racePack: false,
      racePackLink: false,
      windowDays: 2,
      coreNameClue: 'off',
      shadowTier: 'high',
      shadowCandidateEventId: null,
      coreNameSimilarity: null,
      coreAdmitted: false,
      coreLift: false,
      coreGate: null,
      monthRule: null,
      monthShadowTier: 'none',
      monthCandidateEventId: null,
      monthGate: null,
      monthNameOnly: false,
      monthPlaceAnchor: false,
      monthRuleSwitch: 'off',
    });
  });

  await t.test('a stub repeat is attributed to its own rule, scored low, with the organizer discount visible', () => {
    const log = buildDedupDecisionLog(
      matchResult({ score: 0.4 }, { scoredTier: 'low', promotionRule: 'stub-repeat', stubRepeat: true, organizerMatch: false, venueMatch: true }),
      null,
      'post-1'
    );
    assert.strictEqual(log.outcome, 'linked');
    assert.strictEqual(log.scoredTier, 'low');
    assert.strictEqual(log.promotedByRule, true);
    assert.strictEqual(log.promotionRule, 'stub-repeat');
    assert.strictEqual(log.organizerMatch, false);
  });

  await t.test('a score-only decision carries a null promotion rule', () => {
    const log = buildDedupDecisionLog(matchResult({}, { promotedByRule: false, promotionRule: null }), null, 'p');
    assert.strictEqual(log.promotionRule, null);
    assert.strictEqual(buildDedupDecisionLog(null, 'n', 'p').promotionRule, null);
  });

  await t.test('mid is queued and low is new, both with the inserted event id', () => {
    assert.strictEqual(buildDedupDecisionLog(matchResult({ tier: 'mid' }), 'new-id', 'p').outcome, 'queued');
    const low = buildDedupDecisionLog(matchResult({ tier: 'low' }), 'new-id', 'p');
    assert.strictEqual(low.outcome, 'new');
    assert.strictEqual(low.newEventId, 'new-id');
  });

  await t.test('no candidate logs a null-signal "none" decision so the rate has a denominator', () => {
    const log = buildDedupDecisionLog(null, 'new-id', 'post-1');
    assert.strictEqual(log.outcome, 'new');
    assert.strictEqual(log.tier, 'none');
    assert.strictEqual(log.score, null);
    assert.strictEqual(log.candidateEventId, null);
    assert.strictEqual(log.newEventId, 'new-id');
  });

  await t.test('an unusable date pair (Infinity) is logged as null, not as a non-JSON number', () => {
    const log = buildDedupDecisionLog(matchResult({}, { minDayDiff: Infinity }), null, 'p');
    assert.strictEqual(log.minDayDiff, null);
  });

  await t.test('race-pack decisions carry racePack and the window the search used (ids and numbers only)', () => {
    const matched = buildDedupDecisionLog(matchResult({ tier: 'high' }, { racePackLink: true, windowDays: 7 }), 'new-id', 'p', true);
    assert.strictEqual(matched.racePack, true);
    assert.strictEqual(matched.racePackLink, true);
    assert.strictEqual(matched.windowDays, 7);
    // A queued `mid` pickup writes no link, so it must not count as one (the signal only says the candidate is a main event).
    const queued = buildDedupDecisionLog(matchResult({ tier: 'mid' }, { racePackLink: true, windowDays: 7 }), 'new-id', 'p', true);
    assert.strictEqual(queued.racePackLink, false);
    const none = buildDedupDecisionLog(null, 'new-id', 'p', true);
    assert.strictEqual(none.racePack, true);
    assert.strictEqual(none.racePackLink, false);
    assert.strictEqual(none.windowDays, 7);
    const ordinary = buildDedupDecisionLog(null, 'new-id', 'p');
    assert.strictEqual(ordinary.racePack, false);
    assert.strictEqual(ordinary.windowDays, 2);
    assert.ok(!JSON.stringify(matched).includes('A Private Event Name'));
  });

  await t.test('is a single JSON line that carries no event name or account id', () => {
    const line = JSON.stringify(buildDedupDecisionLog(matchResult(), null, 'post-1'));
    assert.ok(line.startsWith('{"event":"event_dedup_decision"'));
    assert.ok(!line.includes('A Private Event Name'));
    assert.ok(!line.includes('\n'));
  });

  await t.test('Story 11.30: the seven core-name fields come from the clue data and carry numbers, ids and codes only', () => {
    const log = buildDedupDecisionLog(matchResult({ tier: 'low' }), 'new-id', 'post-1', false, {
      coreNameClue: 'off',
      shadowTier: 'mid',
      shadowCandidateEventId: 'shadow-candidate-id',
      coreNameSimilarity: 0.82,
      coreAdmitted: true,
      coreLift: true,
      coreGate: null,
    });
    assert.strictEqual(log.coreNameClue, 'off');
    assert.strictEqual(log.shadowTier, 'mid');
    assert.strictEqual(log.shadowCandidateEventId, 'shadow-candidate-id');
    assert.strictEqual(log.coreNameSimilarity, 0.82);
    assert.strictEqual(log.coreAdmitted, true);
    assert.strictEqual(log.coreLift, true);
    assert.strictEqual(log.coreGate, null);
    for (const gate of ['short-core', 'contradiction', 'activity-mismatch', 'no-anchor', 'outside-window', 'shadow-error'] as const) {
      assert.strictEqual(buildDedupDecisionLog(null, 'new-id', 'p', false, { coreNameClue: 'on', shadowTier: 'none', shadowCandidateEventId: null, coreNameSimilarity: null, coreAdmitted: false, coreLift: false, coreGate: gate }).coreGate, gate);
    }
  });

  await t.test('Story 11.30 (AD-60 Rule 5): no name, core name or account id appears in the line', () => {
    const match = matchResult();
    (match.candidate as unknown as Record<string, unknown>).coreEventName = 'Unmistakable Core Name Zeta';
    (match.candidate as unknown as Record<string, unknown>).sourceSocialMediaAccountId = 'acct-unmistakable-9f3';
    const line = JSON.stringify(
      buildDedupDecisionLog(match, 'new-id', 'post-1', false, {
        coreNameClue: 'on',
        shadowTier: 'mid',
        shadowCandidateEventId: 'event-id-2',
        coreNameSimilarity: 0.9,
        coreAdmitted: false,
        coreLift: true,
        coreGate: null,
      })
    );
    for (const forbidden of ['A Private Event Name', 'Unmistakable Core Name Zeta', 'acct-unmistakable-9f3']) {
      assert.ok(!line.includes(forbidden), forbidden);
    }
    assert.deepStrictEqual(
      Object.keys(JSON.parse(line) as object).filter((key) => /name$/i.test(key) && key !== 'coreNameClue' && key !== 'coreNameSimilarity'),
      [],
      'no field of the line holds a name'
    );
  });

  await t.test('Story 11.30: without clue data the line reports the switch off and no clue', () => {
    const log = buildDedupDecisionLog(matchResult({ tier: 'mid' }), 'new-id', 'p');
    assert.strictEqual(log.coreNameClue, 'off');
    assert.strictEqual(log.shadowTier, 'mid');
    assert.strictEqual(buildDedupDecisionLog(null, null, 'p').shadowTier, 'none');
  });

  await t.test('Story 11.35 (AC 5): the seven month fields come from the rule-M data, with the exact key set, in both the match and the no-match line', () => {
    const month = {
      monthRule: 'm1',
      monthShadowTier: 'mid',
      monthCandidateEventId: 'month-candidate-id',
      monthGate: null,
      monthNameOnly: true,
      monthPlaceAnchor: false,
      monthRuleSwitch: 'place',
    } as const;
    const keys = ['monthRule', 'monthShadowTier', 'monthCandidateEventId', 'monthGate', 'monthNameOnly', 'monthPlaceAnchor', 'monthRuleSwitch'];
    for (const log of [buildDedupDecisionLog(matchResult(), 'new-id', 'p', false, undefined, month), buildDedupDecisionLog(null, 'new-id', 'p', false, undefined, month)]) {
      assert.deepStrictEqual(Object.keys(log).filter((key) => key.startsWith('month')), keys);
      assert.deepStrictEqual(Object.fromEntries(keys.map((key) => [key, (log as unknown as Record<string, unknown>)[key]])), month);
    }
    for (const gate of ['short-core', 'contradiction', 'activity-mismatch', 'venue-conflict', 'country-conflict', 'no-containment', 'name-weak', 'shadow-error'] as const) {
      assert.strictEqual(buildDedupDecisionLog(null, null, 'p', false, undefined, { ...month, monthGate: gate }).monthGate, gate);
    }
  });

  await t.test('Story 11.35 (AD-60 Rule 5): the month fields carry no name, core name or account id', () => {
    const match = matchResult();
    (match.candidate as unknown as Record<string, unknown>).coreEventName = 'Unmistakable Core Name Zeta';
    (match.candidate as unknown as Record<string, unknown>).sourceSocialMediaAccountId = 'acct-unmistakable-9f3';
    const line = JSON.stringify(
      buildDedupDecisionLog(match, 'new-id', 'p', false, undefined, { monthRule: 'm2', monthShadowTier: 'mid', monthCandidateEventId: 'event-id-3', monthGate: 'name-weak', monthNameOnly: false, monthPlaceAnchor: true, monthRuleSwitch: 'all' })
    );
    for (const forbidden of ['A Private Event Name', 'Unmistakable Core Name Zeta', 'acct-unmistakable-9f3']) assert.ok(!line.includes(forbidden), forbidden);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    for (const key of Object.keys(parsed).filter((k) => k.startsWith('month'))) {
      assert.ok(['string', 'boolean'].includes(typeof parsed[key]) || parsed[key] === null, key);
    }
  });
});
