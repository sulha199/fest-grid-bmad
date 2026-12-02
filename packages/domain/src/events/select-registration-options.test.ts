import { test } from 'node:test';
import assert from 'node:assert';
import {
  MAX_REGISTRATION_OPTION_URL_BYTES,
  REGISTRATION_LABEL_CUES,
  REGISTRATION_LINK_HOSTS,
  getDestinationHost,
  selectRegistrationOptions,
  toRegistrationOptionPreview,
  type RegistrationOptionDraft
} from './select-registration-options.js';

const urls = (drafts: RegistrationOptionDraft[]) => drafts.map((d) => d.url);

test('selectRegistrationOptions - every starting form and ticketing host qualifies', () => {
  for (const host of REGISTRATION_LINK_HOSTS) {
    const result = selectRegistrationOptions([{ url: `https://${host}/abc` }], undefined);
    assert.deepStrictEqual(urls(result), [`https://${host}/abc`], host);
  }
});

test('selectRegistrationOptions - a subdomain and a www. prefix of a listed host qualify', () => {
  const result = selectRegistrationOptions(
    [{ url: 'https://www.eventbrite.com/e/1' }, { url: 'https://acme.typeform.com/to/x' }],
    undefined
  );
  assert.strictEqual(result.length, 2);
});

test('selectRegistrationOptions - a host that only ends with a listed host name does not qualify', () => {
  assert.deepStrictEqual(selectRegistrationOptions([{ url: 'https://notforms.gle/abc' }], undefined), []);
});

test('selectRegistrationOptions - docs.google.com/forms qualifies, other Google Docs paths do not', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://docs.google.com/forms/d/e/abc/viewform' },
      { url: 'https://docs.google.com/forms' },
      { url: 'https://docs.google.com/document/d/abc' },
      { url: 'https://docs.google.com/formsx/abc' }
    ],
    undefined
  );
  assert.deepStrictEqual(urls(result), ['https://docs.google.com/forms/d/e/abc/viewform', 'https://docs.google.com/forms']);
});

test('selectRegistrationOptions - each label cue qualifies as a whole word, case-insensitive', () => {
  for (const cue of REGISTRATION_LABEL_CUES) {
    const result = selectRegistrationOptions([{ url: 'https://example.com/a', label: `Klik ${cue.toUpperCase()} sekarang` }], undefined);
    assert.strictEqual(result.length, 1, cue);
  }
});

test('selectRegistrationOptions - a cue with a space matches across extra whitespace', () => {
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://example.com/a', label: 'Sign   up here' }], undefined).length, 1);
});

test('selectRegistrationOptions - a cue inside a longer word does not qualify', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://example.com/a', label: 'Formal dress code' },
      { url: 'https://example.com/b', label: 'Joint venture' },
      { url: 'https://example.com/c', label: 'Prejoin' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('selectRegistrationOptions - plain Instagram, Linktree and website links without a cue do not qualify', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://instagram.com/acme', label: 'Instagram' },
      { url: 'https://linktr.ee/acme' },
      { url: 'https://acme.example', label: 'Website' }
    ],
    'acme'
  );
  assert.deepStrictEqual(result, []);
});

test('selectRegistrationOptions - WhatsApp links that carry a number are never a LINK, even with a registration label', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://wa.me/000', label: 'Daftar' },
      { url: 'https://api.whatsapp.com/send?phone=000', label: 'Daftar' },
      { url: 'https://wa.link/abc', label: 'Daftar' },
      { url: 'https://whatsapp.com/send?phone=000', label: 'Daftar' },
      { url: 'https://www.whatsapp.com/send/', label: 'Daftar' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('selectRegistrationOptions - a subdomain of a number-carrying WhatsApp host is dropped too (web.whatsapp.com/send, m.wa.me)', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://web.whatsapp.com/send?phone=000', label: 'Daftar' },
      { url: 'https://m.wa.me/000', label: 'Daftar' },
      { url: 'https://m.wa.link/abc', label: 'Daftar' },
      { url: 'https://forms.gle/ok', label: 'Daftar' }
    ],
    undefined
  );
  assert.deepStrictEqual(urls(result), ['https://forms.gle/ok']);
});

test('selectRegistrationOptions - a URL longer than the index limit is skipped, one at the limit is kept (it stays in events.links)', () => {
  const prefix = 'https://forms.gle/';
  const atLimit = prefix + 'a'.repeat(MAX_REGISTRATION_OPTION_URL_BYTES - prefix.length);
  const tooLong = prefix + 'b'.repeat(3000);
  const multiByte = prefix + 'é'.repeat(1200); // 1218 characters but about 2400 bytes: over the byte limit
  const result = selectRegistrationOptions(
    [
      { url: tooLong, label: 'Daftar' },
      { url: atLimit, label: 'Daftar' },
      { url: multiByte, label: 'Daftar' }
    ],
    undefined
  );
  assert.deepStrictEqual(urls(result), [atLimit]);
});

test('selectRegistrationOptions - a WhatsApp group invite (no number) is not dropped by the phone rule', () => {
  const result = selectRegistrationOptions([{ url: 'https://chat.whatsapp.com/abc', label: 'Join group' }], undefined);
  assert.deepStrictEqual(urls(result), ['https://chat.whatsapp.com/abc']);
  const other = selectRegistrationOptions([{ url: 'https://whatsapp.com/about', label: 'Join' }], undefined);
  assert.strictEqual(other.length, 1);
});

test('selectRegistrationOptions - javascript:, data:, relative and tel: URLs never reach an option', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'javascript:alert(1)', label: 'Daftar' },
      { url: 'data:text/html,x', label: 'Daftar' },
      { url: '/relative', label: 'Daftar' },
      { url: 'tel:+000', label: 'Daftar' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('selectRegistrationOptions - more than 10 links are capped by sanitizeEventLinks', () => {
  const links = Array.from({ length: 14 }, (_, i) => ({ url: `https://forms.gle/${i}` }));
  assert.strictEqual(selectRegistrationOptions(links, undefined).length, 10);
});

test('selectRegistrationOptions - empty and undefined link lists return []', () => {
  assert.deepStrictEqual(selectRegistrationOptions(undefined, 'caption'), []);
  assert.deepStrictEqual(selectRegistrationOptions([], 'caption'), []);
});

test('selectRegistrationOptions - the label is kept trimmed, or null when there is none', () => {
  const result = selectRegistrationOptions(
    [{ url: 'https://forms.gle/a', label: '  Daftar  ' }, { url: 'https://forms.gle/b' }],
    undefined
  );
  assert.deepStrictEqual(
    result.map((d) => d.label),
    ['Daftar', null]
  );
});

test('selectRegistrationOptions - a URL in the caption is CAPTION with full confidence', () => {
  const cases = [
    'Daftar di https://forms.gle/abc sekarang',
    'Daftar di https://forms.gle/abc?x=1 sekarang',
    'Daftar di forms.gle/abc sekarang',
    'Daftar di www.forms.gle/abc sekarang',
    'DAFTAR DI HTTPS://FORMS.GLE/ABC SEKARANG'
  ];
  for (const caption of cases) {
    const [draft] = selectRegistrationOptions([{ url: 'https://forms.gle/abc' }], caption);
    assert.deepStrictEqual([draft?.source, draft?.lowConfidence], ['CAPTION', false], caption);
  }
  const [withQuery] = selectRegistrationOptions([{ url: 'https://forms.gle/abc?utm=1' }], 'lihat forms.gle/abc');
  assert.strictEqual(withQuery?.source, 'CAPTION');
  const [withWww] = selectRegistrationOptions([{ url: 'https://www.forms.gle/abc/' }], 'lihat forms.gle/abc');
  assert.strictEqual(withWww?.source, 'CAPTION');
});

test('selectRegistrationOptions - a URL absent from the caption is IMAGE with low confidence', () => {
  const [draft] = selectRegistrationOptions([{ url: 'https://forms.gle/abc' }], 'no link here');
  assert.deepStrictEqual([draft?.type, draft?.source, draft?.lowConfidence], ['LINK', 'IMAGE', true]);
});

test('selectRegistrationOptions - an undefined caption and an empty caption are both IMAGE', () => {
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://forms.gle/abc' }], undefined)[0]?.source, 'IMAGE');
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://forms.gle/abc' }], '')[0]?.source, 'IMAGE');
});

test('selectRegistrationOptions - duplicates collapse by normalized URL, in source order, sharing the caption verdict', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://forms.gle/zzz' },
      { url: 'https://forms.gle/abc/' },
      { url: 'https://FORMS.gle/abc?utm=1', label: 'Daftar' },
      { url: 'https://forms.gle/abc' }
    ],
    'forms.gle/abc'
  );
  assert.deepStrictEqual(
    result.map((d) => [d.url, d.source, d.lowConfidence, d.label]),
    [
      ['https://forms.gle/zzz', 'IMAGE', true, null],
      ['https://forms.gle/abc/', 'CAPTION', false, 'Daftar']
    ]
  );
});

test('selectRegistrationOptions - a CAPTION duplicate stays CAPTION, a missing label stays null and a present one is kept', () => {
  const result = selectRegistrationOptions([{ url: 'https://forms.gle/abc' }, { url: 'https://forms.gle/abc/' }], 'forms.gle/abc');
  assert.deepStrictEqual(result.map((d) => [d.source, d.label]), [['CAPTION', null]]);
  const labelled = selectRegistrationOptions([{ url: 'https://forms.gle/abc', label: 'A' }, { url: 'https://forms.gle/abc/', label: 'B' }], undefined);
  assert.deepStrictEqual(labelled.map((d) => d.label), ['A']);
});

test('getDestinationHost - lower-case, www removed, null for garbage', () => {
  assert.strictEqual(getDestinationHost('https://WWW.Example.COM/path'), 'example.com');
  assert.strictEqual(getDestinationHost('https://forms.gle/a'), 'forms.gle');
  assert.strictEqual(getDestinationHost('not a url'), null);
});

test('toRegistrationOptionPreview - host only, no URL, masked phone null', () => {
  const preview = toRegistrationOptionPreview({
    type: 'LINK',
    url: 'https://www.forms.gle/secret-path?token=1',
    label: 'Daftar',
    source: 'IMAGE',
    lowConfidence: true
  });
  assert.deepStrictEqual(preview, {
    type: 'LINK',
    label: 'Daftar',
    destinationHost: 'forms.gle',
    maskedPhone: null,
    source: 'IMAGE',
    lowConfidence: true
  });
  assert.ok(!('url' in preview));
});
