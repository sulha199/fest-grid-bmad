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
