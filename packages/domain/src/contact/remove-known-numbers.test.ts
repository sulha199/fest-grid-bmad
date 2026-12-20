import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeKnownNumbers } from './remove-known-numbers.js';
import { toIndonesianE164Shape } from './patterns.js';

const KNOWN = '+6281234567890';

test('removeKnownNumbers: no known numbers leaves the text alone', () => {
  assert.equal(removeKnownNumbers('CP 0812-3456-7890', []), 'CP 0812-3456-7890');
});

test('removeKnownNumbers: every written form of a known number is removed', () => {
  for (const written of ['081234567890', '0812-3456-7890', '+62 812-3456-7890', '6281234567890', '0812.3456.7890']) {
    assert.equal(removeKnownNumbers(`CP ${written} ya`, [KNOWN]), 'CP [removed] ya', written);
  }
});

test('removeKnownNumbers: a known number inside a wa.me link is removed with the link', () => {
  assert.equal(removeKnownNumbers('chat https://wa.me/6281234567890?text=hi', [KNOWN]), 'chat [removed]');
});

test('removeKnownNumbers: another number and a wa.me link to another number stay', () => {
  const text = 'Kantor (021) 555-0100, CP 0813-1111-2222, https://wa.me/6281311112222';
  assert.equal(removeKnownNumbers(text, [KNOWN]), text);
});

test('toIndonesianE164Shape: 0, 62 and +62 prefixes agree', () => {
  assert.equal(toIndonesianE164Shape('0812 3456 7890'), '+6281234567890');
  assert.equal(toIndonesianE164Shape('62 812-3456-7890'), '+6281234567890');
  assert.equal(toIndonesianE164Shape('+62 8123456 7890'), '+6281234567890');
});

// Review round 2 (Story 12.8).
import { removeIndonesianMobileNumbers } from './remove-known-numbers.js';

test('a number written with full-width digits or zero-width characters is found on the normalized text', () => {
  assert.equal(removeKnownNumbers('CP ０８１２３４５６７８９０ ya', [KNOWN]), 'CP [removed] ya');
  assert.equal(removeKnownNumbers('CP 0812​3456​7890 ya', [KNOWN]), 'CP [removed] ya');
  // Nothing removed: the original, with its original characters, comes back.
  const other = 'Kantor ０２１－５５５０１２３';
  assert.equal(removeKnownNumbers(other, [KNOWN]), other);
});

test('a trimmed wa.me tail stays as text', () => {
  assert.equal(removeKnownNumbers('wa.me/628123456789 500 peserta', ['+628123456789']), '[removed] 500 peserta');
});

test('removeIndonesianMobileNumbers removes every mobile number (also a dropped one) and keeps landlines', () => {
  assert.equal(removeIndonesianMobileNumbers('Kantor 021-555-0123, WA 0813-1111-2222, wa.me/6281234567890'), 'Kantor 021-555-0123, WA [removed], [removed]');
  assert.equal(removeIndonesianMobileNumbers('Telp.0812-3456-7890'), 'Telp.[removed]');
  assert.equal(removeIndonesianMobileNumbers('Kantor 021-555-0123'), 'Kantor 021-555-0123');
});

test('review round 4: a spaced-dash or keycap mobile number leaves contactInfo too, an office landline stays', () => {
  assert.equal(removeIndonesianMobileNumbers('WA 0812 - 3456 - 7890, kantor (021) 555-0100'), 'WA [removed], kantor (021) 555-0100');
  assert.equal(removeKnownNumbers('WA 0812 - 3456 - 7890', ['+6281234567890']), 'WA [removed]');
  assert.equal(removeIndonesianMobileNumbers('WA 0️⃣8️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣0️⃣'), 'WA [removed]');
});

test('review round 5: contactInfo loses a glued number, and the digits after a number stay', () => {
  assert.equal(removeIndonesianMobileNumbers('WA081234567890'), 'WA[removed]');
  assert.equal(removeIndonesianMobileNumbers('CP:Budi081234567890, kantor (021) 555-0100'), 'CP:Budi[removed], kantor (021) 555-0100');
  assert.equal(removeIndonesianMobileNumbers('Telp+6281234567890'), 'Telp[removed]');
  assert.equal(removeKnownNumbers('Daftar_081234567890', [KNOWN]), 'Daftar_[removed]');
  assert.equal(removeIndonesianMobileNumbers('WA 0812-3456-789. 2 hari'), 'WA [removed]. 2 hari');
  assert.equal(removeIndonesianMobileNumbers('WA 0812 3456 7890 - 5K Run'), 'WA [removed] - 5K Run');
  assert.equal(removeKnownNumbers('WA 0812 3456 7890 - 5K Run', [KNOWN]), 'WA [removed] - 5K Run');
});
