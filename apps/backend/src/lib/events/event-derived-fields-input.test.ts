import test from 'node:test';
import * as assert from 'node:assert';
import { composeHighlight, computeDisplayFlags, HIGHLIGHT_TIER_LABEL } from '@festgrid/domain';
import { buildDisplayFlagInput, buildHighlightFacts, readRegistrationAudience, type StoredEventFacts, type StoredScheduleFacts } from './event-derived-fields-input.js';

// Story 11.4, Task 7.2: the stored-row reader carries `registration_audience` (display flags) and `event_tiers` (highlight facts).
// Made-up names and dates only.

const baseEvent: StoredEventFacts = { types: ['COMPETITION'], activityType: null, prizes: null, promos: null, inclusions: null, isFree: null };

const row = (id: string, stage: StoredScheduleFacts['stage'], title: string, date: string): StoredScheduleFacts => ({
  id,
  stage,
  title,
  eventStartDate: date,
  eventEndDate: null,
  eventStartTime: null,
  performers: null,
  ticketPrice: null,
});

// A competition with no competition day: its registration row is the dummy date (rule 3), unless the audience blocks it, then rule 5 picks the rest.
const rows = [row('a', 'registration', 'Pendaftaran peserta', '2090-03-01'), row('b', 'preparation', 'Technical meeting', '2090-03-05')];
const displayed = (event: StoredEventFacts) =>
  computeDisplayFlags(buildDisplayFlagInput(event, rows))
    .filter((flag) => flag.isDisplay)
    .map((flag) => flag.id);

test('readRegistrationAudience: only a value of the closed list counts, anything else is unknown', () => {
  for (const value of ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'] as const) assert.strictEqual(readRegistrationAudience(value), value);
  for (const value of [null, undefined, '', 'public', 'STUDENT']) assert.strictEqual(readRegistrationAudience(value), null);
});

test('buildDisplayFlagInput: a VENDOR or SPONSOR audience blocks the registration row, PUBLIC, MIXED, unknown and null do not', () => {
  assert.deepStrictEqual(displayed({ ...baseEvent, registrationAudience: 'PUBLIC' }), ['a']);
  assert.deepStrictEqual(displayed({ ...baseEvent, registrationAudience: 'VENDOR' }), ['b']);
  assert.deepStrictEqual(displayed({ ...baseEvent, registrationAudience: 'SPONSOR' }), ['b']);
});

test('buildDisplayFlagInput: a MIXED audience never decides the card date (same flags as PUBLIC, null, unknown and absent)', () => {
  const expected = displayed({ ...baseEvent, registrationAudience: 'PUBLIC' });
  for (const registrationAudience of ['MIXED', null, 'NOT_A_VALUE', undefined]) {
    assert.deepStrictEqual(displayed({ ...baseEvent, registrationAudience }), expected, String(registrationAudience));
  }
});

test('buildHighlightFacts: stored tiers are read from an array or from a jsonb string, unusable values read as none', () => {
  const tiers = [
    { label: 'Reguler', kind: 'VARIANT', audience: 'PUBLIC', price: 100000, lowConfidence: false },
    { label: 'VIP', kind: 'VARIANT', audience: 'PUBLIC', price: 250000, lowConfidence: true },
  ];
  const fromArray = buildHighlightFacts({ ...baseEvent, eventTiers: tiers }, rows).tiers;
  assert.deepStrictEqual(fromArray, [
    { label: 'Reguler', kind: 'VARIANT', audience: 'PUBLIC' },
    { label: 'VIP', kind: 'VARIANT', audience: 'PUBLIC' },
  ]);
  assert.deepStrictEqual(buildHighlightFacts({ ...baseEvent, eventTiers: JSON.stringify(tiers) }, rows).tiers, fromArray);
  for (const bad of [null, undefined, 'not json', 42, {}]) assert.deepStrictEqual(buildHighlightFacts({ ...baseEvent, eventTiers: bad }, rows).tiers, [], String(bad));
});

test('buildHighlightFacts: two stored VARIANT tiers form the tier item, VENDOR tiers do not', () => {
  const tier = (label: string, audience: string) => ({ label, kind: 'VARIANT', audience, lowConfidence: false });
  const event = { ...baseEvent, types: ['PERFORMANCE'] };
  const open = composeHighlight(buildHighlightFacts({ ...event, eventTiers: [tier('Reguler', 'PUBLIC'), tier('VIP', 'PUBLIC')] }, rows), 'detail');
  assert.ok(open.some((item) => item.startsWith(HIGHLIGHT_TIER_LABEL) && item.includes('Reguler') && item.includes('VIP')), open.join(' | '));
  const vendors = composeHighlight(buildHighlightFacts({ ...event, eventTiers: [tier('Booth A', 'VENDOR'), tier('Booth B', 'VENDOR')] }, rows), 'detail');
  assert.ok(!vendors.some((item) => item.startsWith(HIGHLIGHT_TIER_LABEL)), vendors.join(' | '));
});
