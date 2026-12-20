// Fictional fixtures only: the numbers are in the +62 8xx range and belong to no one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REMOVED, scrubContactData } from './scrub-contact-data.js';

const cases: Array<[string, string, string]> = [
  ['plain 08', 'Daftar via 081234567890 ya', `Daftar via ${REMOVED} ya`],
  ['dashed', 'CP: 0812-3456-7890 (Budi)', `CP: ${REMOVED} (Budi)`],
  ['+62 spaced', 'WA +62 812-3456-7890', `WA ${REMOVED}`],
  ['62 no plus', 'hubungi 6281234567890', `hubungi ${REMOVED}`],
  ['dotted', 'telp 0812.3456.7890', `telp ${REMOVED}`],
  ['wa.me link', 'klik https://wa.me/6281234567890?text=Halo untuk daftar', `klik ${REMOVED} untuk daftar`],
  ['wa.me with plus and space', 'https://wa.me/+62 812-3456-7890', REMOVED],
  ['group invite', 'join https://chat.whatsapp.com/AbCdEf123', `join ${REMOVED}`],
  ['email', 'kirim ke panitia@example.com sekarang', `kirim ke ${REMOVED} sekarang`],
  ['bank account', 'BSI 7256587372 a/n Yayasan', `BSI ${REMOVED} a/n Yayasan`],
  ['amount with dots is kept', 'Prizepool Rp. 50.000.000 dan HTM Rp150.000', 'Prizepool Rp. 50.000.000 dan HTM Rp150.000'],
  ['amount with k is kept', 'Daftar mulai 25K / team', 'Daftar mulai 25K / team'],
  ['date is kept', 'Tanggal 2026-11-14, 08.30-12.00 WIB', 'Tanggal 2026-11-14, 08.30-12.00 WIB'],
  ['year range is kept', 'Pendaftaran 10 September - 29 Oktober 2026', 'Pendaftaran 10 September - 29 Oktober 2026'],
  ['date and time is kept', 'Mulai 20-12-2026 08:00 WIB', 'Mulai 20-12-2026 08:00 WIB'],
  ['year-first date and time is kept', 'Mulai 2026-12-20 08:00 WIB', 'Mulai 2026-12-20 08:00 WIB'],
  ['spaced amount after Rp is kept', 'Hadiah Rp 150 000 000 total', 'Hadiah Rp 150 000 000 total'],
  ['spaced amount after IDR is kept', 'Hadiah IDR 150 000 000', 'Hadiah IDR 150 000 000'],
  ['text with no hit keeps its characters', 'Fun Run™ … 5K – 10K', 'Fun Run™ … 5K – 10K'],
  ['handle with digits', 'DM @promo081234567890', `DM ${REMOVED}`],
  ['math-bold digits and letters', '𝗪𝗔: 𝟬𝟴𝟭𝟮𝟯𝟰𝟱𝟲𝟳𝟴𝟵𝟬', `WA: ${REMOVED}`],
  ['zero-width inside number', '0812​3456​7890', REMOVED],
  ['message template with a number', 'Halo, saya mau daftar atas nama [Nama], HP 0812-3456-7890', `Halo, saya mau daftar atas nama [Nama], HP ${REMOVED}`],
  ['two numbers', '0812-3456-7890 / 0813-1111-2222', `${REMOVED} / ${REMOVED}`],
  ['ordinary text untouched', 'Gratis untuk 100 pendaftar pertama', 'Gratis untuk 100 pendaftar pertama']
];

for (const [name, input, expected] of cases) {
  test(`scrubContactData: ${name}`, () => {
    assert.equal(scrubContactData(input).text, expected);
  });
}

test('scrubContactData counts the removed hits and is idempotent', () => {
  const first = scrubContactData('0812-3456-7890 / panitia@example.com');
  assert.equal(first.removed, 2);
  assert.deepEqual(scrubContactData(first.text), { text: first.text, removed: 0 });
});

test('scrubContactData: digits after a wa.me number and a space stay', () => {
  assert.equal(scrubContactData('daftar wa.me/6281234567890 12 Desember').text, `daftar ${REMOVED} 12 Desember`);
});

// Review round 2 (Story 12.8).
test('a dot before the number does not hide it (the one PHONE_RE shape)', () => {
  assert.equal(scrubContactData('Telp.0812-3456-7890 ya').text, `Telp.${REMOVED} ya`);
  assert.equal(scrubContactData('CP.081234567890').text, `CP.${REMOVED}`);
  assert.equal(scrubContactData('No.62 812 3456 7890').text, `No.${REMOVED}`);
});

test('the written-out trunk zero "+62 (0)812" is removed whole', () => {
  assert.equal(scrubContactData('WA +62 (0)812 3456 7890 ya').text, `WA ${REMOVED} ya`);
});

test('a wa.me number stops before a follower that cannot belong to it (3 and 4 digits)', () => {
  assert.equal(scrubContactData('wa.me/628123456789 500 peserta').text, `${REMOVED} 500 peserta`);
  assert.equal(scrubContactData('wa.me/628123456789 2026 ini').text, `${REMOVED} 2026 ini`);
  // A spaced number still goes whole.
  assert.equal(scrubContactData('wa.me/+62 812 3456 7890 ya').text, `${REMOVED} ya`);
});

test('a run that only starts like a date is removed; a whole date with an hour is kept', () => {
  assert.equal(scrubContactData('Bank 2026 12 34 5678 90').text, `Bank ${REMOVED}`);
  assert.equal(scrubContactData('Bank 2026 12 31 5678 90').text, `Bank ${REMOVED}`);
  assert.equal(scrubContactData('Mulai 20-12-2026 08:00 WIB').text, 'Mulai 20-12-2026 08:00 WIB');
  assert.equal(scrubContactData('Mulai 2026-11-14 08.30').text, 'Mulai 2026-11-14 08.30');
});

test('a range of amounts without a currency marker is a price, not a number', () => {
  assert.equal(scrubContactData('HTM 100000-150000').text, 'HTM 100000-150000');
  assert.equal(scrubContactData('ticketPrice 75000-100000').removed, 0);
  // Three groups stay an account-like number.
  assert.equal(scrubContactData('Rek 1234-5678-9012').text, `Rek ${REMOVED}`);
});

test('review round 3: a handle with a date or year suffix is kept; one with a mobile number is removed', () => {
  assert.equal(scrubContactData('@festival20261220').text, '@festival20261220');
  assert.equal(scrubContactData('@run_2026_1220').removed, 0);
  assert.equal(scrubContactData('@promo6281234567890').text, REMOVED);
  assert.equal(scrubContactData('DM @promo081234567890 ya').text, `DM ${REMOVED} ya`);
});

test('review round 3: an id after a slash in a URL is not a number, a plain run still is', () => {
  assert.equal(scrubContactData('https://other.example/events/123456789012').removed, 0);
  assert.equal(scrubContactData('rek 123456789012').text, `rek ${REMOVED}`);
});

test('review round 3: a spaced price after "harga", "htm" or "tiket" is kept; the same run elsewhere is removed', () => {
  assert.equal(scrubContactData('Harga: 150 000 000').removed, 0);
  assert.equal(scrubContactData('HTM 1 500 000 000').removed, 0);
  assert.equal(scrubContactData('Tiket 150 000 000').removed, 0);
  assert.equal(scrubContactData('Ticket: 150 000 000').removed, 0);
  assert.equal(scrubContactData('Norek 150 000 000').removed, 1);
  assert.equal(scrubContactData('rek 150 000 000').removed, 1);
});

// Review round 4 (Story 12.8): spaced dashes and keycap digits. Fictional numbers.
test('round 4: a mobile number with a spaced dash or keycap digits is removed, and a range of amounts or dates is not', () => {
  assert.deepEqual(scrubContactData('Daftar WA 0812 - 3456 - 7890 ya'), { text: 'Daftar WA [removed] ya', removed: 1 });
  assert.equal(scrubContactData('WA 0️⃣8️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣0️⃣').text, 'WA [removed]');
  // Another long run with spaced dashes (a bank account) is removed too.
  assert.equal(scrubContactData('Rek 1234 - 5678 - 9012').text, 'Rek [removed]');
  // Ranges are not touched: two dates, two amounts, spaced thousands.
  for (const keep of ['Tanggal 20-12-2026 - 21-12-2026 di Bandung', 'Tiket 100000 - 150000 saja', 'Mulai 50 000 - 100 000 rupiah', 'Dibuka 20-12-2026 - 21-12-2026 19:00']) {
    assert.deepEqual(scrubContactData(keep), { text: keep, removed: 0 }, keep);
  }
});

// Review round 5, patches 1 and 2 (Story 12.8). Fictional numbers.
test('round 5: a number is removed as written, and the digits after it are never swallowed', () => {
  assert.deepEqual(scrubContactData('Daftar 0812-3456-789. 2 hari lagi'), { text: 'Daftar [removed]. 2 hari lagi', removed: 1 });
  assert.deepEqual(scrubContactData('Daftar 0812 3456 7890 - 5K Run'), { text: 'Daftar [removed] - 5K Run', removed: 1 });
  assert.deepEqual(scrubContactData('WA 0812-3456-789 - 10 Des'), { text: 'WA [removed] - 10 Des', removed: 1 });
  assert.deepEqual(scrubContactData('Daftar 0812 - 3456 - 7890 - 5K Run'), { text: 'Daftar [removed] - 5K Run', removed: 1 });
  // The same for another long run (a bank account): a short group after a spaced dash is not part of it.
  assert.deepEqual(scrubContactData('Rek 1234 5678 9012 - 5K Run'), { text: 'Rek [removed] - 5K Run', removed: 1 });
  assert.deepEqual(scrubContactData('Rek 1234 - 5678 - 9012. 2 hari'), { text: 'Rek [removed]. 2 hari', removed: 1 });
  // A spaced-dash run with a short group is not a number: nothing is removed.
  assert.deepEqual(scrubContactData('Kode 12 - 3456 - 7890 ya'), { text: 'Kode 12 - 3456 - 7890 ya', removed: 0 });
});

test('round 5: a number glued to a letter, an underscore or a plus is removed', () => {
  assert.equal(scrubContactData('Daftar WA081234567890').text, 'Daftar WA[removed]');
  assert.equal(scrubContactData('CP:Budi081234567890').text, 'CP:Budi[removed]');
  assert.equal(scrubContactData('Daftar_081234567890').text, 'Daftar_[removed]');
  assert.equal(scrubContactData('Telp+6281234567890').text, 'Telp[removed]');
  assert.equal(scrubContactData('wa0812-3456-7890').text, 'wa[removed]');
  assert.equal(scrubContactData('Daftar ke6281234567890').text, 'Daftar ke[removed]');
  // A digit glued before the number is part of a longer number: PHONE_RE leaves it (the long-run rule removes the run when it has 9 digits).
});
