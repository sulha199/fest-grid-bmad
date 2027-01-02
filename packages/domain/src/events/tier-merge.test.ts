import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';
import { TIER_MERGE_CLASS_TOKENS, TIER_MERGE_CONTEST_WORDS, applyTierMerge, decideTierMerge, hasClosedClassToken, hasContestWord, splitUmbrella } from './tier-merge.js';
import { TIER_MERGE_CONDITIONS } from './match-types.js';

// Fictional fixtures only: placeholder names, places and prices.
interface Opts {
  mode?: string | null;
  audience?: string | null;
  start?: string;
  end?: string;
  place?: string;
  price?: string;
  stage?: string;
  tiers?: GeminiEventPayload['eventTiers'];
  extra?: Partial<GeminiEventPayload>;
}

function sched(o: Opts = {}, title = 'Race day'): GeminiSchedulePayload {
  return {
    isMainSchedule: true,
    stage: o.stage ?? 'event',
    eventStartDate: o.start ?? '2027-03-01',
    ...(o.end ? { eventEndDate: o.end } : {}),
    title,
    location: o.place ?? 'Park A',
    ...(o.price ? { ticketPrice: o.price } : {}),
  };
}

function ev(name: string, o: Opts = {}): GeminiEventPayload {
  return {
    eventName: name,
    types: ['COMPETITION'],
    categories: ['OTHER'],
    schedules: [sched(o)],
    confidenceScore: 0.9,
    description: `About ${name}`,
    ...(o.mode !== undefined ? { participationMode: o.mode as never } : {}),
    ...(o.audience !== undefined ? { registrationAudience: o.audience as never } : {}),
    ...(o.tiers ? { eventTiers: o.tiers } : {}),
    ...o.extra,
  };
}

test('the closed lists are pinned (Story 11.24 reads the condition names)', () => {
  assert.deepEqual([...TIER_MERGE_CONDITIONS], [
    'fewer_than_two_events',
    'no_shared_umbrella',
    'contest_word',
    'class_token',
    'main_dates',
    'place',
    'half_rule',
    'too_few_mergeable',
  ]);
  assert.deepEqual([...TIER_MERGE_CONTEST_WORDS], [
    'lomba', 'kompetisi', 'competition', 'contest', 'tournament', 'turnamen', 'championship', 'kejuaraan', 'cup', 'league',
  ]);
  assert.equal(TIER_MERGE_CLASS_TOKENS.length, 9);
});

test('hasClosedClassToken: a match and a near miss for every class', () => {
  const yes = [
    '3K', '5 km', '10.5K', '21,1 km', '2 miles', '1 mi', '3 kilometer', // distance
    '4 laps', '2 putaran', // laps
    'Half Marathon', 'marathon', // marathon
    'Gold', 'SILVER', 'bronze', 'platinum', 'premium', 'VIP', 'regular', 'basic', 'standard', 'Early Bird', 'presale', 'Paket Hemat', // package
    '3x3', '3 x 3', '2x3 m', '3x3m', // booth
    'Putra', 'putri', 'men', 'Women', 'male', 'female', 'pria', 'wanita', 'boys', 'girls', 'laki-laki', 'perempuan', // gender
    'U12', 'U-15', 'junior', 'Senior', 'kids', '7-12 tahun', '7 - 12 th', '8-10 yo', '6-9 years', // age
  ];
  for (const text of yes) assert.equal(hasClosedClassToken(text), true, text);
  const no = ['Menu', 'Womenswear', 'Fun Run', '5', '3 m', 'half', 'full', 'paket', 'Female1', 'umum 7-12', '12 menu', 'Skids', 'cupcake', 'Booth', 'x', '3x', ''];
  for (const text of no) assert.equal(hasClosedClassToken(text), false, text);
});

test('hasContestWord: whole word, case-insensitive, each of the ten; race is not one', () => {
  for (const word of TIER_MERGE_CONTEST_WORDS) {
    assert.equal(hasContestWord(`City ${word.toUpperCase()} 5K`), true, word);
    assert.equal(hasContestWord(`City ${word}`), true, word);
  }
  assert.equal(hasContestWord('Cupcake Day'), false);
  assert.equal(hasContestWord('Leagues of Friends'), false);
  assert.equal(hasContestWord('Super-Cup 2027'), true);
  assert.equal(hasContestWord('5K Race'), false);
  assert.equal(hasContestWord('Cup2'), false);
});

test('splitUmbrella: first separator wins; none or empty umbrella is null', () => {
  assert.deepEqual(splitUmbrella('City Run - 3K Fun Run'), { umbrella: 'City Run', variantPart: '3K Fun Run' });
  assert.deepEqual(splitUmbrella('City Run: 3K - Fun'), { umbrella: 'City Run', variantPart: '3K - Fun' });
  assert.deepEqual(splitUmbrella('City Run - 3K: Fun'), { umbrella: 'City Run', variantPart: '3K: Fun' });
  assert.deepEqual(splitUmbrella('  City Run  :  5K '), { umbrella: 'City Run', variantPart: '5K' });
  assert.equal(splitUmbrella('3K Fun Run'), null);
  assert.equal(splitUmbrella('City-Run - x') !== null, true);
  assert.equal(splitUmbrella(' - 3K'), null);
  assert.equal(splitUmbrella(': 3K'), null);
  assert.equal(splitUmbrella('Run-3K'), null);
});

// PRD example 1
test('PRD example 1: a 3K fun run (move) and a 5K race (compete) of one umbrella merge on exactly half', () => {
  const events = [ev('City Run - 3K Fun Run', { mode: 'move' }), ev('City Run - 5K Race', { mode: 'compete' })];
  const decision = decideTierMerge(events);
  assert.equal(decision.outcome, 'merge');
  assert.equal(decision.failed, null);
  assert.deepEqual(decision.half, { counted: 1, total: 2 });
  assert.equal(decision.mergingGroups, 1);
  assert.equal(decision.mergedEvents, 2);
  const merged = applyTierMerge(events, decision);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].eventName, 'City Run');
  assert.deepEqual(merged[0].eventTiers?.map((t) => t.label), ['3K Fun Run', '5K Race']);
  assert.equal(merged[0].schedules.length, 2);
});

test('PRD example 1 pinned (gate item 4): the same two names without an umbrella do not merge', () => {
  const decision = decideTierMerge([ev('3K Fun Run', { mode: 'move' }), ev('5K Race', { mode: 'compete' })]);
  assert.equal(decision.outcome, 'no_merge');
  assert.equal(decision.failed, 'no_shared_umbrella');
});

// PRD example 2
test('PRD example 2: three move events and one compete event of one umbrella become one event with four tiers', () => {
  const events = [
    ev('Ride 2027 - 20 km', { mode: 'move' }),
    ev('Ride 2027 - 40 km', { mode: 'move' }),
    ev('Ride 2027 - 60 km', { mode: 'move' }),
    ev('Ride 2027 - 100 km Race', { mode: 'compete' }),
  ];
  const decision = decideTierMerge(events);
  assert.equal(decision.outcome, 'merge');
  const merged = applyTierMerge(events, decision);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].eventTiers?.length, 4);
  assert.equal(merged[0].participationMode, 'move');
});

// PRD example 3
test('PRD example 3: one fun run in three cities on one day stays three events (place)', () => {
  const events = [
    ev('Fun Run - 5K City A', { mode: 'move', place: 'Stadium A' }),
    ev('Fun Run - 5K City B', { mode: 'move', place: 'Stadium B' }),
    ev('Fun Run - 5K City C', { mode: 'move', place: 'Stadium C' }),
  ];
  const decision = decideTierMerge(events);
  assert.equal(decision.outcome, 'no_merge');
  assert.equal(decision.failed, 'place');
  assert.deepEqual(applyTierMerge(events, decision), events);
});

test('PRD example: a tournament post with gender classes and a contest word stays separate; classes inside a move run merge', () => {
  const tournament = [
    ev('Cup 2027 - Putra', { mode: 'compete' }),
    ev('Cup 2027 - Putri', { mode: 'compete' }),
  ];
  const t = decideTierMerge(tournament);
  assert.equal(t.outcome, 'no_merge');
  assert.equal(t.failed, 'contest_word');
  const run = [ev('Kids Day Run - Putra', { mode: 'move' }), ev('Kids Day Run - Putri', { mode: 'move' })];
  assert.equal(decideTierMerge(run).outcome, 'merge');
  const age = [ev('Kids Day Run - U12', { mode: 'move' }), ev('Kids Day Run - 7-12 tahun', { mode: 'move' })];
  assert.equal(decideTierMerge(age).outcome, 'merge');
});

test('every condition fails alone, in the stated order', () => {
  const failed = (events: GeminiEventPayload[], ctx = {}) => decideTierMerge(events, ctx).failed;
  assert.equal(failed([ev('City Run - 5K', { mode: 'move' })]), 'fewer_than_two_events');
  assert.equal(failed([]), 'fewer_than_two_events');
  assert.equal(failed([ev('A Run - 5K', { mode: 'move' }), ev('B Run - 5K', { mode: 'move' })]), 'no_shared_umbrella');
  assert.equal(failed([ev('City Run - 5K Contest', { mode: 'move' }), ev('City Run - 10K', { mode: 'move' })]), 'contest_word');
  assert.equal(failed([ev('City Run - Fun', { mode: 'move' }), ev('City Run - 10K', { mode: 'move' })]), 'class_token');
  assert.equal(failed([ev('City Run - 5K', { mode: 'move', start: '2027-03-02' }), ev('City Run - 10K', { mode: 'move' })]), 'main_dates');
  assert.equal(failed([ev('City Run - 5K', { mode: 'move', place: 'Park B' }), ev('City Run - 10K', { mode: 'move' })]), 'place');
  assert.equal(
    failed([ev('City Run - 5K', { mode: 'move' }), ev('City Run - 10K', { mode: 'enjoy' }), ev('City Run - 15K', { mode: 'enjoy' }), ev('City Run - 21K', { mode: 'enjoy' })]),
    'half_rule',
  );
  assert.equal(failed([ev('City Run - 5K', { mode: 'move' }), ev('City Run - Elite', { mode: 'compete' }), ev('Other - 3K', { mode: 'move' })]), 'too_few_mergeable');
  assert.equal(failed([ev('City Run - 5K', { mode: 'compete' }), ev('City Run - 10K', { mode: 'compete' })]), 'half_rule');
  assert.equal(failed([ev('City Run - 5K', { mode: 'enjoy' }), ev('City Run - 10K', { mode: 'enjoy' }), ev('X - 5K', { mode: 'move' }), ev('Y - 5K', { mode: 'move' }), ev('Z - 5K', { mode: 'move' }), ev('W - 5K', { mode: 'move' })]), 'too_few_mergeable');
});

test('half rule: a tie merges, one below fails, enjoy/learn/other/no mode never merge and never block', () => {
  const base = [ev('Run - 5K', { mode: 'move' }), ev('Run - 10K', { mode: 'move' })];
  assert.equal(decideTierMerge([...base, ev('Run - Talk', { mode: 'enjoy' }), ev('Run - Class', { mode: 'learn' })]).outcome, 'merge');
  assert.equal(decideTierMerge([...base, ev('Run - Talk', { mode: 'enjoy' }), ev('Run - Class', { mode: 'learn' }), ev('Run - Misc', { mode: 'other' })]).outcome, 'no_merge');
  const nomode = decideTierMerge([...base, ev('Run - Misc'), ev('Run - Misc2', { mode: null })]);
  assert.equal(nomode.outcome, 'merge');
  assert.equal(nomode.mergedEvents, 2);
  const merged = applyTierMerge([...base, ev('Run - Talk', { mode: 'enjoy' })], decideTierMerge([...base, ev('Run - Talk', { mode: 'enjoy' })]));
  assert.equal(merged.length, 2);
  assert.equal(merged[1].eventName, 'Run - Talk');
});

test('a contest-word event never joins but counts in the half total (it tips the half rule)', () => {
  const passing = [ev('Run - 5K', { mode: 'move' }), ev('Run - 10K', { mode: 'move' }), ev('Run - Cup 5K', { mode: 'compete' })];
  const d = decideTierMerge(passing);
  assert.equal(d.outcome, 'merge');
  assert.deepEqual(d.groups[0].mergedIndexes, [0, 1]);
  const tipped = [...passing, ev('Side - Cup', { mode: 'compete' }), ev('Side2 - Cup', { mode: 'compete' })];
  const t = decideTierMerge(tipped);
  assert.equal(t.outcome, 'no_merge');
  assert.equal(t.failed, 'half_rule');
  assert.equal(hasContestWord('5K Race'), false);
});

test('compete joiner: passes with token, dates, place; fails without any of them and does not block', () => {
  const core = [ev('Run - 5K', { mode: 'move' }), ev('Run - 10K', { mode: 'move' })];
  const ok = decideTierMerge([...core, ev('Run - 21K Race', { mode: 'compete' })]);
  assert.deepEqual(ok.groups[0].mergedIndexes, [0, 1, 2]);
  for (const bad of [ev('Run - Elite Race', { mode: 'compete' }), ev('Run - 21K', { mode: 'compete', start: '2027-04-01' }), ev('Run - 21K', { mode: 'compete', place: 'Elsewhere' })]) {
    const d = decideTierMerge([...core, bad]);
    assert.equal(d.outcome, 'merge');
    assert.deepEqual(d.groups[0].mergedIndexes, [0, 1]);
  }
});

test('vendor and sponsor count as spend; MIXED converts nothing', () => {
  const events = [
    ev('Bazaar - Booth 3x3', { mode: 'enjoy', audience: 'VENDOR' }),
    ev('Bazaar - Booth 3x6', { mode: 'enjoy', audience: 'VENDOR' }),
    ev('Bazaar - Gold', { mode: 'enjoy', audience: 'SPONSOR' }),
    ev('Bazaar - Visit', { mode: 'enjoy', audience: 'PUBLIC' }),
  ];
  const d = decideTierMerge(events);
  assert.equal(d.outcome, 'merge');
  assert.deepEqual(d.half, { counted: 3, total: 4 });
  const merged = applyTierMerge(events, d);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].registrationAudience, 'VENDOR');
  assert.deepEqual(merged[0].eventTiers?.map((t) => t.audience), ['VENDOR', 'VENDOR', 'SPONSOR']);
  const mixed = decideTierMerge([ev('Fair - 5K', { mode: 'enjoy', audience: 'MIXED' }), ev('Fair - 10K', { mode: 'enjoy', audience: 'MIXED' })]);
  assert.equal(mixed.outcome, 'no_merge');
  assert.equal(mixed.failed, 'half_rule');
  const mixedMove = decideTierMerge([ev('Fair - 5K', { mode: 'move', audience: 'MIXED' }), ev('Fair - 10K', { mode: 'move', audience: 'MIXED' })]);
  assert.equal(mixedMove.outcome, 'merge');
});

test('an all-vendor post merges into one vendor-only event and the public event keeps a public audience', () => {
  const allVendor = [ev('Expo - Booth 3x3', { audience: 'VENDOR' }), ev('Expo - Booth 3x6', { audience: 'VENDOR' })];
  const merged = applyTierMerge(allVendor, decideTierMerge(allVendor));
  assert.equal(merged.length, 1);
  assert.equal(merged[0].registrationAudience, 'VENDOR');
  assert.equal(merged[0].participationMode, undefined);
  const mixedPost = [ev('Expo - Booth 3x3', { audience: 'VENDOR', mode: 'enjoy' }), ev('Expo - Visit 5K', { audience: 'PUBLIC', mode: 'move' })];
  const out = applyTierMerge(mixedPost, decideTierMerge(mixedPost));
  assert.equal(out[0].registrationAudience, 'PUBLIC');
  assert.equal(out[0].description, 'About Expo - Visit 5K');
});

test('main dates: the main row comes from computeDisplayFlags; end absent equals start; different ends fail', () => {
  const withRegistration: GeminiEventPayload = {
    ...ev('Run - 5K', { mode: 'move' }),
    schedules: [sched({ stage: 'registration', start: '2027-01-01' }, 'Registration'), sched({ start: '2027-03-01' })],
  };
  const same = decideTierMerge([withRegistration, ev('Run - 10K', { mode: 'move', start: '2027-03-01', end: '2027-03-01' })]);
  assert.equal(same.outcome, 'merge');
  const differentEnd = decideTierMerge([ev('Run - 5K', { mode: 'move', end: '2027-03-02' }), ev('Run - 10K', { mode: 'move' })]);
  assert.equal(differentEnd.failed, 'main_dates');
  const unstaged: GeminiEventPayload = { ...ev('Run - 5K', { mode: 'move' }), schedules: [{ ...sched(), stage: undefined, title: 'Race day' }] };
  assert.equal(decideTierMerge([unstaged, ev('Run - 10K', { mode: 'move' })]).outcome, 'merge');
});

test('Story 11.34: a month row never becomes the main row when a day row of that month exists (the carried precision reaches rule 0)', () => {
  const monthAndDay: GeminiEventPayload = {
    ...ev('Run - 5K', { mode: 'move' }),
    schedules: [
      { ...sched({ start: '2027-05-01', end: '2027-05-31' }, 'May'), datePrecision: 'month' },
      sched({ start: '2027-05-12' }, 'Race day'),
    ],
  };
  const dayOnly = ev('Run - 10K', { mode: 'move', start: '2027-05-12' });
  assert.equal(decideTierMerge([monthAndDay, dayOnly]).outcome, 'merge');
  const withoutPrecision: GeminiEventPayload = { ...monthAndDay, schedules: monthAndDay.schedules.map((s) => ({ ...s, datePrecision: null })) };
  assert.equal(decideTierMerge([withoutPrecision, dayOnly]).failed, 'main_dates', 'without the precision the month row is the first main row');
});

test('place: normalised text, geocoded keys win, a missing or empty place blocks', () => {
  const text = decideTierMerge([ev('Run - 5K', { mode: 'move', place: '  Park   A ' }), ev('Run - 10K', { mode: 'move', place: 'park a' })]);
  assert.equal(text.outcome, 'merge');
  const events = [ev('Run - 5K', { mode: 'move', place: 'Park A' }), ev('Run - 10K', { mode: 'move', place: 'Park B' })];
  assert.equal(decideTierMerge(events, { geocodedPlaceKeys: ['g1', 'g1'] }).outcome, 'merge');
  assert.equal(decideTierMerge(events, { geocodedPlaceKeys: ['g1', 'g2'] }).failed, 'place');
  assert.equal(decideTierMerge(events, { geocodedPlaceKeys: ['g1', null] }).failed, 'place');
  assert.equal(decideTierMerge(events, { geocodedPlaceKeys: ['g1'] }).failed, 'place');
  assert.equal(decideTierMerge(events, { geocodedPlaceKeys: [null, ''] }).failed, 'place');
  const noPlace = (): GeminiEventPayload => {
    const event = ev('Run - 5K', { mode: 'move' });
    delete event.schedules[0].location;
    return event;
  };
  assert.equal(decideTierMerge([noPlace(), { ...noPlace(), eventName: 'Run - 10K' }]).failed, 'place');
  const fallback = noPlace();
  fallback.location = 'Park Z';
  const other = { ...noPlace(), eventName: 'Run - 10K', location: ' park z' };
  assert.equal(decideTierMerge([fallback, other]).outcome, 'merge');
});

test('two groups in one post decide independently; the first failing group is reported when all fail', () => {
  const events = [
    ev('Run A - 5K', { mode: 'move' }),
    ev('Run A - 10K', { mode: 'move' }),
    ev('Run B - 5K', { mode: 'move', place: 'Park B' }),
    ev('Run B - 10K', { mode: 'move', place: 'Park C' }),
    ev('Solo - 5K', { mode: 'move' }),
  ];
  const d = decideTierMerge(events);
  assert.equal(d.outcome, 'merge');
  assert.equal(d.mergingGroups, 1);
  assert.deepEqual(d.groups.map((g) => g.failed), [null, 'place']);
  assert.equal(applyTierMerge(events, d).length, 4);
  const both = [
    ev('Run A - Fun', { mode: 'move' }), ev('Run A - 10K', { mode: 'move' }),
    ev('Run B - 5K', { mode: 'move', place: 'Park B' }), ev('Run B - 10K', { mode: 'move', place: 'Park C' }),
  ];
  const all = decideTierMerge(both);
  assert.equal(all.outcome, 'no_merge');
  assert.equal(all.failed, 'class_token');
  const two = [
    ev('Run A - 5K', { mode: 'move' }), ev('Run A - 10K', { mode: 'move' }),
    ev('Run B - 5K', { mode: 'move' }), ev('Run B - 10K', { mode: 'move' }),
  ];
  const merged = applyTierMerge(two, decideTierMerge(two));
  assert.deepEqual(merged.map((e) => e.eventName), ['Run A', 'Run B']);
});

test('mode counts list only the modes that occur, in a fixed order', () => {
  const d = decideTierMerge([
    ev('A - 5K', { mode: 'move' }), ev('A - 6K', { mode: 'compete' }), ev('B - x', { mode: 'enjoy' }), ev('C - x', { mode: 'learn' }),
    ev('D - x', { mode: 'other' }), ev('E - x', { audience: 'SPONSOR' }), ev('F - x'),
  ]);
  assert.deepEqual(d.modeCounts, [
    { mode: 'compete', count: 1 }, { mode: 'move', count: 1 }, { mode: 'enjoy', count: 1 }, { mode: 'learn', count: 1 },
    { mode: 'spend', count: 1 }, { mode: 'other', count: 1 }, { mode: 'none', count: 1 },
  ]);
});

test('applyTierMerge: schedules kept in member order, base event fields, majority mode, tie goes to move', () => {
  const a = ev('Run - 5K', { mode: 'compete', start: '2027-03-01' });
  const b = ev('Run - 10K', { mode: 'compete', start: '2027-03-01' });
  const c = ev('Run - 21K', { mode: 'move', start: '2027-03-01' });
  a.schedules.push(sched({ start: '2027-03-01' }, 'Second row'));
  const vendorPackage = ev('Run - Booth 3x3', { mode: 'compete', audience: 'VENDOR' });
  const events = [a, b, c, vendorPackage];
  const d = decideTierMerge(events);
  assert.equal(d.outcome, 'merge');
  const out = applyTierMerge(events, d);
  assert.equal(out[0].participationMode, 'compete');
  assert.equal(out[0].schedules.length, 5);
  assert.equal(out[0].registrationAudience, undefined);
  assert.equal(out[0].schedules[1].title, 'Second row');
  const tie = [ev('Run - 5K', { mode: 'move' }), ev('Run - 10K', { mode: 'compete' })];
  assert.equal(applyTierMerge(tie, decideTierMerge(tie))[0].participationMode, 'move');
  // A real tie between two modes that are not the first-listed one: spend listed first, move second, the tie still goes to move.
  const tieSpendMove = [ev('Run - Booth 3x3', { mode: 'spend' }), ev('Run - 5K', { mode: 'move' })];
  const tieDecision = decideTierMerge(tieSpendMove);
  assert.equal(tieDecision.outcome, 'merge');
  assert.equal(applyTierMerge(tieSpendMove, tieDecision)[0].participationMode, 'move');
});

test('applyTierMerge: tier price from the own option, from ticketPrice, or none; lowConfidence cases', () => {
  const own = ev('Run - 5K', {
    mode: 'move',
    tiers: [
      { label: 'Early', kind: 'VARIANT', audience: 'PUBLIC', price: 150000, lowConfidence: true },
      { label: 'Late', kind: 'VARIANT', audience: 'PUBLIC', price: 200000, lowConfidence: false },
      { label: 'Vendor', kind: 'VARIANT', audience: 'VENDOR', price: 1000, lowConfidence: false },
    ],
  });
  const ticket = ev('Run - 10K', { mode: 'move', price: 'Rp 250.000' });
  ticket.schedules.push({ ...sched({ price: 'Rp 300.000' }), ticketPrice: 'Rp 300.000' });
  ticket.schedules.push({ ...sched({ price: 'Gratis' }), ticketPrice: 'Gratis' });
  ticket.schedules.push({ ...sched(), ticketPrice: 'soon' });
  const unpriced = ev('Run - 15K', { mode: 'move' });
  const stated = ev('Run - 21K', { mode: 'move', price: 'Rp 100.000' });
  const events = [own, ticket, unpriced, stated];
  const d = decideTierMerge(events);
  const [merged] = applyTierMerge(events, d, { caption: 'Harga 250.000 dan 100.000' });
  const tiers = merged.eventTiers!;
  assert.deepEqual([tiers[0].price, tiers[0].lowConfidence], [150000, true]);
  assert.deepEqual([tiers[1].price, tiers[1].lowConfidence], [250000, false]);
  assert.deepEqual([tiers[2].price, tiers[2].lowConfidence], [undefined, false]);
  assert.deepEqual([tiers[3].price, tiers[3].lowConfidence], [100000, false]);
  const [noCaption] = applyTierMerge(events, d, {});
  assert.equal(noCaption.eventTiers![1].lowConfidence, true);
  for (const tier of tiers) {
    assert.equal(tier.kind, 'VARIANT');
    assert.ok(tier.label.length > 0 && tier.label.length <= 80);
  }
});

test('applyTierMerge: a long variant label is cut and the input is never mutated', () => {
  const long = 'x'.repeat(200);
  const events = [ev(`Run - 5K ${long}`, { mode: 'move' }), ev('Run - 10K', { mode: 'move' })];
  const snapshot = JSON.stringify(events);
  const d = decideTierMerge(events);
  const decisionSnapshot = JSON.stringify(d);
  const out = applyTierMerge(events, d);
  assert.equal(out[0].eventTiers![0].label.length, 80);
  assert.equal(JSON.stringify(events), snapshot);
  assert.equal(JSON.stringify(d), decisionSnapshot);
  assert.notEqual(out, events);
});

test('unhappy path: missing schedules, empty name, null mode, unreadable price never throw and never merge', () => {
  const broken = [
    { eventName: '', confidenceScore: 1 } as unknown as GeminiEventPayload,
    { eventName: 42, schedules: 'x', types: 'y', confidenceScore: 1 } as unknown as GeminiEventPayload,
    { ...ev('Run - 5K', { mode: null }), schedules: [{ ...sched(), eventStartDate: '' }] },
    { ...ev('Run - 10K', { mode: 'move' }), schedules: [{ ...sched(), ticketPrice: '???' }] },
  ];
  const d = decideTierMerge(broken);
  assert.equal(d.outcome, 'no_merge');
  assert.deepEqual(applyTierMerge(broken, d), broken);
  const bare = { isMainSchedule: true } as unknown as GeminiSchedulePayload;
  assert.equal(decideTierMerge([{ ...ev('Run - 5K', { mode: 'move' }), schedules: [bare] }, ev('Run - 10K', { mode: 'move' })]).failed, 'main_dates');
  const noSchedules = [
    { ...ev('Run - 5K', { mode: 'move' }), schedules: undefined as never },
    { ...ev('Run - 10K', { mode: 'move' }), schedules: undefined as never, types: undefined as never },
  ];
  assert.equal(decideTierMerge(noSchedules).failed, 'main_dates');
  const forced = applyTierMerge(
    [ev('Run - 5K', { mode: 'move' }), { ...ev('Run - 10K', { mode: 'move' }), schedules: undefined as never, eventTiers: 'x' as never }],
    { ...d, outcome: 'merge', groups: [{ umbrella: 'Run', memberIndexes: [0, 1], mergedIndexes: [0, 1], outcome: 'merge', failed: null }] },
  );
  assert.equal(forced.length, 1);
  assert.equal(forced[0].schedules.length, 1);
});
