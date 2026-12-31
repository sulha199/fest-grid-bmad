import { test } from 'node:test';
import assert from 'node:assert';
import { activityWindowContains, dateRangeGapDays, isSettledCountry, parseUmbrellaTitle, planGroupAssignment, seriesRollGapDays } from './event-group-detectors.js';
import { EVENT_GROUP_DAILY_CAP, EVENT_GROUP_DETECTION_STATES, EVENT_GROUP_KINDS, EVENT_GROUP_NAME_MAX_LENGTH, EVENT_GROUP_REVIEW_SOURCES, EVENT_GROUP_SOURCES, EVENT_GROUP_STATUSES, createdAfterSwitch, groupNeedsReview, normalizeEventGroupName, parseDetectorSwitch } from './event-group-config.js';
import type { EventGroupDetectorInstants, GroupCandidate, GroupEventFacts } from './event-group-types.js';
import { buildSeriesKey } from './series-key.js';

const T0 = new Date('2026-01-01T00:00:00Z');
const ALL_ON: EventGroupDetectorInstants = { activity: T0, programmeTitle: T0, seriesSameAccount: T0, seriesCrossAccount: T0 };
const ALL_OFF: EventGroupDetectorInstants = { activity: null, programmeTitle: null, seriesSameAccount: null, seriesCrossAccount: null };

let seq = 0;
function facts(over: Partial<GroupEventFacts> = {}): GroupEventFacts {
  seq += 1;
  const eventName = over.eventName ?? 'Rama Run';
  return {
    id: `e${String(seq).padStart(3, '0')}`,
    accountId: 'acc-1',
    eventName,
    coreEventName: eventName,
    seriesKey: buildSeriesKey(eventName),
    activityType: 'NONE',
    organizerName: null,
    detailLevel: 'full',
    createdAt: '2026-02-01T00:00:00Z',
    firstDate: '2026-06-10',
    lastDate: '2026-06-10',
    placeText: 'Stadion Rama',
    locationResolution: 'kw1',
    countryCode: 'ID',
    ...over,
  };
}
function cand(over: Partial<GroupCandidate> = {}): GroupCandidate {
  return { ...facts(over), detectionState: null, group: null, activityGroupId: null, similarity: null, ...over };
}

test('constants and closed lists', () => {
  assert.deepStrictEqual([...EVENT_GROUP_KINDS], ['SERIES', 'PROGRAMME', 'ACTIVITY']);
  assert.deepStrictEqual([...EVENT_GROUP_STATUSES], ['ACTIVE', 'DISSOLVED']);
  assert.deepStrictEqual([...EVENT_GROUP_DETECTION_STATES], ['EVALUATED', 'DETACHED']);
  assert.strictEqual(EVENT_GROUP_SOURCES.length, 5);
  assert.strictEqual(EVENT_GROUP_DAILY_CAP, 20);
});

test('normalizeEventGroupName trims and refuses a blank, null or over-long name', () => {
  assert.strictEqual(normalizeEventGroupName('  Run Series  '), 'Run Series');
  assert.strictEqual(normalizeEventGroupName('   '), null);
  assert.strictEqual(normalizeEventGroupName(null), null);
  assert.strictEqual(normalizeEventGroupName(undefined), null);
  assert.strictEqual(normalizeEventGroupName('x'.repeat(EVENT_GROUP_NAME_MAX_LENGTH)), 'x'.repeat(EVENT_GROUP_NAME_MAX_LENGTH));
  assert.strictEqual(normalizeEventGroupName('x'.repeat(EVENT_GROUP_NAME_MAX_LENGTH + 1)), null);
});

test('the review source list is the one groupNeedsReview reads', () => {
  assert.deepStrictEqual([...EVENT_GROUP_REVIEW_SOURCES], ['SERIES_CROSS_ACCOUNT', 'SERIES_CONTAINMENT']);
});

test('groupNeedsReview is true for the two less certain sources only', () => {
  assert.strictEqual(groupNeedsReview('SERIES_CROSS_ACCOUNT'), true);
  assert.strictEqual(groupNeedsReview('SERIES_CONTAINMENT'), true);
  for (const source of ['SERIES_EXACT', 'PROGRAMME_TITLE', 'ACTIVITY_TYPE', 'SPLIT']) assert.strictEqual(groupNeedsReview(source), false, source);
});

test('parseDetectorSwitch: a valid instant is on, everything else is off', () => {
  assert.strictEqual(parseDetectorSwitch('2026-12-30T08:00:00Z')?.toISOString(), '2026-12-30T08:00:00.000Z');
  assert.strictEqual(parseDetectorSwitch(' 2026-12-30T08:00Z ')?.toISOString(), '2026-12-30T08:00:00.000Z');
  assert.strictEqual(parseDetectorSwitch('2026-12-30T15:00:00.5+07:00')?.toISOString(), '2026-12-30T08:00:00.500Z');
  assert.strictEqual(parseDetectorSwitch('2026-12-30T23:59:59Z')?.toISOString(), '2026-12-30T23:59:59.000Z');
  assert.strictEqual(parseDetectorSwitch('2026-12-30T00:00:00-23:59')?.toISOString(), '2026-12-30T23:59:00.000Z');
  for (const bad of [undefined, null, '', '   ', 'true', 'garbage', '2026-12-30', '2026-12-30T08:00:00', '2026-02-30T00:00:00Z']) {
    assert.strictEqual(parseDetectorSwitch(bad), null, String(bad));
  }
});

test('parseDetectorSwitch: an hour, minute, second, month or zone offset out of range is off, never rolled over to another instant', () => {
  for (const bad of [
    '2026-12-30T24:00:00Z',
    '2026-12-30T24:00Z',
    '2026-12-30T08:60:00Z',
    '2026-12-30T08:00:60Z',
    '2026-13-01T08:00:00Z',
    '2026-00-10T08:00:00Z',
    '2026-12-30T08:00:00+24:00',
    '2026-12-30T08:00:00+07:60',
  ]) {
    assert.strictEqual(parseDetectorSwitch(bad), null, bad);
  }
});

test('createdAfterSwitch: on from the instant, off when null', () => {
  assert.strictEqual(createdAfterSwitch('2026-01-01T00:00:00Z', T0), true);
  assert.strictEqual(createdAfterSwitch('2026-01-01T00:00:01Z', T0), true);
  assert.strictEqual(createdAfterSwitch('2025-12-31T23:59:59Z', T0), false);
  assert.strictEqual(createdAfterSwitch('2026-02-01T00:00:00Z', null), false);
});

test('parseUmbrellaTitle', () => {
  assert.strictEqual(parseUmbrellaTitle('Rama Mall Fest – Kids Run'), 'Rama Mall Fest');
  assert.strictEqual(parseUmbrellaTitle('Rama  Mall Fest - Food Bazaar'), 'Rama Mall Fest');
  assert.strictEqual(parseUmbrellaTitle('Rama Mall Fest — Kids Run – Day 2'), 'Rama Mall Fest');
  assert.strictEqual(parseUmbrellaTitle('Rama Fest – Kids Run'), 'Rama Fest');
  assert.strictEqual(parseUmbrellaTitle('Fest – Kids Run'), null, 'one-word umbrella');
  assert.strictEqual(parseUmbrellaTitle('Rama Mall Fest Kids Run'), null, 'no dash');
  assert.strictEqual(parseUmbrellaTitle('Rama Mall-Fest Kids Run'), null, 'a hyphen without spaces is not the pattern');
  assert.strictEqual(parseUmbrellaTitle('Rama Mall Fest – '), null, 'nothing after the dash');
});

test('isSettledCountry covers every location_resolution value', () => {
  for (const resolution of ['kw1', 'kw2', 'fb1', 'fb2', 'none', 'skipped', null, undefined]) {
    assert.strictEqual(isSettledCountry({ locationResolution: resolution, countryCode: 'ID' }), true, String(resolution));
  }
  for (const resolution of ['online', 'account_default']) {
    assert.strictEqual(isSettledCountry({ locationResolution: resolution, countryCode: 'ID' }), false, resolution);
  }
  for (const code of [null, undefined, '', '  ']) assert.strictEqual(isSettledCountry({ locationResolution: 'kw1', countryCode: code }), false);
});

test('activityWindowContains: 28 days before the first day up to the last day', () => {
  const main = { mainFirstDate: '2026-06-10', mainLastDate: '2026-06-12' };
  assert.strictEqual(activityWindowContains({ ...main, date: '2026-05-13' }), true, '28 days before');
  assert.strictEqual(activityWindowContains({ ...main, date: '2026-05-12' }), false, '29 days before');
  assert.strictEqual(activityWindowContains({ ...main, date: '2026-06-12' }), true, 'the last day');
  assert.strictEqual(activityWindowContains({ ...main, date: '2026-06-13' }), false, 'the day after');
  assert.strictEqual(activityWindowContains({ ...main, date: '2026-06-10' }), true);
});

test('seriesRollGapDays and dateRangeGapDays', () => {
  assert.strictEqual(seriesRollGapDays(true), 120);
  assert.strictEqual(seriesRollGapDays(false), 30);
  const a = { start: '2026-06-10', end: '2026-06-12' };
  assert.strictEqual(dateRangeGapDays(a, { start: '2026-06-11', end: '2026-06-20' }), 0, 'overlap');
  assert.strictEqual(dateRangeGapDays(a, { start: '2026-06-12', end: '2026-06-20' }), 0, 'touch');
  assert.strictEqual(dateRangeGapDays(a, { start: '2026-06-15', end: '2026-06-20' }), 3, 'b after a');
  assert.strictEqual(dateRangeGapDays({ start: '2026-06-15', end: '2026-06-20' }, a), 3, 'b before a');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// planGroupAssignment
// ---------------------------------------------------------------------------------------------------------------------------------

test('eligibility: a stub, no day row and an unsettled country are never grouped', () => {
  const other = cand({ eventName: 'Rama Run', firstDate: '2026-07-10' });
  assert.deepStrictEqual(planGroupAssignment(facts({ detailLevel: 'stub' }), [other], ALL_ON), { action: 'none', reason: 'stub' });
  assert.deepStrictEqual(planGroupAssignment(facts({ firstDate: null }), [other], ALL_ON), { action: 'none', reason: 'no-day-schedule' });
  assert.deepStrictEqual(planGroupAssignment(facts({ locationResolution: 'online' }), [other], ALL_ON), { action: 'none', reason: 'unsettled-country' });
  assert.deepStrictEqual(planGroupAssignment(facts({ countryCode: null }), [other], ALL_ON), { action: 'none', reason: 'unsettled-country' });
});

test('all switches off: nothing is grouped', () => {
  const other = cand({ eventName: 'Rama Run', firstDate: '2026-07-10' });
  assert.deepStrictEqual(planGroupAssignment(facts(), [other], ALL_OFF), { action: 'none', reason: 'detector-off' });
});

test('candidates that are stubs, undated, in another country or the event itself never link', () => {
  const event = facts({ eventName: 'Rama Run' });
  const bad = [
    cand({ eventName: 'Rama Run', firstDate: '2026-07-10', detailLevel: 'stub' }),
    cand({ eventName: 'Rama Run', firstDate: null }),
    cand({ eventName: 'Rama Run', firstDate: '2026-07-10', countryCode: 'MY' }),
    cand({ eventName: 'Rama Run', firstDate: '2026-07-10', locationResolution: 'online' }),
    { ...cand({ eventName: 'Rama Run', firstDate: '2026-07-10' }), id: event.id },
  ];
  assert.deepStrictEqual(planGroupAssignment(event, bad, ALL_ON), { action: 'none', reason: 'no-link' });
});

test('country codes compare case-insensitively', () => {
  const event = facts({ eventName: 'Rama Run', countryCode: 'id' });
  const other = cand({ eventName: 'Rama Run', firstDate: '2026-07-10', countryCode: 'ID' });
  assert.strictEqual(planGroupAssignment(event, [other], ALL_ON).action, 'create');
});

// --- ACTIVITY ---

test('ACTIVITY: an activity event joins the main event of the same account inside the window', () => {
  const main = cand({ eventName: 'Rama Marathon 2026', firstDate: '2026-06-14', lastDate: '2026-06-14', coreEventName: 'Rama Marathon' });
  const pickup = facts({ eventName: 'Rama Marathon Race Pack', coreEventName: 'Rama Marathon', seriesKey: 'rama marathon', activityType: 'RACE_PACK_COLLECTION', firstDate: '2026-06-12', lastDate: '2026-06-12' });
  const plan = planGroupAssignment(pickup, [main], ALL_ON);
  assert.deepStrictEqual(plan, {
    action: 'create',
    kind: 'ACTIVITY',
    source: 'ACTIVITY_TYPE',
    confidence: 1,
    name: 'Rama Marathon',
    anchorEventId: main.id,
    memberEventIds: [pickup.id],
  });
});

test('ACTIVITY: the anchor may be older than the switch, the activity event may not', () => {
  const oldMain = cand({ eventName: 'Rama Marathon', firstDate: '2026-06-14', lastDate: '2026-06-14', createdAt: '2025-01-01T00:00:00Z' });
  const pickup = facts({ eventName: 'Rama Marathon', activityType: 'AWARDING', firstDate: '2026-06-14', lastDate: '2026-06-14' });
  assert.strictEqual(planGroupAssignment(pickup, [oldMain], ALL_ON).action, 'create');
  const oldPickup = { ...pickup, createdAt: '2025-12-31T00:00:00Z' };
  assert.deepStrictEqual(planGroupAssignment(oldPickup, [oldMain], ALL_ON), { action: 'none', reason: 'detector-off' });
  assert.deepStrictEqual(planGroupAssignment(pickup, [oldMain], { ...ALL_ON, activity: null }), { action: 'none', reason: 'detector-off' });
});

test('ACTIVITY: an existing activity group of the main event is joined; the nearest first day wins; ties go to the lower id', () => {
  const near = { ...cand({ eventName: 'Rama Marathon', firstDate: '2026-06-14', lastDate: '2026-06-14' }), id: 'b' };
  const far = { ...cand({ eventName: 'Rama Marathon', firstDate: '2026-06-20', lastDate: '2026-06-20' }), id: 'a', activityGroupId: 'g-far' };
  const tie = { ...cand({ eventName: 'Rama Marathon', firstDate: '2026-06-14', lastDate: '2026-06-14' }), id: 'a2', activityGroupId: 'g-tie' };
  const pickup = facts({ eventName: 'Rama Marathon', activityType: 'REGISTRATION', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  assert.deepStrictEqual(planGroupAssignment(pickup, [far, near, tie], ALL_ON), { action: 'attach', groupId: 'g-tie', source: 'ACTIVITY_TYPE' });
});

test('ACTIVITY: no main event means no group, and no other detector runs for an activity event', () => {
  const pickup = facts({ eventName: 'Rama Marathon', activityType: 'REGISTRATION', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  const wrongAccount = cand({ eventName: 'Rama Marathon', accountId: 'acc-2', firstDate: '2026-06-14' });
  const notMain = cand({ eventName: 'Rama Marathon', firstDate: '2026-06-14', activityType: 'AWARDING' });
  const unrelated = cand({ eventName: 'Sinta Concert', firstDate: '2026-06-14' });
  const outside = cand({ eventName: 'Rama Marathon', firstDate: '2026-05-01', lastDate: '2026-05-01' });
  const nullType = cand({ eventName: 'Rama Marathon', firstDate: '2026-06-14', activityType: null });
  assert.deepStrictEqual(planGroupAssignment(pickup, [wrongAccount, notMain, unrelated, outside], ALL_ON), { action: 'none', reason: 'no-main-event' });
  assert.strictEqual(planGroupAssignment(pickup, [nullType], ALL_ON).action, 'create', 'a null type is a main event too');
  const noAccount = { ...pickup, accountId: null };
  assert.deepStrictEqual(planGroupAssignment(noAccount, [{ ...nullType, accountId: null }], ALL_ON), { action: 'none', reason: 'no-main-event' });
});

test('ACTIVITY: a multi-day main event uses its last day, and a longer name than 120 characters is cut', () => {
  const longName = 'Rama '.repeat(40).trim();
  const main = cand({ eventName: longName, coreEventName: null, firstDate: '2026-06-14', lastDate: null });
  const pickup = facts({ eventName: longName, activityType: 'OTHER', firstDate: '2026-06-14', lastDate: '2026-06-14' });
  const plan = planGroupAssignment(pickup, [main], ALL_ON);
  assert.strictEqual(plan.action, 'create');
  if (plan.action === 'create') assert.ok(plan.name.length <= 120);
});

// --- PROGRAMME ---

test('PROGRAMME: two titles with one umbrella, overlapping dates and one place make a programme named by the umbrella', () => {
  const a = cand({ eventName: 'Rama Mall Fest – Kids Run' });
  const b = cand({ eventName: 'rama mall fest – Food Bazaar' });
  const event = facts({ eventName: 'Rama Mall Fest – Band Night' });
  const plan = planGroupAssignment(event, [a, b], ALL_ON);
  assert.deepStrictEqual(plan, {
    action: 'create',
    kind: 'PROGRAMME',
    source: 'PROGRAMME_TITLE',
    confidence: 1,
    name: 'Rama Mall Fest',
    anchorEventId: null,
    memberEventIds: [event.id, a.id, b.id],
  });
});

test('PROGRAMME: a member of an existing programme is joined', () => {
  const member = cand({ eventName: 'Rama Mall Fest – Kids Run', group: { id: 'g1', kind: 'PROGRAMME', windowStartDate: null, windowEndDate: null } });
  const event = facts({ eventName: 'Rama Mall Fest – Band Night' });
  assert.deepStrictEqual(planGroupAssignment(event, [member], ALL_ON), { action: 'attach', groupId: 'g1', source: 'PROGRAMME_TITLE' });
});

test('PROGRAMME: other account, other umbrella, other dates, other place, no pattern or an older peer make none', () => {
  const event = facts({ eventName: 'Rama Mall Fest – Band Night' });
  const peers = [
    cand({ eventName: 'Rama Mall Fest – Kids Run', accountId: 'acc-2' }),
    cand({ eventName: 'Sinta Mall Fest – Kids Run' }),
    cand({ eventName: 'Rama Mall Fest – Kids Run', firstDate: '2026-06-11', lastDate: '2026-06-11' }),
    cand({ eventName: 'Rama Mall Fest – Kids Run', placeText: 'Gedung Sinta' }),
    cand({ eventName: 'Rama Mall Fest Kids Run' }),
    cand({ eventName: 'Rama Mall Fest – Kids Run', createdAt: '2025-06-01T00:00:00Z' }),
    cand({ eventName: 'Rama Mall Fest – Kids Run', group: { id: 'g2', kind: 'SERIES', windowStartDate: null, windowEndDate: null } }),
    cand({ eventName: 'Rama Mall Fest – Kids Run', detectionState: 'DETACHED' }),
  ];
  const onlyProgramme: EventGroupDetectorInstants = { ...ALL_OFF, programmeTitle: T0 };
  assert.deepStrictEqual(planGroupAssignment(event, peers, onlyProgramme), { action: 'none', reason: 'no-link' });
});

test('PROGRAMME: with no umbrella in the title, or its switch off, the series detectors run', () => {
  const event = facts({ eventName: 'Rama Run' });
  const other = cand({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  assert.strictEqual(planGroupAssignment(event, [other], ALL_ON).action, 'create');
  const named = facts({ eventName: 'Rama Mall Fest – Kids Run' });
  const sibling = cand({ eventName: 'Rama Mall Fest – Kids Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const plan = planGroupAssignment(named, [sibling], { ...ALL_ON, programmeTitle: null });
  assert.strictEqual(plan.action === 'create' && plan.kind, 'SERIES');
});

// --- PROGRAMME and SERIES never recruit an event with an activity type of its own ---

test('PROGRAMME, SERIES same and cross account: an ungrouped candidate with an activity type is not recruited (it belongs to its main event\'s ACTIVITY group)', () => {
  const pickupFields = { activityType: 'RACE_PACK_COLLECTION', firstDate: '2026-07-10', lastDate: '2026-07-10' } as const;
  // same account, same series key, another date: would be a SERIES with the marathon without the guard
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  const pickup = cand({ eventName: 'Rama Run', ...pickupFields });
  assert.deepStrictEqual(planGroupAssignment(event, [pickup], ALL_ON), { action: 'none', reason: 'no-link' });
  // PROGRAMME peer by title
  const programmeEvent = facts({ eventName: 'Rama Mall Fest – Band Night' });
  const programmePeer = cand({ eventName: 'Rama Mall Fest – Kids Run', activityType: 'REGISTRATION' });
  assert.notStrictEqual(planGroupAssignment(programmeEvent, [programmePeer], { ...ALL_OFF, programmeTitle: T0 }).action, 'create');
  // across accounts
  const crossPickup = cand({ eventName: 'Rama Run', accountId: 'acc-2', similarity: 0.95, placeText: 'Gedung Sinta', ...pickupFields });
  assert.deepStrictEqual(planGroupAssignment(event, [crossPickup], { ...ALL_OFF, seriesCrossAccount: T0 }), { action: 'none', reason: 'no-link' });
  // a plain candidate (NONE or null) still links, and so does the event with the pickup beside it
  const plain = cand({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const plan = planGroupAssignment(event, [pickup, plain], ALL_ON);
  assert.strictEqual(plan.action === 'create' && plan.kind, 'SERIES');
  assert.deepStrictEqual(plan.action === 'create' && plan.memberEventIds, [event.id, plain.id]);
  const nullType = cand({ eventName: 'Rama Run', activityType: null, firstDate: '2026-07-10', lastDate: '2026-07-10' });
  assert.strictEqual(planGroupAssignment(event, [nullType], ALL_ON).action, 'create');
});

// --- SERIES, same account ---

test('SERIES same account: equal keys at another place or date create a series named by the first member', () => {
  const event = facts({ eventName: 'Rama Run 2027', firstDate: '2026-09-10', lastDate: '2026-09-10' });
  const old = cand({ eventName: 'Rama Run 2026', coreEventName: 'Rama Run', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  assert.deepStrictEqual(planGroupAssignment(event, [old], ALL_ON), {
    action: 'create',
    kind: 'SERIES',
    source: 'SERIES_EXACT',
    confidence: 1,
    name: 'Rama Run',
    anchorEventId: null,
    memberEventIds: [event.id, old.id],
  });
});

test('SERIES same account: containment is SERIES_CONTAINMENT at 0.5; a mix of relations is SERIES_CONTAINMENT', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const contained = cand({ eventName: 'Grand Rama City Run', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  const exact = cand({ eventName: 'Rama Run', firstDate: '2026-06-11', lastDate: '2026-06-11' });
  const one = planGroupAssignment(event, [contained], ALL_ON);
  assert.strictEqual(one.action === 'create' && one.source, 'SERIES_CONTAINMENT');
  assert.strictEqual(one.action === 'create' && one.confidence, 0.5);
  const mixed = planGroupAssignment(event, [exact, contained], ALL_ON);
  assert.strictEqual(mixed.action === 'create' && mixed.source, 'SERIES_CONTAINMENT');
  assert.strictEqual(mixed.action === 'create' && mixed.confidence, 0.5);
  assert.deepStrictEqual(mixed.action === 'create' && mixed.memberEventIds, [event.id, exact.id, contained.id]);
});

test('SERIES same account: the same title, date and place is a possible duplicate, not grouped', () => {
  const event = facts({ eventName: 'Rama Run' });
  const duplicate = cand({ eventName: 'Rama Run' });
  assert.deepStrictEqual(planGroupAssignment(event, [duplicate], ALL_ON), { action: 'none', reason: 'no-link' });
  const otherPlace = cand({ eventName: 'Rama Run', placeText: 'Gedung Sinta' });
  assert.strictEqual(planGroupAssignment(event, [otherPlace], ALL_ON).action, 'create', 'same date, another place');
  const noEnd = cand({ eventName: 'Rama Run', lastDate: null, placeText: 'Gedung Sinta' });
  assert.strictEqual(planGroupAssignment(event, [noEnd], ALL_ON).action, 'create');
});

test('SERIES same account: the same title and date with no place on both sides is a possible duplicate; another date still links', () => {
  const event = facts({ eventName: 'Rama Run', placeText: null });
  const noPlaceSameDate = cand({ eventName: 'Rama Run', placeText: '  ' });
  assert.deepStrictEqual(planGroupAssignment(event, [noPlaceSameDate], ALL_ON), { action: 'none', reason: 'no-link' });
  const noPlaceOtherDate = cand({ eventName: 'Rama Run', placeText: null, firstDate: '2026-07-10', lastDate: '2026-07-10' });
  assert.strictEqual(planGroupAssignment(event, [noPlaceOtherDate], ALL_ON).action, 'create');
  const onePlace = cand({ eventName: 'Rama Run', placeText: 'Gedung Sinta' });
  assert.strictEqual(planGroupAssignment(event, [onePlace], ALL_ON).action, 'create', 'one side has a place: the places can differ');
});

test('SERIES across accounts: no place on both sides and the same dates is not a link (the places cannot be said to differ)', () => {
  const event = facts({ eventName: 'Rama Run', placeText: null, firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const base = { eventName: 'Rama Run', accountId: 'acc-2', similarity: 0.95, placeText: null };
  const sameDate = cand({ ...base, firstDate: '2026-07-10', lastDate: '2026-07-10' });
  assert.deepStrictEqual(planGroupAssignment(event, [sameDate], ALL_ON), { action: 'none', reason: 'no-link' });
  const otherDate = cand({ ...base, firstDate: '2026-07-12', lastDate: '2026-07-12' });
  assert.strictEqual(planGroupAssignment(event, [otherDate], ALL_ON).action, 'create');
});

test('group name: a blank core name falls back to the event name, like the series key', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const blank = cand({ eventName: 'Rama Run', coreEventName: '   ', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  const empty = cand({ eventName: 'Rama Run Cup', coreEventName: '', firstDate: '2026-06-10', lastDate: '2026-06-10' });
  const a = planGroupAssignment(event, [blank], ALL_ON);
  assert.strictEqual(a.action === 'create' && a.name, 'Rama Run');
  const b = planGroupAssignment(event, [empty], ALL_ON);
  assert.strictEqual(b.action === 'create' && b.name, 'Rama Run Cup');
});

test('SERIES roll: 120 days exactly joins, 121 does not (one account); a joined series takes the event by group id', () => {
  const member = cand({
    eventName: 'Rama Run',
    firstDate: '2026-02-01',
    lastDate: '2026-02-01',
    group: { id: 'g1', kind: 'SERIES', windowStartDate: '2026-01-01', windowEndDate: '2026-02-01' },
  });
  const on = facts({ eventName: 'Rama Run', firstDate: '2026-06-01', lastDate: '2026-06-01' }); // 120 days after 2026-02-01
  assert.deepStrictEqual(planGroupAssignment(on, [member], ALL_ON), { action: 'attach', groupId: 'g1', source: 'SERIES_EXACT' });
  const over = facts({ eventName: 'Rama Run', firstDate: '2026-06-02', lastDate: '2026-06-02' });
  assert.deepStrictEqual(planGroupAssignment(over, [member], ALL_ON), { action: 'none', reason: 'no-link' });
  const inside = facts({ eventName: 'Rama Run', firstDate: '2026-01-15', lastDate: '2026-01-15' });
  assert.strictEqual(planGroupAssignment(inside, [member], ALL_ON).action, 'attach', 'inside a short window, 17 days before the latest date');
});

test('SERIES roll is measured from the series latest date: an event before or inside a window longer than 120 days opens a new series', () => {
  const longWindow = cand({
    eventName: 'Rama Run',
    firstDate: '2026-12-01',
    lastDate: '2026-12-01',
    group: { id: 'g1', kind: 'SERIES', windowStartDate: '2026-01-01', windowEndDate: '2026-12-01' },
  });
  const before = facts({ eventName: 'Rama Run', firstDate: '2025-12-01', lastDate: '2025-12-01' });
  assert.deepStrictEqual(planGroupAssignment(before, [longWindow], ALL_ON), { action: 'none', reason: 'no-link' });
  const inside = facts({ eventName: 'Rama Run', firstDate: '2026-03-01', lastDate: '2026-03-01' }); // 275 days before the latest date
  assert.deepStrictEqual(planGroupAssignment(inside, [longWindow], ALL_ON), { action: 'none', reason: 'no-link' });
  const nearEnd = facts({ eventName: 'Rama Run', firstDate: '2026-09-02', lastDate: '2026-09-02' }); // 90 days before the latest date
  assert.strictEqual(planGroupAssignment(nearEnd, [longWindow], ALL_ON).action, 'attach');
  const after = facts({ eventName: 'Rama Run', firstDate: '2027-03-31', lastDate: '2027-03-31' }); // 120 days after
  assert.strictEqual(planGroupAssignment(after, [longWindow], ALL_ON).action, 'attach');
  const afterOver = facts({ eventName: 'Rama Run', firstDate: '2027-04-01', lastDate: '2027-04-01' }); // 121 days after
  assert.deepStrictEqual(planGroupAssignment(afterOver, [longWindow], ALL_ON), { action: 'none', reason: 'no-link' });
});

test('SERIES roll: a group with no window falls back to the candidate dates; an old series does not absorb, a new one opens beside it', () => {
  const stale = cand({ eventName: 'Rama Run', firstDate: '2025-01-01', lastDate: '2025-01-01', group: { id: 'g1', kind: 'SERIES', windowStartDate: null, windowEndDate: null } });
  const fresh = cand({ eventName: 'Rama Run', firstDate: '2026-05-01', lastDate: '2026-05-01' });
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-06-01', lastDate: '2026-06-01' });
  const plan = planGroupAssignment(event, [stale, fresh], ALL_ON);
  assert.deepStrictEqual(plan.action === 'create' && plan.memberEventIds, [event.id, fresh.id]);
  const halfWindow = cand({ eventName: 'Rama Run', firstDate: '2026-05-01', lastDate: '2026-05-01', group: { id: 'g3', kind: 'SERIES', windowStartDate: '2026-05-01', windowEndDate: null } });
  assert.strictEqual(planGroupAssignment(event, [halfWindow], ALL_ON).action, 'attach');
});

test('SERIES: an event whose best link is a member of a PROGRAMME or ACTIVITY group is not grouped (and no later detector runs)', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const inProgramme = cand({ eventName: 'Rama Run', firstDate: '2026-07-01', lastDate: '2026-07-01', group: { id: 'g1', kind: 'PROGRAMME', windowStartDate: null, windowEndDate: null } });
  assert.deepStrictEqual(planGroupAssignment(event, [inProgramme], ALL_ON), { action: 'none', reason: 'linked-group-other-kind' });
  const crossAccount = cand({ eventName: 'Rama Run', accountId: 'acc-2', firstDate: '2026-07-11', lastDate: '2026-07-11', similarity: 1 });
  assert.deepStrictEqual(planGroupAssignment(event, [inProgramme, crossAccount], ALL_ON), { action: 'none', reason: 'linked-group-other-kind' });
});

test('SERIES: older or detached events are not recruited; they wait for the backfill', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const older = cand({ eventName: 'Rama Run', firstDate: '2026-06-10', lastDate: '2026-06-10', createdAt: '2025-06-01T00:00:00Z' });
  const detached = cand({ eventName: 'Rama Run', firstDate: '2026-06-11', lastDate: '2026-06-11', detectionState: 'DETACHED' });
  assert.deepStrictEqual(planGroupAssignment(event, [older, detached], ALL_ON), { action: 'none', reason: 'older-events-wait-for-backfill' });
  const evaluated = cand({ eventName: 'Rama Run', firstDate: '2026-06-12', lastDate: '2026-06-12', detectionState: 'EVALUATED' });
  assert.strictEqual(planGroupAssignment(event, [older, detached, evaluated], ALL_ON).action, 'create');
});

test('SERIES: ties in the gap go to the lower id; a candidate without an account never links', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const g1 = { ...cand({ eventName: 'Rama Run', firstDate: '2026-06-10', lastDate: '2026-06-10', group: { id: 'g-b', kind: 'SERIES' as const, windowStartDate: null, windowEndDate: null } }), id: 'z' };
  const g2 = { ...cand({ eventName: 'Rama Run', firstDate: '2026-06-10', lastDate: '2026-06-10', group: { id: 'g-a', kind: 'SERIES' as const, windowStartDate: null, windowEndDate: null } }), id: 'a' };
  assert.deepStrictEqual(planGroupAssignment(event, [g1, g2], ALL_ON), { action: 'attach', groupId: 'g-a', source: 'SERIES_EXACT' });
  const noAccount = { ...event, accountId: null };
  const alsoNone = cand({ eventName: 'Rama Run', accountId: null, firstDate: '2026-06-10', lastDate: '2026-06-10' });
  assert.deepStrictEqual(planGroupAssignment(noAccount, [alsoNone], { ...ALL_ON, seriesCrossAccount: null }), { action: 'none', reason: 'no-link' });
});

// --- SERIES, across accounts ---

test('SERIES across accounts: similarity 0.80, or 0.75 with the same organizer; containment alone does not link', () => {
  const event = facts({ eventName: 'Rama Run', organizerName: 'Rama Org', firstDate: '2026-07-10', lastDate: '2026-07-10', accountId: 'acc-1' });
  const base = { eventName: 'Rama Run Jakarta', accountId: 'acc-2', firstDate: '2026-07-12', lastDate: '2026-07-12', placeText: 'Gedung Sinta' };
  const at80 = cand({ ...base, similarity: 0.8, organizerName: 'Other' });
  const at79 = cand({ ...base, similarity: 0.79, organizerName: 'Other' });
  const at75same = cand({ ...base, similarity: 0.75, organizerName: 'Rama Org Indonesia' });
  const at74same = cand({ ...base, similarity: 0.74, organizerName: 'Rama Org Indonesia' });
  const contained = cand({ ...base, similarity: null });
  const plan80 = planGroupAssignment(event, [at80], ALL_ON);
  assert.deepStrictEqual(plan80, {
    action: 'create',
    kind: 'SERIES',
    source: 'SERIES_CROSS_ACCOUNT',
    confidence: 0.8,
    name: 'Rama Run Jakarta',
    anchorEventId: null,
    memberEventIds: [event.id, at80.id],
  });
  assert.strictEqual(planGroupAssignment(event, [at79], ALL_ON).action, 'none');
  assert.strictEqual(planGroupAssignment(event, [at75same], ALL_ON).action, 'create');
  assert.strictEqual(planGroupAssignment(event, [at74same], ALL_ON).action, 'none');
  assert.deepStrictEqual(planGroupAssignment(event, [contained], ALL_ON), { action: 'none', reason: 'no-link' });
});

test('SERIES across accounts: the same place, the same account, dates beyond 30 days or an old member do not link; the lowest score is the confidence', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const ok = { eventName: 'Rama Run', accountId: 'acc-2', placeText: 'Gedung Sinta', similarity: 0.9 };
  const samePlace = cand({ ...ok, placeText: 'Stadion Rama', firstDate: '2026-07-12', lastDate: '2026-07-12' });
  const sameAccount = cand({ ...ok, accountId: 'acc-1', firstDate: '2026-07-12', lastDate: '2026-07-12', eventName: 'Rama Run Cup' });
  const far = cand({ ...ok, firstDate: '2026-08-10', lastDate: '2026-08-10' }); // 31 days
  const edge = cand({ ...ok, firstDate: '2026-08-09', lastDate: '2026-08-09', similarity: 0.85 }); // 30 days
  assert.deepStrictEqual(planGroupAssignment(event, [samePlace, far], { ...ALL_ON, seriesSameAccount: null }), { action: 'none', reason: 'no-link' });
  assert.deepStrictEqual(planGroupAssignment(event, [sameAccount], { ...ALL_OFF, seriesCrossAccount: T0 }), { action: 'none', reason: 'no-link' });
  const two = cand({ ...ok, firstDate: '2026-07-11', lastDate: '2026-07-11', similarity: 0.95 });
  const plan = planGroupAssignment(event, [edge, two], ALL_ON);
  assert.strictEqual(plan.action === 'create' && plan.confidence, 0.85);
});

test('SERIES across accounts: a member of a series is joined by group id', () => {
  const event = facts({ eventName: 'Rama Run', firstDate: '2026-07-10', lastDate: '2026-07-10' });
  const member = cand({
    eventName: 'Rama Run',
    accountId: 'acc-2',
    placeText: 'Gedung Sinta',
    similarity: 0.95,
    firstDate: '2026-07-20',
    lastDate: '2026-07-20',
    group: { id: 'g9', kind: 'SERIES', windowStartDate: '2026-07-20', windowEndDate: '2026-07-20' },
  });
  assert.deepStrictEqual(planGroupAssignment(event, [member], ALL_ON), { action: 'attach', groupId: 'g9', source: 'SERIES_CROSS_ACCOUNT' });
});
