import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countVaryingPosts, missedTicketPrices, priceNumbers, tierDifferences, type GateEventLabel, type LabelledEvent, type ScorableEvent } from './index.js';

// All data is INVENTED.
const labelled: LabelledEvent[] = [
  { eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10' }] },
  { eventName: 'Event B', schedules: [{ eventStartDate: '2026-12-11' }] },
  { eventName: 'Event C', schedules: [{ eventStartDate: '2026-12-12' }] },
];
const gate = (price: string, tiers?: string[]): GateEventLabel => ({ highlight: 'none', ticketPriceInImage: price, ...(tiers ? { tiers } : {}) });

test('priceNumbers reads thousand separators and several prices', () => {
  assert.deepEqual(priceNumbers('Rp 150.000 - 250.000'), ['150000', '250000']);
  assert.deepEqual(priceNumbers('Rp 1,500,000'), ['1500000']);
  assert.deepEqual(priceNumbers('50000'), ['50000']);
  assert.deepEqual(priceNumbers('Gratis'), []);
  assert.deepEqual(priceNumbers('0150'), ['150']);
});

test('missedTicketPrices counts a label whose digits no schedule price of the matched event carries', () => {
  const model: ScorableEvent[] = [
    { eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10', ticketPrice: 'Rp 150.000' }] },
    { eventName: 'Event B', schedules: [{ eventStartDate: '2026-12-11', ticketPrice: 'Rp 90.000' }, { eventStartDate: '2026-12-12' }] },
    // no model event for C
  ];
  const item = missedTicketPrices([gate('150000'), gate('0100000'), gate('77000')], labelled, model);
  assert.deepEqual(item, { labelled: 3, missed: 2 }); // A found, B wrong price, C unmatched
});

test('a price on one product or no image price is not counted; a model event with no schedules misses its price', () => {
  const model: ScorableEvent[] = [{ eventName: 'Event A' }];
  assert.deepEqual(missedTicketPrices([gate('single-product'), gate('none'), gate('50000')], labelled, model), { labelled: 1, missed: 1 });
  assert.deepEqual(missedTicketPrices([gate('50000'), gate('none'), gate('none')], labelled, model), { labelled: 1, missed: 1 });
});

test('tierDifferences counts missing and extra tiers against the labels, normalised', () => {
  const model = [
    { eventName: 'Event A', tierLabels: ['early bird', 'VIP'] },
    { eventName: 'Event B', tierLabels: ['Regular'] },
    { eventName: 'Event C', tierLabels: [] },
  ];
  const item = tierDifferences([gate('none', ['Early Bird', 'Regular']), gate('none', ['Regular']), gate('none')], labelled, model);
  // A: missing Regular, extra VIP -> error; B: exact; C has no tier label so it is skipped
  assert.deepEqual(item, { labelledEvents: 2, eventsWithError: 1, missing: 1, extra: 1 });
});

test('an unmatched labelled event misses all of its labelled tiers', () => {
  assert.deepEqual(tierDifferences([gate('none', ['One', 'Two'])], [labelled[0]!], []), { labelledEvents: 1, eventsWithError: 1, missing: 2, extra: 0 });
});

test('countVaryingPosts counts posts whose set differs between runs, ignoring order, case and repeats', () => {
  assert.equal(
    countVaryingPosts([
      [['Ana', 'Budi'], ['budi', 'ana', 'Ana']], // same set
      [['Ana'], ['Ana', 'Citra']], // differs
      [[], []], // same (empty)
      [['x']], // one run: cannot vary
    ]),
    1
  );
});
