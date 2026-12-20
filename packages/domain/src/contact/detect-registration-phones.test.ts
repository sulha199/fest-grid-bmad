// Fictional fixtures only: captions, accounts and numbers are invented; numbers are in the +62 8xx range and belong to no one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectRegistrationPhones } from './detect-registration-phones.js';
import { normalizeCaption } from './normalize-caption.js';

const N1 = '+6281234567890';
const N2 = '+6281311112222';

test('registration cue gives role reg, source text', () => {
  assert.deepEqual(detectRegistrationPhones('Pendaftaran: 0812-3456-7890'), [{ e164: N1, role: 'reg', source: 'text' }]);
});

test('contact cue gives role cp', () => {
  assert.deepEqual(detectRegistrationPhones('CP: 0812-3456-7890'), [{ e164: N1, role: 'cp', source: 'text' }]);
});

test('registration cue wins over a contact cue in the same window', () => {
  assert.equal(detectRegistrationPhones('Daftar & info WA 081234567890')[0].role, 'reg');
});

test('a number with no cue is dropped, and the result exposes no name or window', () => {
  assert.deepEqual(detectRegistrationPhones('Lomba lari seru. 081234567890. Sampai jumpa!'), []);
  const [found] = detectRegistrationPhones('CP: 0812-3456-7890 (Budi)');
  assert.deepEqual(Object.keys(found).sort(), ['e164', 'role', 'source']);
});

test('a cue on the line above a number that starts its own line decides the role', () => {
  assert.equal(detectRegistrationPhones('Contact Person:\n0812-3456-7890')[0].role, 'cp');
});

test('a payment, bank, donation, channel or sponsor cue drops the number', () => {
  assert.deepEqual(detectRegistrationPhones('Transfer ke rekening BCA 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Donasi via OVO 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Join saluran WhatsApp 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Sponsor: 081234567890'), []);
});

test('a negative heading above a number that starts its own line drops it, unless a registration cue is there too', () => {
  assert.deepEqual(detectRegistrationPhones('Konfirmasi Donasi\n081234567890'), []);
  assert.equal(detectRegistrationPhones('Daftar & Donasi\n081234567890')[0].role, 'reg');
});

test('a recap caption (two distinct recap cues) yields nothing; one cue does not', () => {
  assert.deepEqual(detectRegistrationPhones('Terima kasih atas dukungan. Acara telah selesai. Info 081234567890'), []);
  assert.equal(detectRegistrationPhones('Terima kasih atas dukungan. Daftar 081234567890').length, 1);
});

test('landline, premium and non-Indonesian numbers are dropped (mobile only)', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar telp 021-555-0100'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar telp 0800 123 4567'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar 0812 345'), []);
});

test('two numbers give two entries; the same number twice gives one with the higher role', () => {
  const two = detectRegistrationPhones('Daftar 081234567890\nInfo 081311112222');
  assert.deepEqual(two.map((p) => p.e164), [N1, N2]);
  const same = detectRegistrationPhones('Info 081234567890\n\nDaftar lewat 081234567890');
  assert.deepEqual(same, [{ e164: N1, role: 'reg', source: 'text' }]);
  const lowerSecond = detectRegistrationPhones('Daftar 081234567890\n\n\n\n\n\n\n\nInfo 081234567890');
  assert.equal(lowerSecond[0].role, 'reg');
});

test('prefix forms: 62, +62, +62 with spaces and 0 all give the same E.164', () => {
  for (const written of ['6281234567890', '+6281234567890', '+62 812-3456-7890', '081234567890', '(+62) 812 3456 7890']) {
    assert.deepEqual(detectRegistrationPhones(`Daftar ${written}`).map((p) => p.e164), [N1], written);
  }
});

test('wa.me link forms give source wa-link and at least cp, even with no cue', () => {
  for (const link of [
    'https://wa.me/6281234567890',
    'wa.me//6281234567890',
    'https://wa.me/+62 812-3456-7890',
    'https://api.whatsapp.com/send?phone=6281234567890&text=hi',
    'https://web.whatsapp.com/send?phone=6281234567890'
  ]) {
    assert.deepEqual(detectRegistrationPhones(`Klik ${link}`).map((p) => [p.e164, p.source]), [[N1, 'wa-link']], link);
  }
  assert.equal(detectRegistrationPhones('https://wa.me/6281234567890')[0].role, 'cp');
  assert.equal(detectRegistrationPhones('Daftar https://wa.me/6281234567890')[0].role, 'reg');
});

test('a wa.me link next to a payment cue is dropped; a link with a landline or a group invite gives nothing', () => {
  assert.deepEqual(detectRegistrationPhones('Donasi https://wa.me/6281234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar https://wa.me/62215550100'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar https://chat.whatsapp.com/AbCdEf123'), []);
});

test('a number found both as a link and as text gives two entries, one per source', () => {
  const found = detectRegistrationPhones('Daftar 081234567890\nChat https://wa.me/6281234567890');
  assert.deepEqual(found.map((p) => p.source).sort(), ['text', 'wa-link']);
});

test('a number inside a wa.me link is not read twice as text', () => {
  assert.equal(detectRegistrationPhones('Daftar https://wa.me/081234567890').length, 1);
});

test('NFKC and zero-width input is normalised before matching', () => {
  assert.deepEqual(detectRegistrationPhones('𝗗𝗮𝗳𝘁𝗮𝗿: 𝟬𝟴𝟭𝟮​𝟯𝟰𝟱𝟲​𝟳𝟴𝟵𝟬').map((p) => p.e164), [N1]);
  assert.equal(normalizeCaption('a–b­c'), 'a-bc');
});

test('a cue inside a URL on the same line is ignored', () => {
  assert.deepEqual(detectRegistrationPhones('https://example.com/daftar 081234567890'), []);
});

test('a number embedded in a longer digit run or word is not read', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar kode A0812345678901234'), []);
});

test('a digit run the library does not accept as a valid number is dropped', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar 08123456789012'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar 0800000000'), []);
});

test('a foreign number is not a registration phone (Indonesian +62 mobile only)', () => {
  assert.deepEqual(detectRegistrationPhones('Pendaftaran: +60 12-345 6789'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar https://wa.me/60123456789'), []);
});

test('digits after a wa.me number and a space do not join the number', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar wa.me/6281234567890 12 Desember'), [{ e164: N1, role: 'reg', source: 'wa-link' }]);
});

// Review round 2 (Story 12.8).
test('a registration-deadline caption is not a recap ("hari terakhir" is not a recap cue)', () => {
  assert.deepEqual(
    detectRegistrationPhones('Hari terakhir pendaftaran! Kemarin sudah 200 peserta, CP 0812-3456-7890'),
    [{ e164: N1, role: 'reg', source: 'text' }]
  );
});

test('a dot-prefixed number and the "+62 (0)812" form are detected', () => {
  assert.equal(detectRegistrationPhones('Daftar Telp.0812-3456-7890')[0].e164, N1);
  assert.equal(detectRegistrationPhones('Daftar WA +62 (0)812 3456 7890')[0].e164, N1);
});

test('a wa.me number does not take a 3 or 4 digit follower', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar wa.me/628123456789 500 peserta'), [{ e164: '+628123456789', role: 'reg', source: 'wa-link' }]);
  assert.deepEqual(detectRegistrationPhones('Daftar wa.me/628123456789 2026'), [{ e164: '+628123456789', role: 'reg', source: 'wa-link' }]);
});

test('review round 3: the nearest cue decides, so a payee number on a registration line is not a Register phone', () => {
  assert.deepEqual(detectRegistrationPhones('Pendaftaran: transfer ke DANA 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar lewat form. Biaya via transfer DANA 081234567890'), []);
  // A registration cue nearer than the payment cue still wins.
  assert.equal(detectRegistrationPhones('Transfer DANA lalu daftar 081234567890')[0].role, 'reg');
  assert.equal(detectRegistrationPhones('Daftar: 081234567890 (bayar nanti)')[0].role, 'reg');
});

test('review round 3: two numbers on one line each keep their own label', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar: 0812-3456-7890 | Donasi: 0813-1111-2222'), [{ e164: N1, role: 'reg', source: 'text' }]);
  assert.deepEqual(detectRegistrationPhones('Daftar: 0812-3456-7890 Donasi: 0813-1111-2222'), [{ e164: N1, role: 'reg', source: 'text' }]);
  assert.deepEqual(detectRegistrationPhones('Donasi: 0813-1111-2222 | Daftar: 0812-3456-7890'), [{ e164: N1, role: 'reg', source: 'text' }]);
  // Two numbers that share one label ("CP: A / B") both keep it.
  assert.deepEqual(
    detectRegistrationPhones('CP: 0812-3456-7890 / 0813-1111-2222').map((p) => [p.e164, p.role]),
    [
      [N1, 'cp'],
      [N2, 'cp']
    ]
  );
  // The same holds for a wa.me link next to a donation number.
  assert.deepEqual(detectRegistrationPhones('Daftar: wa.me/6281234567890 | Donasi: 0813-1111-2222').map((p) => [p.e164, p.source]), [[N1, 'wa-link']]);
});

test('review round 3: a cue after the number counts, and the nearest one decides', () => {
  assert.equal(detectRegistrationPhones('0812-3456-7890 untuk daftar')[0].role, 'reg');
  assert.equal(detectRegistrationPhones('0812-3456-7890 (admin)')[0].role, 'cp');
  assert.deepEqual(detectRegistrationPhones('0812-3456-7890 (donasi)'), []);
  assert.equal(detectRegistrationPhones('Daftar 0812-3456-7890 (donasi lewat rekening)')[0].role, 'reg');
  assert.equal(detectRegistrationPhones('Donasi? daftar dulu 0812-3456-7890')[0].role, 'reg');
});

// Review round 4 (Story 12.8). Fictional captions.
test('round 4: a number with a spaced dash, or written with keycap digits, is detected', () => {
  assert.deepEqual(detectRegistrationPhones('Daftar WA 0812 - 3456 - 7890'), [{ e164: N1, role: 'reg', source: 'text' }]);
  assert.deepEqual(detectRegistrationPhones('CP: +62 812 - 3456 - 7890').map((p) => p.e164), [N1]);
  const keycaps = (digits: string): string => [...digits].map((d) => `${d}️⃣`).join('');
  assert.deepEqual(detectRegistrationPhones(`Daftar ${keycaps('081234567890')}`).map((p) => p.e164), [N1]);
  assert.deepEqual(detectRegistrationPhones(`Daftar ${[...'081234567890'].map((d) => `${d}⃣`).join(' ')}`).map((p) => p.e164), [N1]);
  // Not a number: a spaced dash between short groups that are not a mobile number, and a keycap run that is too short.
  assert.deepEqual(detectRegistrationPhones('Daftar 0812 - 345'), []);
  assert.deepEqual(detectRegistrationPhones(`Daftar ${keycaps('08123')}`), []);
});

test('round 4: a cue after the number that starts the next item does not drop the number', () => {
  assert.deepEqual(detectRegistrationPhones('CP: Budi 0812 3456 7890 Sponsor: PT Maju'), [{ e164: N1, role: 'cp', source: 'text' }]);
  assert.deepEqual(detectRegistrationPhones('Hubungi kami 0812 3456 7890 untuk kerjasama sponsor'), [{ e164: N1, role: 'cp', source: 'text' }]);
  // A cue right behind the number still describes it, and one before it always did.
  assert.deepEqual(detectRegistrationPhones('Hubungi 0812 3456 7890 (DANA)'), []);
  assert.deepEqual(detectRegistrationPhones('Hubungi 0812 3456 7890 sponsor'), []);
  assert.deepEqual(detectRegistrationPhones('Sponsor CP 0812 3456 7890'), []);
  // With no registration or contact cue at all, a later payment word is the only evidence, as before.
  assert.deepEqual(detectRegistrationPhones('0812 3456 7890 sedekah'), []);
});

test('round 4: dana, jago and rek are payment cues only in a payment context', () => {
  assert.deepEqual(detectRegistrationPhones('Pendaftaran: Dana 081234567890'), [{ e164: N1, role: 'reg', source: 'text' }]);
  assert.deepEqual(detectRegistrationPhones('Kontak: Jago 081234567890').map((p) => p.e164), [N1]);
  assert.deepEqual(detectRegistrationPhones('Daftar: Rek 081234567890').map((p) => p.e164), [N1]);
  // In a payment context they drop the number.
  assert.deepEqual(detectRegistrationPhones('Daftar: bayar ke Dana 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar lewat jago 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar info\nDANA: 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar info\nDana 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar (Dana) 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar no rek 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Daftar 081234567890 Dana: Budi'), [{ e164: N1, role: 'reg', source: 'text' }]);
});

test('round 4: two weak recap cues are not a recap, a weak and a strong one are', () => {
  assert.deepEqual(
    detectRegistrationPhones('Terima kasih atas antusiasmenya! Kemarin sudah 200 pendaftar. Yuk daftar: 0812 3456 7890'),
    [{ e164: N1, role: 'reg', source: 'text' }]
  );
  assert.deepEqual(detectRegistrationPhones('Kemarin acara telah berlangsung. Info 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Dokumentasi acara kemarin sudah tersedia. Info 081234567890'), []);
  assert.deepEqual(detectRegistrationPhones('Selamat kepada para pemenang. Terima kasih kepada semua. Info 081234567890'), []);
  // A strong cue alone is not a recap.
  assert.equal(detectRegistrationPhones('Acara telah berlangsung tahun lalu, daftar 081234567890').length, 1);
});

// Review round 5, patches 1 and 2 (Story 12.8). Fictional captions.
test('round 5: digits after a sentence break, a dash plus a word or another group never join the number', () => {
  const only = (caption: string): string[] => detectRegistrationPhones(caption).map((p) => p.e164);
  // The number is exactly what is written: 0812-3456-789 is +6281234567 89, not the number with the "2" of the next sentence.
  assert.deepEqual(only('Daftar 0812-3456-789. 2 hari lagi'), ['+628123456789']);
  assert.deepEqual(only('Daftar 0812 3456 7890 - 5K Run'), [N1]);
  assert.deepEqual(only('WA 0812-3456-789 - 10 Des'), ['+628123456789']);
  assert.deepEqual(only('Daftar 0812-3456-7890 - 100 peserta'), [N1]);
  assert.deepEqual(only('Daftar 0812 - 3456 - 7890 - 5K Run'), [N1]);
  assert.deepEqual(only('Daftar 0812 - 3456 - 7890. 2 hari lagi'), [N1]);
  // A padded dash is a joiner only when every gap of the number is padded and the groups have 3 or 4 digits: a mixed or short form is no number.
  assert.deepEqual(only('Daftar 0812-3456 - 7890'), []);
  assert.deepEqual(only('Daftar 0812 - 3456 - 78'), []);
  // The padded forms still work.
  assert.deepEqual(only('Daftar 0812 - 345 - 6789'), ['+628123456789']);
  assert.deepEqual(only('Daftar 0812 . 3456 . 7890'), [N1]);
});

test('round 5: a number glued to a letter, an underscore or a plus is detected', () => {
  const only = (caption: string): string[] => detectRegistrationPhones(caption).map((p) => p.e164);
  assert.deepEqual(only('Daftar WA081234567890'), [N1]);
  assert.deepEqual(only('CP:Budi081234567890'), [N1]);
  assert.deepEqual(only('Daftar_081234567890'), [N1]);
  assert.deepEqual(only('Telp+6281234567890'), [N1]);
  assert.deepEqual(only('Daftar ke6281234567890'), [N1]);
  assert.deepEqual(only('Daftar wa0812-3456-7890'), [N1]);
  assert.deepEqual(only('Daftar 081234567890wa'), [N1]);
  // Digits glued before the number are still no number start, and a payment word glued to the number still drops it.
  assert.deepEqual(only('Daftar 9081234567890'), []);
  assert.deepEqual(only('Transfer_081234567890'), []);
});
