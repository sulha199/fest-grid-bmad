import test from 'node:test';
import assert from 'node:assert/strict';
import { pickPrimaryRegistrationOption } from './pick-primary-registration-option.js';

const opt = (over: Partial<Parameters<typeof pickPrimaryRegistrationOption>[0][number]> = {}) => ({
  id: 'ro_b',
  type: 'LINK',
  label: 'Sign up',
  destinationHost: 'b.example',
  lowConfidence: false,
  ...over,
});

test('no options: null', () => {
  assert.equal(pickPrimaryRegistrationOption([]), null);
});

test('no LINK option: null', () => {
  assert.equal(pickPrimaryRegistrationOption([opt({ type: 'WHATSAPP' }), opt({ type: 'PHONE' })]), null);
});

test('only LINK options are considered', () => {
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', type: 'WHATSAPP' }), opt({ id: 'ro_z' })])?.id, 'ro_z');
});

test('a high-confidence option beats a low-confidence one, whatever the rest', () => {
  const picked = pickPrimaryRegistrationOption([opt({ id: 'ro_a', lowConfidence: true, label: 'x', destinationHost: 'a.example' }), opt({ id: 'ro_z', label: null, destinationHost: null })]);
  assert.equal(picked?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_z' }), opt({ id: 'ro_a', lowConfidence: true })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', lowConfidence: true }), opt({ id: 'ro_z' }), opt({ id: 'ro_y', lowConfidence: true })])?.id, 'ro_z');
});

test('a safe label beats no label', () => {
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', label: null }), opt({ id: 'ro_z', label: 'Go' })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', label: '' }), opt({ id: 'ro_z', label: 'Go' })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', label: '   ' }), opt({ id: 'ro_z', label: 'Go' })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_z', label: 'Go' }), opt({ id: 'ro_a', label: null })])?.id, 'ro_z');
});

test('host ascending by code unit, a missing host last', () => {
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', destinationHost: 'b.example' }), opt({ id: 'ro_z', destinationHost: 'a.example' })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', destinationHost: null }), opt({ id: 'ro_z', destinationHost: 'z.example' })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_z', destinationHost: 'z.example' }), opt({ id: 'ro_a', destinationHost: null })])?.id, 'ro_z');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a', destinationHost: 'B.example' }), opt({ id: 'ro_z', destinationHost: 'a.example' })])?.id, 'ro_a');
});

test('the id is the stable tie-break, in any input order', () => {
  const a = opt({ id: 'ro_a' });
  const z = opt({ id: 'ro_z' });
  assert.equal(pickPrimaryRegistrationOption([z, a])?.id, 'ro_a');
  assert.equal(pickPrimaryRegistrationOption([a, z])?.id, 'ro_a');
  assert.equal(pickPrimaryRegistrationOption([opt({ id: 'ro_a' }), opt({ id: 'ro_a' })])?.id, 'ro_a');
});

test('the input is not mutated', () => {
  const input = [opt({ id: 'ro_z' }), opt({ id: 'ro_a' })];
  const copy = structuredClone(input);
  pickPrimaryRegistrationOption(input);
  assert.deepEqual(input, copy);
});
