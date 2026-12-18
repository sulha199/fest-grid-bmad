import { test } from 'node:test';
import assert from 'node:assert';
import { decideLayer2Fills, priceBlocksIsFree, type Layer2AnswerFacts, type Layer2StoredEvent } from './decide-layer2-fills.js';
import type { EventTier } from './event-tiers.js';

// All values are made up.
const emptyStored: Layer2StoredEvent = { coreEventName: null, activityType: null, prizes: null, promos: null, inclusions: null, isFree: null, eventTiers: null };
const tier = (label: string): EventTier => ({ label, kind: 'VARIANT', audience: 'PUBLIC', lowConfidence: false });
const fullAnswer: Layer2AnswerFacts = {
  coreEventName: 'Fun Run',
  activityType: 'NONE',
  prizes: [{ kind: 'OTHER', value: 'Trophy' }],
  promos: [{ kind: 'OTHER', value: 'Promo' }],
  inclusions: ['Medal'],
  isFree: true,
  eventTiers: [tier('Early'), tier('Late')],
};
const noAnswer: Layer2AnswerFacts = { coreEventName: null, activityType: null, prizes: [], promos: [], inclusions: [], isFree: null, eventTiers: [] };

test('every field fills when empty', () => {
  const { fills, keptStored } = decideLayer2Fills(emptyStored, fullAnswer);
  assert.deepStrictEqual(Object.keys(fills).sort(), ['activityType', 'coreEventName', 'eventTiers', 'inclusions', 'isFree', 'prizes', 'promos']);
  assert.strictEqual(fills.activityType, 'NONE');
  assert.deepStrictEqual(keptStored, []);
});

test('whitespace name, empty arrays, and a jsonb string holding [] count as empty', () => {
  const stored = { ...emptyStored, coreEventName: '  ', prizes: '[]', promos: [], inclusions: [], eventTiers: '[]' };
  const { fills } = decideLayer2Fills(stored, fullAnswer);
  assert.ok(fills.coreEventName && fills.prizes && fills.promos && fills.inclusions && fills.eventTiers);
});

test('a stored jsonb null string counts as empty', () => {
  assert.ok(decideLayer2Fills({ ...emptyStored, prizes: 'null' }, fullAnswer).fills.prizes);
});

test('stored values stay, including NONE, a stored false and stored tiers', () => {
  const stored: Layer2StoredEvent = {
    coreEventName: 'Stored name',
    activityType: 'NONE',
    prizes: JSON.stringify([{ kind: 'OTHER', value: 'x' }]),
    promos: [{ kind: 'OTHER', value: 'y' }],
    inclusions: ['Bag'],
    isFree: false,
    eventTiers: JSON.stringify([tier('Stored')]),
  };
  const { fills, keptStored } = decideLayer2Fills(stored, fullAnswer);
  assert.deepStrictEqual(fills, {});
  assert.deepStrictEqual([...keptStored].sort(), ['activityType', 'coreEventName', 'eventTiers', 'inclusions', 'isFree', 'prizes', 'promos']);
});

test('a stored empty object `{}` (the schema reads NULL and {} alike), as an object or as its jsonb string, counts as empty; a non-empty object stays', () => {
  const { fills } = decideLayer2Fills({ ...emptyStored, prizes: {}, promos: '{}', eventTiers: '{}' }, fullAnswer);
  assert.ok(fills.prizes && fills.promos && fills.eventTiers);
  const kept = decideLayer2Fills({ ...emptyStored, prizes: { a: 1 }, promos: '{"a":1}' }, fullAnswer);
  assert.strictEqual(kept.fills.prizes, undefined);
  assert.ok(kept.keptStored.includes('prizes') && kept.keptStored.includes('promos'));
  assert.strictEqual(decideLayer2Fills({ ...emptyStored, prizes: 5 }, fullAnswer).fills.prizes, undefined, 'a stored number stays');
});

test('an unreadable stored jsonb string or unreadable tier entries are somebody\'s data and stay', () => {
  const { fills, keptStored } = decideLayer2Fills({ ...emptyStored, prizes: '{not json', eventTiers: [{ nonsense: true }] }, fullAnswer);
  assert.strictEqual(fills.prizes, undefined);
  assert.strictEqual(fills.eventTiers, undefined);
  assert.ok(keptStored.includes('prizes') && keptStored.includes('eventTiers'));
});

test('an empty answer fills nothing and keeps nothing', () => {
  assert.deepStrictEqual(decideLayer2Fills(emptyStored, noAnswer), { fills: {}, keptStored: [] });
});

test('one tier is not written, and a blank answer name is no answer', () => {
  const { fills } = decideLayer2Fills(emptyStored, { ...noAnswer, coreEventName: '  ', eventTiers: [tier('Only')] });
  assert.deepStrictEqual(fills, {});
});

test('stored inclusions of blank strings only count as empty', () => {
  const { fills } = decideLayer2Fills({ ...emptyStored, inclusions: ['', '  '] }, { ...noAnswer, inclusions: ['Medal'] });
  assert.deepEqual(fills.inclusions, ['Medal']);
});

const paid = (label: string, price: number): EventTier => ({ ...tier(label), price });
const freeAnswer: Layer2AnswerFacts = { ...noAnswer, isFree: true };

test('is_free is not filled when the event holds a ticket price', () => {
  assert.strictEqual(decideLayer2Fills({ ...emptyStored, hasTicketPrice: true }, freeAnswer).fills.isFree, undefined);
  assert.strictEqual(decideLayer2Fills({ ...emptyStored, hasTicketPrice: false }, freeAnswer).fills.isFree, true);
  assert.strictEqual(decideLayer2Fills(emptyStored, freeAnswer).fills.isFree, true);
});

test('is_free is not filled when two or more paid tiers are stored or are filled by the same decision', () => {
  const stored = { ...emptyStored, eventTiers: [paid('A', 10000), paid('B', 20000)] };
  assert.strictEqual(decideLayer2Fills(stored, freeAnswer).fills.isFree, undefined);
  const planned = decideLayer2Fills(emptyStored, { ...freeAnswer, eventTiers: [paid('A', 10000), paid('B', 20000)] });
  assert.strictEqual(planned.fills.isFree, undefined);
  assert.strictEqual(planned.fills.eventTiers?.length, 2, 'the tiers themselves are still filled');
});

test('one paid tier, or free tiers of an event, do not block is_free', () => {
  assert.strictEqual(decideLayer2Fills({ ...emptyStored, eventTiers: [paid('A', 10000)] }, freeAnswer).fills.isFree, true);
  assert.strictEqual(decideLayer2Fills(emptyStored, { ...freeAnswer, eventTiers: [paid('A', 0), paid('B', 0)] }).fills.isFree, true);
  assert.strictEqual(decideLayer2Fills(emptyStored, { ...freeAnswer, eventTiers: [paid('A', 5000), tier('No price')] }).fills.isFree, true);
});

test('priceBlocksIsFree', () => {
  assert.strictEqual(priceBlocksIsFree({ tiers: [] }), false);
  assert.strictEqual(priceBlocksIsFree({ hasTicketPrice: true, tiers: [] }), true);
  assert.strictEqual(priceBlocksIsFree({ tiers: [paid('A', 1), paid('B', 2)] }), true);
});
