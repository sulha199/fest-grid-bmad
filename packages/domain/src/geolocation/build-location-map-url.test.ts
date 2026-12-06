import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocationMapUrl } from './build-location-map-url.js';

test('builds the maps search url', () => {
  assert.equal(buildLocationMapUrl('Central Park'), 'https://www.google.com/maps/search/?api=1&query=Central%20Park');
});

test('encodes ampersand, hash and non-ASCII characters', () => {
  assert.equal(buildLocationMapUrl('A & B #1'), 'https://www.google.com/maps/search/?api=1&query=A%20%26%20B%20%231');
  assert.equal(buildLocationMapUrl('Pasar Kötä'), `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Pasar Kötä')}`);
});

test('does not trim', () => {
  assert.equal(buildLocationMapUrl(' x '), 'https://www.google.com/maps/search/?api=1&query=%20x%20');
});
