import test from 'node:test';
import assert from 'node:assert/strict';
import { orderRegistrationOptions } from './order-registration-options.js';
import { pickPrimaryRegistrationOption } from './pick-primary-registration-option.js';

const opt = (over: Partial<Parameters<typeof orderRegistrationOptions>[0][number]> = {}) => ({
  id: 'ro_b',
  type: 'LINK',
  label: 'Sign up',
  destinationHost: 'b.example',
  lowConfidence: false,
  ...over,
});

const ids = (list: readonly { id: string }[]) => list.map((o) => o.id);

test('no options and no LINK option: an empty list', () => {
  assert.deepEqual(orderRegistrationOptions([]), []);
  assert.deepEqual(orderRegistrationOptions([opt({ type: 'WHATSAPP' }), opt({ type: 'PHONE' })]), []);
});

test('only LINK options are kept', () => {
  assert.deepEqual(ids(orderRegistrationOptions([opt({ id: 'ro_a', type: 'WHATSAPP' }), opt({ id: 'ro_z' })])), ['ro_z']);
});

test('not low-confidence first, then a safe label, then the host ascending (a missing host last), then the id', () => {
  const ordered = orderRegistrationOptions([
    opt({ id: 'ro_1', lowConfidence: true }),
    opt({ id: 'ro_2', label: null }),
    opt({ id: 'ro_3', label: '' }),
    opt({ id: 'ro_4', destinationHost: null }),
    opt({ id: 'ro_5', destinationHost: 'a.example' }),
    opt({ id: 'ro_7', destinationHost: 'c.example' }),
    opt({ id: 'ro_6', destinationHost: 'c.example' }),
    opt({ id: 'ro_8', destinationHost: null, label: null }),
  ]);
  assert.deepEqual(ids(ordered), ['ro_5', 'ro_6', 'ro_7', 'ro_4', 'ro_2', 'ro_3', 'ro_8', 'ro_1']);
});

test('the input is not mutated and the first item is the primary option', () => {
  const input = [opt({ id: 'ro_z', label: null }), opt({ id: 'ro_a', lowConfidence: true }), opt({ id: 'ro_m' })];
  const copy = [...input];
  const ordered = orderRegistrationOptions(input);
  assert.deepEqual(input, copy);
  assert.equal(ordered[0], pickPrimaryRegistrationOption(input));
  assert.deepEqual(ids(ordered), ['ro_m', 'ro_z', 'ro_a']);
});

test('a whitespace-only label counts as no label', () => {
  const ordered = orderRegistrationOptions([opt({ id: 'ro_a', label: '   ', destinationHost: 'a.example' }), opt({ id: 'ro_b', label: 'Early bird', destinationHost: 'z.example' })]);
  assert.deepEqual(ids(ordered), ['ro_b', 'ro_a']);
});
