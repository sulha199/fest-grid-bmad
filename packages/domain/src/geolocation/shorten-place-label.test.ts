import test from 'node:test';
import assert from 'node:assert/strict';
import { shortenPlaceLabel } from './shorten-place-label.js';

const FULL = 'Balai Contoh Yogyakarta, Jalan Contoh No. 1, Kecamatan Contoh 55000, Daerah Istimewa Yogyakarta, Indonesia';

test('keeps the text before the first comma', () => {
  assert.equal(shortenPlaceLabel(FULL), 'Balai Contoh Yogyakarta');
});

test('no comma: unchanged', () => {
  assert.equal(shortenPlaceLabel('Balai Contoh'), 'Balai Contoh');
});

test('one-word online label: unchanged', () => {
  assert.equal(shortenPlaceLabel('Online'), 'Online');
  assert.equal(shortenPlaceLabel('Zoom'), 'Zoom');
});

test('empty, whitespace-only, null and undefined: empty (no pill)', () => {
  assert.equal(shortenPlaceLabel(''), '');
  assert.equal(shortenPlaceLabel('  \n\t '), '');
  assert.equal(shortenPlaceLabel(null), '');
  assert.equal(shortenPlaceLabel(undefined), '');
});

test('leading, repeated and empty segments are skipped', () => {
  assert.equal(shortenPlaceLabel(', Gedung A, Jalan Contoh'), 'Gedung A');
  assert.equal(shortenPlaceLabel(',,  , Gedung A,, Jalan Contoh'), 'Gedung A');
});

test('a trailing comma is dropped', () => {
  assert.equal(shortenPlaceLabel('Gedung A,'), 'Gedung A');
  assert.equal(shortenPlaceLabel('Gedung A, '), 'Gedung A');
});

test('a comma inside parentheses or brackets is not a separator', () => {
  assert.equal(shortenPlaceLabel('Gedung A (Lantai 2, Sayap Barat), Jalan Contoh'), 'Gedung A (Lantai 2, Sayap Barat)');
  assert.equal(shortenPlaceLabel('Gedung A [Lantai 2, Sayap Barat], Jalan Contoh'), 'Gedung A [Lantai 2, Sayap Barat]');
  assert.equal(shortenPlaceLabel('Gedung A {Lantai 2, Sayap Barat}, Jalan Contoh'), 'Gedung A {Lantai 2, Sayap Barat}');
  assert.equal(shortenPlaceLabel('Gedung A (Blok (B, C), Lantai 2), Jalan Contoh'), 'Gedung A (Blok (B, C), Lantai 2)');
});

test('an unclosed bracket keeps the whole label; a stray closing bracket is ignored', () => {
  assert.equal(shortenPlaceLabel('Gedung A (Lantai 2, Jalan Contoh'), 'Gedung A (Lantai 2, Jalan Contoh');
  assert.equal(shortenPlaceLabel('Gedung A), Jalan Contoh'), 'Gedung A)');
});

test('full-width and ideographic commas separate too', () => {
  assert.equal(shortenPlaceLabel('Gedung Contoh，Jalan Contoh'), 'Gedung Contoh');
  assert.equal(shortenPlaceLabel('東京タワー、港区、東京都'), '東京タワー');
  assert.equal(shortenPlaceLabel('Gedung Contoh､Jalan Contoh'), 'Gedung Contoh');
  assert.equal(shortenPlaceLabel('Gedung Contoh﹐Jalan Contoh'), 'Gedung Contoh');
});

test('full-width brackets protect a comma too', () => {
  assert.equal(shortenPlaceLabel('Gedung A（Lantai 2，Sayap Barat），Jalan Contoh'), 'Gedung A（Lantai 2，Sayap Barat）');
});

test('house-number token rule: a first segment that is only a number keeps the next segment', () => {
  assert.equal(shortenPlaceLabel('No. 5, Jalan Contoh, Kota Contoh'), 'No. 5, Jalan Contoh');
  assert.equal(shortenPlaceLabel('No 5, Jalan Contoh'), 'No 5, Jalan Contoh');
  assert.equal(shortenPlaceLabel('No.5, Jalan Contoh'), 'No.5, Jalan Contoh');
  assert.equal(shortenPlaceLabel('Nomor 12, Jalan Contoh, Kota'), 'Nomor 12, Jalan Contoh');
  assert.equal(shortenPlaceLabel('#7, Jalan Contoh, Kota'), '#7, Jalan Contoh');
  assert.equal(shortenPlaceLabel('5, Jalan Contoh, Kota'), '5, Jalan Contoh');
  assert.equal(shortenPlaceLabel('12A, Jalan Contoh, Kota'), '12A, Jalan Contoh');
  assert.equal(shortenPlaceLabel('5-7, Jalan Contoh, Kota'), '5-7, Jalan Contoh');
  assert.equal(shortenPlaceLabel('5/7, Jalan Contoh, Kota'), '5/7, Jalan Contoh');
  assert.equal(shortenPlaceLabel('5 – 7, Jalan Contoh, Kota'), '5 – 7, Jalan Contoh');
});

test('house-number token rule: several number segments in a row are all kept up to the first name', () => {
  assert.equal(shortenPlaceLabel('5, 7, Jalan Contoh, Kota'), '5, 7, Jalan Contoh');
});

test('house-number token rule: only numbers (nothing to follow) keeps them all', () => {
  assert.equal(shortenPlaceLabel('No. 5'), 'No. 5');
  assert.equal(shortenPlaceLabel('5, 7'), '5, 7');
});

test('house-number token rule: a name with a number in it is not a house number', () => {
  assert.equal(shortenPlaceLabel('Studio 21, Jalan Contoh'), 'Studio 21');
  assert.equal(shortenPlaceLabel('Jalan Contoh No. 5, Kota'), 'Jalan Contoh No. 5');
  assert.equal(shortenPlaceLabel('Blok A5, Jalan Contoh'), 'Blok A5');
});

test('a very long first segment without a comma is returned whole (the pill truncates it with CSS)', () => {
  const long = 'Gedung '.repeat(40).trim();
  assert.equal(shortenPlaceLabel(long), long);
});

test('a result that would be empty falls back to the whole normalised label', () => {
  assert.equal(shortenPlaceLabel(',,'), ',,');
  assert.equal(shortenPlaceLabel(' , , '), ', ,');
});

test('repeated whitespace and newlines are normalised', () => {
  assert.equal(shortenPlaceLabel('  Balai \n  Contoh\t Yogyakarta ,\n Jalan   Contoh '), 'Balai Contoh Yogyakarta');
  assert.equal(shortenPlaceLabel('Balai\u00A0Contoh'), 'Balai Contoh');
});

test('idempotent: shortening twice changes nothing', () => {
  const inputs = [
    FULL,
    'Balai Contoh',
    'Online',
    ', Gedung A, Jalan Contoh',
    'Gedung A (Lantai 2, Sayap Barat), Jalan Contoh',
    'Gedung A (Lantai 2, Jalan Contoh',
    '東京タワー、港区',
    'No. 5, Jalan Contoh, Kota',
    '5, 7, Jalan Contoh, Kota',
    ',,',
    '',
  ];
  for (const input of inputs) {
    const once = shortenPlaceLabel(input);
    assert.equal(shortenPlaceLabel(once), once, input);
  }
});
