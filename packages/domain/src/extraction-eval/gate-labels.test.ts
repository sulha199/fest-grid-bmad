import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelledTicketDigits, parseGateLabel } from './index.js';

// All data is INVENTED (the repository is public).
const ok = {
  events: [
    { highlight: { kinds: ['PRIZE', 'PROMO'], mustContain: ['Rp 5.000.000'] }, tiers: ['Early bird', 'Regular'], ticketPriceInImage: '150000' },
    { highlight: 'none', ticketPriceInImage: 'single-product' },
    { highlight: { kinds: ['FREE'] }, ticketPriceInImage: 'none' },
  ],
  postUrl: 'https://example.invalid/p/1',
};

test('parseGateLabel accepts a valid label', () => {
  const label = parseGateLabel(ok, 'gate.json', 3);
  assert.equal(label.events.length, 3);
  assert.equal(label.postUrl, 'https://example.invalid/p/1');
});

test('parseGateLabel rejects every kind of malformed input and names the source, never the value', () => {
  const canary = 'CANARY-VALUE-XYZ';
  assert.throws(() => parseGateLabel([], 'a/gate.json', 1), /a\/gate\.json: gate label must be a JSON object/);
  assert.throws(() => parseGateLabel({ events: 'x' }, 's', 1), /events must be an array/);
  assert.throws(() => parseGateLabel({ events: [] }, 's', 1), /one entry per event of label\.json \(1\)/);
  const bad = {
    events: [
      7,
      { highlight: canary, ticketPriceInImage: 'none' },
      { highlight: { kinds: [] }, ticketPriceInImage: 'none' },
      { highlight: { kinds: [canary] }, ticketPriceInImage: 'none' },
      { highlight: { kinds: ['FREE'], mustContain: [' '] }, ticketPriceInImage: 'none' },
      { highlight: { kinds: ['FREE'], mustContain: 'x' }, ticketPriceInImage: 'none' },
      { highlight: 'none', tiers: [1], ticketPriceInImage: canary },
      { highlight: 'none', ticketPriceInImage: 5 },
    ],
    postUrl: 5,
  };
  let message = '';
  try {
    parseGateLabel(bad, 'src/gate.json', 8);
  } catch (err) {
    message = (err as Error).message;
  }
  assert.match(message, /^src\/gate\.json: invalid gate label:/);
  for (const part of ['events[0] must be an object', 'events[1].highlight must be', 'events[2].highlight.kinds', 'events[3].highlight.kinds', 'events[4].highlight.mustContain', 'events[5].highlight.mustContain', 'events[6].tiers', 'events[6].ticketPriceInImage', 'events[7].ticketPriceInImage', 'postUrl must be a string']) {
    assert.ok(message.includes(part), part);
  }
  assert.ok(!message.includes(canary));
});

test('labelledTicketDigits returns the digits of an image price, else null', () => {
  assert.equal(labelledTicketDigits({ highlight: 'none', ticketPriceInImage: '150000' }), '150000');
  assert.equal(labelledTicketDigits({ highlight: 'none', ticketPriceInImage: 'none' }), null);
  assert.equal(labelledTicketDigits({ highlight: 'none', ticketPriceInImage: 'single-product' }), null);
});
