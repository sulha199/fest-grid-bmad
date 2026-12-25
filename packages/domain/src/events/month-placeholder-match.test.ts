import test from 'node:test';
import * as assert from 'node:assert';
import {
  decideMonthPlaceholderMatch,
  isMonthOnlySchedules,
  monthRuleCase,
  pickMonthPlaceholderCandidate,
  settledCountry,
  type MatchTier,
  type MonthPlaceholderCandidate,
  type MonthPlaceholderDecision,
  type MonthPlaceholderInput,
  type MonthRuleSchedule,
  type MonthRuleSide,
} from './index.js';

const RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };
const MAY: MonthRuleSchedule = { eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' };
const AUGUST: MonthRuleSchedule = { eventStartDate: '2027-08-01', eventEndDate: '2027-08-31', datePrecision: 'month' };
const DAY_IN_MAY: MonthRuleSchedule = { eventStartDate: '2027-05-14', eventEndDate: '2027-05-14', datePrecision: 'day' };

function side(overrides: Partial<MonthRuleSide> = {}): MonthRuleSide {
  return {
    id: 'a',
    eventName: 'Harbor Lights Night Run',
    coreEventName: 'Harbor Lights Night Run',
    activityType: null,
    schedules: [DAY_IN_MAY],
    createdAt: '2027-04-01T00:00:00Z',
    ...overrides,
  };
}

function input(overrides: {
  newSide?: Partial<MonthRuleSide>;
  candidate?: Partial<MonthRuleSide>;
  coreNameSimilarity?: number | null;
  today?: MonthPlaceholderInput['today'];
} = {}): MonthPlaceholderInput {
  return {
    today: overrides.today ?? { tier: 'low', score: 0.2 },
    // M1 by default: a new day event against a stored month-only event.
    newSide: side({ id: 'new', ...overrides.newSide }),
    candidate: side({ id: 'cand', schedules: [MAY], ...overrides.candidate }),
    coreNameSimilarity: overrides.coreNameSimilarity === undefined ? 1 : overrides.coreNameSimilarity,
  };
}

test('isMonthOnlySchedules and monthRuleCase', async (t) => {
  await t.test('month-only needs at least one row and every row month', () => {
    assert.strictEqual(isMonthOnlySchedules([]), false);
    assert.strictEqual(isMonthOnlySchedules([MAY]), true);
    assert.strictEqual(isMonthOnlySchedules([MAY, DAY_IN_MAY]), false);
    assert.strictEqual(isMonthOnlySchedules([{}]), false);
  });
  await t.test('the three cases are decided by the shapes of the row sets', () => {
    assert.strictEqual(monthRuleCase([DAY_IN_MAY], [MAY]), 'm1');
    assert.strictEqual(monthRuleCase([MAY], [DAY_IN_MAY]), 'm2');
    assert.strictEqual(monthRuleCase([MAY], [MAY]), 'm3');
    assert.strictEqual(monthRuleCase([DAY_IN_MAY], [DAY_IN_MAY]), null);
    assert.strictEqual(monthRuleCase([{}], [MAY]), 'm1', 'a row with no precision is a day row');
    assert.strictEqual(monthRuleCase([], [MAY]), null);
    assert.strictEqual(monthRuleCase([MAY, DAY_IN_MAY], [MAY, DAY_IN_MAY]), null, 'a mixed event is neither month-only side');
  });
});

test('settledCountry', async (t) => {
  const row = (resolution: string | null, countryCode?: string | null): MonthRuleSchedule => ({
    locationResolution: resolution,
    locationDetails: countryCode === undefined ? null : { countryCode },
  });
  await t.test('one code, any case, is settled', () => {
    assert.strictEqual(settledCountry([row('kw1', 'id')]), 'ID');
    assert.strictEqual(settledCountry([row('kw1', 'ID'), row('fb2', ' id ')]), 'ID');
  });
  await t.test('rows that say nothing about a place are not counted', () => {
    for (const resolution of ['online', 'account_default', 'none', 'skipped', null]) {
      assert.strictEqual(settledCountry([row(resolution, 'ID')]), null, String(resolution));
    }
    assert.strictEqual(settledCountry([row('online', 'US'), row('kw1', 'ID')]), 'ID');
    assert.strictEqual(settledCountry([]), null);
  });
  await t.test('two codes, or a counted row without a code, are not settled', () => {
    assert.strictEqual(settledCountry([row('kw1', 'ID'), row('kw1', 'MY')]), null);
    assert.strictEqual(settledCountry([row('kw1', 'ID'), row('kw1')]), null);
    assert.strictEqual(settledCountry([row('kw1', null)]), null);
    assert.strictEqual(settledCountry([row('kw1', '  ')]), null);
  });
});

test('decideMonthPlaceholderMatch: cases and lift', async (t) => {
  await t.test('no month case returns today unchanged', () => {
    const decision = decideMonthPlaceholderMatch(input({ candidate: { schedules: [DAY_IN_MAY] }, today: { tier: 'mid', score: 0.6 } }));
    assert.deepStrictEqual(decision, {
      today: { tier: 'mid', score: 0.6 },
      case: null,
      gate: null,
      nameStrength: 'none',
      placeAnchor: false,
      nameOnly: false,
      lift: false,
      final: 'mid',
    });
  });

  await t.test('M1: strong name with the same venue lifts to mid, with a place anchor', () => {
    const decision = decideMonthPlaceholderMatch(
      input({
        newSide: { schedules: [{ ...DAY_IN_MAY, location: 'Harbor Park' }] },
        candidate: { schedules: [{ ...MAY, location: 'harbor park' }] },
      })
    );
    assert.strictEqual(decision.case, 'm1');
    assert.strictEqual(decision.gate, null);
    assert.strictEqual(decision.nameStrength, 'strong');
    assert.strictEqual(decision.placeAnchor, true);
    assert.strictEqual(decision.nameOnly, false);
    assert.strictEqual(decision.lift, true);
    assert.strictEqual(decision.final, 'mid');
  });

  await t.test('M1: strong name with no place on either side lifts as name-only', () => {
    const decision = decideMonthPlaceholderMatch(input());
    assert.strictEqual(decision.lift, true);
    assert.strictEqual(decision.placeAnchor, false);
    assert.strictEqual(decision.nameOnly, true);
    assert.strictEqual(decision.final, 'mid');
  });

  await t.test('M1: places on both sides that differ in text but not in place count as an anchor (same place, two spellings)', () => {
    const decision = decideMonthPlaceholderMatch(
      input({
        newSide: { schedules: [{ ...DAY_IN_MAY, location: 'Atrium Rama, Ground Floor, X Hall' }] },
        candidate: { schedules: [{ ...MAY, location: 'Atrium Rama, Lantai GF, X Hall' }] },
      })
    );
    assert.strictEqual(decision.placeAnchor, true);
  });

  await t.test('a city alone is not a place anchor (AC 1, round 3): city-only texts, city-level pins', async (u) => {
    // A similar (not strong) name, so the anchor alone decides the lift.
    const similar = { newSide: { eventName: 'Harbor Lights Night Run', coreEventName: 'Harbor Lights Night Run' }, candidate: { eventName: 'Harbor Lights Run Festival', coreEventName: 'Harbor Lights Run Festival' }, coreNameSimilarity: 0.6 };
    const decide = (newRow: Partial<MonthRuleSchedule>, candidateRow: Partial<MonthRuleSchedule>, extra: Parameters<typeof input>[0] = similar) =>
      decideMonthPlaceholderMatch(
        input({
          ...extra,
          newSide: { ...extra.newSide, schedules: [{ ...DAY_IN_MAY, ...newRow }] },
          candidate: { ...extra.candidate, schedules: [{ ...MAY, ...candidateRow }] },
        })
      );
    const pin = (matchType: string | undefined, latitude = -6.2, longitude = 106.8): Partial<MonthRuleSchedule> => ({
      latitude,
      longitude,
      locationDetails: { countryCode: 'ID', ...(matchType ? { matchType } : {}) },
    });

    await u.test('the same city name on both sides is not an anchor, so a similar name does not lift', () => {
      const decision = decide({ location: 'Jakarta' }, { location: 'jakarta' });
      assert.strictEqual(decision.placeAnchor, false);
      assert.strictEqual(decision.lift, false);
      assert.strictEqual(decision.gate, 'name-weak');
      assert.strictEqual(decision.final, 'low');
    });
    await u.test('a listed city written with an admin word, an alias or a comma list is still a city', () => {
      assert.strictEqual(decide({ location: 'Kota Bandung' }, { location: 'Bandung City' }).placeAnchor, false);
      assert.strictEqual(decide({ location: 'Jakarta Selatan' }, { location: 'jakarta selatan' }).placeAnchor, false);
      assert.strictEqual(decide({ location: 'Jogja, Yogyakarta' }, { location: 'Jogja, Yogyakarta' }).placeAnchor, false);
    });
    await u.test('the row\'s own city, province or admin area is a city text too, even when the list lacks it', () => {
      const row = { location: 'Kebayoran Baru', locationDetails: { countryCode: 'ID', city: 'Kebayoran Baru' } };
      assert.strictEqual(decide(row, row).placeAnchor, false);
      const province = { location: 'Jawa Barat', locationDetails: { countryCode: 'ID', province: 'Jawa Barat' } };
      assert.strictEqual(decide(province, province).placeAnchor, false);
      const area = { location: 'Greater Harbor', locationDetails: { countryCode: 'ID', adminArea: 'Greater Harbor' } };
      assert.strictEqual(decide(area, area).placeAnchor, false);
    });
    await u.test('a venue that names its city is still an anchor, and so is a text the geocoder never called a city', () => {
      assert.strictEqual(decide({ location: 'Harbor Park, Jakarta' }, { location: 'harbor park, jakarta' }).placeAnchor, true);
      assert.strictEqual(decide({ location: 'Harbor Park' }, { location: 'Harbor Park', locationDetails: { countryCode: 'ID', city: 'Jakarta' } }).placeAnchor, true);
    });
    await u.test('two city-centroid pins close together are not an anchor; a precise pin against a city pin is not either', () => {
      for (const matchType of ['match_by_city_or_district', 'match_by_country_or_state']) {
        assert.strictEqual(decide(pin(matchType), pin(matchType)).placeAnchor, false, matchType);
      }
      assert.strictEqual(decide(pin('full_match'), pin('match_by_city_or_district')).placeAnchor, false);
      assert.strictEqual(decide(pin('match_by_city_or_district'), pin('full_match')).placeAnchor, false);
    });
    await u.test('two precise pins within 150 m are an anchor; a pin with no match type cannot be told from a precise one (documented limit)', () => {
      assert.strictEqual(decide(pin('full_match'), pin('match_by_street', -6.2001, 106.8001)).placeAnchor, true);
      assert.strictEqual(decide(pin(undefined), pin(undefined)).placeAnchor, true);
    });
    await u.test('a city-only text with precise pins is an anchor by the pins; a city pin with a venue text is an anchor by the text', () => {
      assert.strictEqual(decide({ location: 'Jakarta', ...pin('full_match') }, { location: 'Jakarta', ...pin('full_match') }).placeAnchor, true);
      assert.strictEqual(decide({ location: 'Harbor Park', ...pin('match_by_city_or_district') }, { location: 'Harbor Park', ...pin('match_by_city_or_district') }).placeAnchor, true);
    });
    await u.test('a strong name with only a city in common still lifts, as name-only (acts under "all", not "place")', () => {
      const decision = decide({ location: 'Jakarta' }, { location: 'Jakarta' }, {});
      assert.strictEqual(decision.nameStrength, 'strong');
      assert.strictEqual(decision.placeAnchor, false);
      assert.strictEqual(decision.lift, true);
      assert.strictEqual(decision.nameOnly, true);
    });
  });

  await t.test('M2: a new month item against a stored dated event lifts to mid', () => {
    const decision = decideMonthPlaceholderMatch(input({ newSide: { schedules: [MAY] }, candidate: { schedules: [DAY_IN_MAY] } }));
    assert.strictEqual(decision.case, 'm2');
    assert.strictEqual(decision.lift, true);
    assert.strictEqual(decision.final, 'mid');
  });

  await t.test('M3: two month-only events of one month with a strong name lift to mid', () => {
    const decision = decideMonthPlaceholderMatch(input({ newSide: { schedules: [MAY] } }));
    assert.strictEqual(decision.case, 'm3');
    assert.strictEqual(decision.lift, true);
    assert.strictEqual(decision.final, 'mid');
  });

  await t.test('M3: today high stays high (the stub repeat is inside today); rule M never lowers it', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { schedules: [{ ...MAY, location: 'Harbor Park' }] }, candidate: { schedules: [{ ...MAY, location: 'Harbor Park' }] }, today: { tier: 'high', score: 0.9 } })
    );
    assert.strictEqual(decision.final, 'high');
    assert.deepStrictEqual(decision.today, { tier: 'high', score: 0.9 });
  });

  await t.test('today mid stays mid when rule M does not lift', () => {
    const decision = decideMonthPlaceholderMatch(input({ candidate: { eventName: 'Other Thing Entirely', coreEventName: null }, today: { tier: 'mid', score: 0.5 } }));
    assert.strictEqual(decision.lift, false);
    assert.strictEqual(decision.final, 'mid');
  });
});

test('decideMonthPlaceholderMatch: name strength', async (t) => {
  await t.test('equal normalised inputs with two tokens are strong (a year and case do not matter)', () => {
    const decision = decideMonthPlaceholderMatch(input({ candidate: { coreEventName: 'HARBOR LIGHTS night run 2027' } }));
    assert.strictEqual(decision.nameStrength, 'strong');
  });
  await t.test('whole-token containment with the shorter at two tokens is strong', () => {
    const decision = decideMonthPlaceholderMatch(input({ candidate: { coreEventName: 'Harbor Lights' } }));
    assert.strictEqual(decision.nameStrength, 'strong');
    const reverse = decideMonthPlaceholderMatch(input({ newSide: { coreEventName: 'Harbor Lights' }, candidate: { coreEventName: 'Annual Harbor Lights Night Run' } }));
    assert.strictEqual(reverse.nameStrength, 'strong');
  });
  await t.test('containment is by whole tokens in order, not by characters', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { coreEventName: 'Harbor Lights', eventName: 'Harbor Lights' }, candidate: { coreEventName: 'Harbors Lights Run', eventName: 'Harbors Lights Run' }, coreNameSimilarity: 0.4 })
    );
    assert.strictEqual(decision.nameStrength, 'none');
    const wrongOrder = decideMonthPlaceholderMatch(
      input({ newSide: { coreEventName: 'Lights Harbor', eventName: 'Lights Harbor' }, candidate: { coreEventName: 'Harbor Lights Run', eventName: 'Harbor Lights Run' }, coreNameSimilarity: 0.4 })
    );
    assert.strictEqual(wrongOrder.nameStrength, 'none');
  });
  await t.test('a one-token shorter name is never strong (short-core gate)', () => {
    const decision = decideMonthPlaceholderMatch(input({ newSide: { coreEventName: 'Harbor', eventName: 'Harbor' }, candidate: { coreEventName: 'Harbor Lights Run', eventName: 'Harbor Lights Run' }, coreNameSimilarity: 0.4 }));
    assert.strictEqual(decision.nameStrength, 'none');
    assert.strictEqual(decision.gate, 'short-core');
    assert.strictEqual(decision.lift, false);
    assert.strictEqual(decision.final, 'low');
  });
  await t.test('the name input is the core name, else the raw name', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { eventName: 'Harbor Lights Night Run Series Day Two Gala', coreEventName: '  ' }, candidate: { eventName: 'Harbor Lights Night Run Series Day Two Gala', coreEventName: null } })
    );
    assert.strictEqual(decision.nameStrength, 'strong');
  });
  await t.test('similar name needs the similarity at 0.5 and a place anchor', () => {
    const different = {
      newSide: { eventName: 'Sunrise Beach Festival', coreEventName: 'Sunrise Beach Festival' },
      candidate: { eventName: 'Sunrise Shore Festival', coreEventName: 'Sunrise Shore Festival' },
    };
    const anchor = { location: 'Pier Hall' };
    const withAnchor = (similarity: number | null) =>
      decideMonthPlaceholderMatch(
        input({ ...different, newSide: { ...different.newSide, schedules: [{ ...DAY_IN_MAY, ...anchor }] }, candidate: { ...different.candidate, schedules: [{ ...MAY, ...anchor }] }, coreNameSimilarity: similarity })
      );
    const at = withAnchor(0.5);
    assert.strictEqual(at.nameStrength, 'similar');
    assert.strictEqual(at.lift, true);
    assert.strictEqual(at.nameOnly, false);
    assert.strictEqual(at.final, 'mid');
    const below = withAnchor(0.49);
    assert.strictEqual(below.nameStrength, 'none');
    assert.strictEqual(below.gate, 'name-weak');
    assert.strictEqual(below.final, 'low');
    const unmeasured = withAnchor(null);
    assert.strictEqual(unmeasured.nameStrength, 'none');
    assert.strictEqual(unmeasured.gate, 'name-weak');
    const noAnchor = decideMonthPlaceholderMatch(input({ ...different, coreNameSimilarity: 0.9 }));
    assert.strictEqual(noAnchor.nameStrength, 'similar');
    assert.strictEqual(noAnchor.lift, false);
    assert.strictEqual(noAnchor.gate, 'name-weak');
    assert.strictEqual(noAnchor.nameOnly, false);
  });
  await t.test('a strong name does not need the similarity to be measured', () => {
    const decision = decideMonthPlaceholderMatch(input({ coreNameSimilarity: null }));
    assert.strictEqual(decision.lift, true);
  });
});

test('decideMonthPlaceholderMatch: gates', async (t) => {
  await t.test('contradiction: a different year-free number in the raw names', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { eventName: 'Harbor Lights Run 5K', coreEventName: 'Harbor Lights Run' }, candidate: { eventName: 'Harbor Lights Run 10K', coreEventName: 'Harbor Lights Run' } })
    );
    assert.strictEqual(decision.gate, 'contradiction');
    assert.strictEqual(decision.lift, false);
  });
  await t.test('contradiction: the core names alone contradict', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { eventName: 'Harbor Lights Run', coreEventName: 'Harbor Lights Run 5K' }, candidate: { eventName: 'Harbor Lights Run', coreEventName: 'Harbor Lights Run 10K' } })
    );
    assert.strictEqual(decision.gate, 'contradiction');
  });
  await t.test('activity-mismatch: registration against none', () => {
    const decision = decideMonthPlaceholderMatch(input({ newSide: { activityType: 'REGISTRATION' }, candidate: { activityType: 'NONE' } }));
    assert.strictEqual(decision.gate, 'activity-mismatch');
    assert.strictEqual(decision.final, 'low');
  });
  await t.test('venue-conflict: two clearly different places', () => {
    const decision = decideMonthPlaceholderMatch(
      input({ newSide: { schedules: [{ ...DAY_IN_MAY, location: 'North Stadium Arena' }] }, candidate: { schedules: [{ ...MAY, location: 'Quarry Convention Centre' }] } })
    );
    assert.strictEqual(decision.gate, 'venue-conflict');
    assert.strictEqual(decision.placeAnchor, false);
  });
  await t.test('country-conflict: both sides settled, codes differ', () => {
    const settled = (countryCode: string, row: MonthRuleSchedule): MonthRuleSchedule => ({ ...row, locationResolution: 'kw1', locationDetails: { countryCode } });
    const decision = decideMonthPlaceholderMatch(input({ newSide: { schedules: [settled('ID', DAY_IN_MAY)] }, candidate: { schedules: [settled('MY', MAY)] } }));
    assert.strictEqual(decision.gate, 'country-conflict');
    const same = decideMonthPlaceholderMatch(input({ newSide: { schedules: [settled('ID', DAY_IN_MAY)] }, candidate: { schedules: [settled('id', MAY)] } }));
    assert.strictEqual(same.gate, null);
    const oneSide = decideMonthPlaceholderMatch(input({ newSide: { schedules: [settled('ID', DAY_IN_MAY)] }, candidate: { schedules: [MAY] } }));
    assert.strictEqual(oneSide.gate, null);
  });
  await t.test('no-containment: another month, another year (M1, M2, M3)', () => {
    const otherYear: MonthRuleSchedule = { eventStartDate: '2028-05-14', eventEndDate: '2028-05-14', datePrecision: 'day' };
    assert.strictEqual(decideMonthPlaceholderMatch(input({ newSide: { schedules: [otherYear] } })).gate, 'no-containment');
    assert.strictEqual(decideMonthPlaceholderMatch(input({ candidate: { schedules: [AUGUST] } })).gate, 'no-containment');
    assert.strictEqual(decideMonthPlaceholderMatch(input({ newSide: { schedules: [AUGUST] }, candidate: { schedules: [DAY_IN_MAY] } })).gate, 'no-containment');
    assert.strictEqual(decideMonthPlaceholderMatch(input({ newSide: { schedules: [AUGUST] } })).gate, 'no-containment');
    assert.strictEqual(decideMonthPlaceholderMatch(input({ newSide: { schedules: [{ datePrecision: 'month' }] } })).gate, 'no-containment');
  });
  await t.test('the first failing gate is the one returned, in the documented order', () => {
    const everythingWrong = input({
      newSide: { eventName: 'Run 5K', coreEventName: 'Run', activityType: 'REGISTRATION', schedules: [{ ...DAY_IN_MAY, location: 'North Stadium Arena', locationResolution: 'kw1', locationDetails: { countryCode: 'ID' } }] },
      candidate: { eventName: 'Run 10K', coreEventName: 'Run', activityType: 'NONE', schedules: [{ ...AUGUST, location: 'Quarry Convention Centre', locationResolution: 'kw1', locationDetails: { countryCode: 'MY' } }] },
    });
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'short-core');
    everythingWrong.newSide = { ...everythingWrong.newSide, eventName: 'Harbor Lights Run 5K', coreEventName: 'Harbor Lights Run 5K' };
    everythingWrong.candidate = { ...everythingWrong.candidate, eventName: 'Harbor Lights Run 10K', coreEventName: 'Harbor Lights Run 10K' };
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'contradiction');
    everythingWrong.newSide = { ...everythingWrong.newSide, eventName: 'Harbor Lights Run', coreEventName: 'Harbor Lights Run' };
    everythingWrong.candidate = { ...everythingWrong.candidate, eventName: 'Harbor Lights Run', coreEventName: 'Harbor Lights Run' };
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'activity-mismatch');
    everythingWrong.candidate = { ...everythingWrong.candidate, activityType: 'REGISTRATION' };
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'venue-conflict');
    everythingWrong.newSide = { ...everythingWrong.newSide, schedules: [{ ...DAY_IN_MAY, locationResolution: 'kw1', locationDetails: { countryCode: 'ID' } }] };
    everythingWrong.candidate = { ...everythingWrong.candidate, schedules: [{ ...AUGUST, locationResolution: 'kw1', locationDetails: { countryCode: 'MY' } }] };
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'country-conflict');
    everythingWrong.candidate = { ...everythingWrong.candidate, schedules: [{ ...AUGUST, locationResolution: 'kw1', locationDetails: { countryCode: 'ID' } }] };
    assert.strictEqual(decideMonthPlaceholderMatch(everythingWrong).gate, 'no-containment');
  });
});

test('pickMonthPlaceholderCandidate', async (t) => {
  const decision = (overrides: Partial<MonthPlaceholderDecision> = {}): MonthPlaceholderDecision => ({
    today: { tier: 'low', score: 0 },
    case: 'm1',
    gate: null,
    nameStrength: 'strong',
    placeAnchor: false,
    nameOnly: true,
    lift: true,
    final: 'mid',
    ...overrides,
  });
  const candidate = (id: string, createdAt: string, overrides: Partial<MonthPlaceholderDecision> = {}): MonthPlaceholderCandidate => ({
    id,
    createdAt,
    decision: decision(overrides),
  });

  await t.test('empty list gives null', () => {
    assert.strictEqual(pickMonthPlaceholderCandidate([]), null);
  });
  await t.test('tier first', () => {
    const picked = pickMonthPlaceholderCandidate([candidate('a', '2027-01-01', { final: 'low', lift: false }), candidate('b', '2027-02-01')]);
    assert.strictEqual(picked?.id, 'b');
  });
  await t.test('then strong over similar name', () => {
    const picked = pickMonthPlaceholderCandidate([candidate('a', '2027-01-01', { nameStrength: 'similar', placeAnchor: true }), candidate('b', '2027-02-01')]);
    assert.strictEqual(picked?.id, 'b');
  });
  await t.test('then the place anchor', () => {
    const picked = pickMonthPlaceholderCandidate([candidate('a', '2027-01-01'), candidate('b', '2027-02-01', { placeAnchor: true, nameOnly: false })]);
    assert.strictEqual(picked?.id, 'b');
  });
  await t.test('then the oldest created_at (two placeholders of one name in one month)', () => {
    const picked = pickMonthPlaceholderCandidate([candidate('a', '2027-03-01'), candidate('b', '2027-02-01'), candidate('c', '2027-04-01')]);
    assert.strictEqual(picked?.id, 'b');
  });
  await t.test('then the id, either way round, and it does not change the input list', () => {
    const list = [candidate('b', '2027-02-01'), candidate('a', '2027-02-01')];
    assert.strictEqual(pickMonthPlaceholderCandidate(list)?.id, 'a');
    assert.strictEqual(pickMonthPlaceholderCandidate([list[1], list[0]])?.id, 'a');
    assert.deepStrictEqual(
      list.map((entry) => entry.id),
      ['b', 'a']
    );
    assert.strictEqual(pickMonthPlaceholderCandidate([candidate('a', '2027-02-01'), candidate('a', '2027-02-01')])?.id, 'a');
  });
  await t.test('created_at may be a Date or a number', () => {
    const picked = pickMonthPlaceholderCandidate([
      { id: 'a', createdAt: new Date('2027-03-01'), decision: decision() },
      { id: 'b', createdAt: Date.parse('2027-02-01'), decision: decision() },
    ]);
    assert.strictEqual(picked?.id, 'b');
  });
});

// A small seeded generator (no dependency) for the property test.
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('property: rule M never yields high on its own, never goes below today, and equals the literal formula', () => {
  const random = seeded(35);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const names = ['Harbor Lights Night Run', 'Harbor Lights', 'Harbor', 'Night Run 5K', 'Night Run 10K', 'Pier Fest Weekend', 'Pier Fest'];
  const activities = [null, 'NONE', 'REGISTRATION', 'RACE_PACK_COLLECTION'];
  const rows: MonthRuleSchedule[][] = [
    [MAY],
    [AUGUST],
    [DAY_IN_MAY],
    [MAY, DAY_IN_MAY],
    [{ ...DAY_IN_MAY, location: 'Harbor Park' }],
    [{ ...MAY, location: 'Harbor Park' }],
    [{ ...MAY, location: 'Quarry Hall' }],
    [{ ...DAY_IN_MAY, locationResolution: 'kw1', locationDetails: { countryCode: 'MY' } }],
    [{ ...MAY, locationResolution: 'kw1', locationDetails: { countryCode: 'ID' } }],
    [],
  ];
  const tiers: MatchTier[] = ['low', 'mid', 'high'];
  let lifted = 0;
  for (let run = 0; run < 3000; run++) {
    const newName = pick(names);
    const candidateName = pick(names);
    const generated = input({
      today: { tier: pick(tiers), score: random() },
      newSide: { eventName: newName, coreEventName: random() < 0.5 ? newName : null, activityType: pick(activities), schedules: pick(rows) },
      candidate: { eventName: candidateName, coreEventName: random() < 0.5 ? candidateName : null, activityType: pick(activities), schedules: pick(rows) },
      coreNameSimilarity: random() < 0.2 ? null : random(),
    });
    const decision = decideMonthPlaceholderMatch(generated);
    // The literal formula of AC 1: final = max(today, min(rule M tier, mid)), rule M tier = mid when it lifts, else low.
    const ruleMTier: MatchTier = decision.lift ? 'mid' : 'low';
    const formula = Math.max(RANK[generated.today.tier], Math.min(RANK[ruleMTier], RANK.mid));
    assert.strictEqual(RANK[decision.final], formula);
    assert.ok(RANK[decision.final] >= RANK[generated.today.tier], 'never below today');
    assert.ok(RANK[decision.final] <= Math.max(RANK[generated.today.tier], RANK.mid), 'never high on its own');
    assert.deepStrictEqual(decision.today, generated.today, 'today is returned unchanged');
    if (decision.gate !== null && decision.gate !== 'name-weak') assert.strictEqual(decision.final, generated.today.tier, 'a failing gate equals today');
    if (decision.lift) {
      lifted++;
      assert.strictEqual(decision.gate, null);
      assert.ok(decision.case !== null);
    }
    assert.strictEqual(decision.nameOnly, decision.lift && !decision.placeAnchor);
  }
  assert.ok(lifted > 0, 'the generator reaches the lift');
});
