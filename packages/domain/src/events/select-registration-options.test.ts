import { test } from 'node:test';
import assert from 'node:assert';
import {
  MAX_REGISTRATION_OPTION_URL_BYTES,
  REGISTRATION_LABEL_CUES,
  REGISTRATION_LINK_PATHS,
  REGISTRATION_PATH_CUES,
  REGISTRATION_PLATFORM_HINTS,
  getDestinationHost,
  selectRegistrationOptions,
  toRegistrationOptionPreview,
  type RegistrationOptionDraft
} from './select-registration-options.js';

const urls = (drafts: RegistrationOptionDraft[]) => drafts.map((d) => d.url);

test('selectRegistrationOptions - every platform hint qualifies on its own', () => {
  for (const host of REGISTRATION_PLATFORM_HINTS) {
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

const OLD_GROUP = ['forms.gle','forms.office.com','typeform.com','tally.so','jotform.com','eventbrite.com','eventbrite.co.id','tiket.com','loket.com','kiostix.com','goersapp.com','yesplis.com','lu.ma','meetup.com','ticketmaster.com','bookmyshow.com'];
const NAMED_GROUP = ['artatix.co.id','findtix.id','evogate.id','snaptix.id','book101.com','qrtour.id','wootix.id','aftereo.com','goers.co'];
const GROUP_A = ['loket.com','kiostix.com','go-tix.id','eventbrite.com','yesplis.com','megatix.co.id','goersapp.com','tribunbooking.com','karcis.id','tix.id','eventori.id','agendakota.id','sistic.com.sg','ticketmaster.sg','peatix.com','ticket2u.com.my','cloudjoi.com','allticket.com','thaiticketmajor.com','ticketmelon.com','eventpop.me','ticketbox.vn','smtickets.com','ticketnet.com.ph','tiptip.co','cognitix.id','serenic.id','tixspot.id','mytix.id','belitiket.id','tiketbox.com','tiketevent.id','rajakarcis.com','karcisbola.com','jogjatix.id','karciskita.id','eventkampus.com','raceid.com','run.id','indorace.com','pandarasports.com','imroadrunner.com','cause.id','99virtualrace.com'];

test('REGISTRATION_PLATFORM_HINTS - is exactly the union of the three groups, 64 hosts, clean', () => {
  const expected = new Set([...OLD_GROUP, ...NAMED_GROUP, ...GROUP_A]);
  assert.strictEqual(GROUP_A.length, 44);
  assert.strictEqual(expected.size, 64);
  assert.strictEqual(REGISTRATION_PLATFORM_HINTS.length, 64);
  assert.deepStrictEqual(new Set(REGISTRATION_PLATFORM_HINTS), expected);
  for (const host of REGISTRATION_PLATFORM_HINTS) {
    assert.ok(host === host.toLowerCase() && !host.includes('/') && !host.includes(':') && !host.startsWith('www.'), host);
  }
});

test('REGISTRATION_PLATFORM_HINTS - general shops and portals are not host hints, and a plain shop link is not picked', () => {
  for (const host of ['shopee.co.id', 'tokopedia.com', 'blibli.com', 'glints.com', 'kitabisa.com', 'lynk.id', 'mayar.id']) {
    assert.ok(!REGISTRATION_PLATFORM_HINTS.includes(host), host);
    assert.deepStrictEqual(selectRegistrationOptions([{ url: `https://${host}/acme-shop`, label: 'Toko' }], undefined), [], host);
  }
});

test('REGISTRATION_LINK_PATHS - tokopedia.com/events and dicoding.com/events qualify, near misses do not', () => {
  assert.ok(REGISTRATION_LINK_PATHS.some((e) => e.host === 'tokopedia.com' && e.pathPrefix === '/events'));
  const picked = selectRegistrationOptions(
    [
      { url: 'https://tokopedia.com/events' },
      { url: 'https://www.tokopedia.com/events/acme' },
      { url: 'https://dicoding.com/events/acme' },
      { url: 'https://academy.dicoding.com/events' }
    ],
    undefined
  );
  assert.strictEqual(picked.length, 4);
  const missed = selectRegistrationOptions(
    [
      { url: 'https://tokopedia.com/eventsx' },
      { url: 'https://tokopedia.com/' },
      { url: 'https://tokopedia.com/acme-shop' },
      { url: 'https://dicoding.com/eventsx' },
      { url: 'https://dicoding.com/academies' }
    ],
    undefined
  );
  assert.deepStrictEqual(missed, []);
});

test('REGISTRATION_PATH_CUES - the 18 words, each alone in a path, upper-case, with separators and in a query', () => {
  assert.strictEqual(REGISTRATION_PATH_CUES.length, 18);
  for (const cue of REGISTRATION_PATH_CUES) {
    for (const url of [
      `https://acme.example.test/${cue}`,
      `https://acme.example.test/${cue.toUpperCase()}`,
      `https://acme.example.test/${cue}-now`,
      `https://acme.example.test/e/${cue}_1`,
      `https://acme.example.test/x?step=${cue}&y=1`,
      `https://acme.example.test/x?${cue}`
    ]) {
      assert.deepStrictEqual(urls(selectRegistrationOptions([{ url }], undefined)), [url], url);
    }
  }
});

test('path signal - a word inside a longer word, only in the host, only in the fragment or a root URL is not picked', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://acme.example.test/joint' },
      { url: 'https://acme.example.test/ordering' },
      { url: 'https://acme.example.test/information' },
      { url: 'https://acme.example.test/form2' },
      { url: 'https://acme.example.test/buyer?applying=1' },
      { url: 'https://register.example.test/about' },
      { url: 'https://join.example.test/' },
      { url: 'https://acme.example.test/about#daftar' },
      { url: 'https://acme.example.test/' },
      { url: 'https://acme.example.test' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('no signal - informational labels on unknown hosts and a link hub without a label are not picked', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://acme.example.test/guide', label: 'Guidebook' },
      { url: 'https://acme.example.test/about', label: 'Info' },
      { url: 'https://acme.example.test/home', label: 'Website' },
      { url: 'https://linktr.ee/acme' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('three signals - a shortener or hub is picked with a label and an unlabelled platform link is picked', () => {
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://bit.example.test/x1', label: 'Daftar di sini' }], undefined).length, 1);
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://bit.example.test/x1' }], undefined).length, 0);
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://tix.id/' }], undefined).length, 1);
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://acme.example.test/' }], undefined).length, 0);
});

test('superset - every input the old rule picked is still picked (frozen literals)', () => {
  const oldHosts = ['forms.gle','forms.office.com','typeform.com','tally.so','jotform.com','eventbrite.com','eventbrite.co.id','tiket.com','loket.com','kiostix.com','goersapp.com','yesplis.com','lu.ma','meetup.com','ticketmaster.com','bookmyshow.com'];
  const oldCues = ['daftar','pendaftaran','registrasi','register','registration','rsvp','tiket','ticket','tickets','beli','pesan','booking','reservasi','reserve','sign up','signup','join','gabung','ikuti','form','formulir'];
  assert.strictEqual(oldHosts.length, 16);
  assert.strictEqual(oldCues.length, 21);
  for (const host of oldHosts) {
    assert.strictEqual(selectRegistrationOptions([{ url: `https://${host}/x1` }], undefined).length, 1, host);
    assert.strictEqual(selectRegistrationOptions([{ url: `https://m.${host}/x1` }], undefined).length, 1, host);
  }
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://docs.google.com/forms/d/e/abc/viewform' }], undefined).length, 1);
  for (const cue of oldCues) {
    assert.strictEqual(selectRegistrationOptions([{ url: 'https://acme.example.test/x1', label: cue }], undefined).length, 1, cue);
  }
});

test('wa.me-style links stay out even with a path word, a query word or a label', () => {
  const result = selectRegistrationOptions(
    [
      { url: 'https://wa.me/daftar', label: 'Daftar' },
      { url: 'https://wa.me/000?text=daftar' },
      { url: 'https://api.whatsapp.com/send?text=register' },
      { url: 'https://wa.link/join' }
    ],
    undefined
  );
  assert.deepStrictEqual(result, []);
});

test('malformed percent-escapes never throw; a valid escape that spells a cue matches', () => {
  for (const tail of ['%', '%zz', '%E0%A4%A']) {
    assert.deepStrictEqual(selectRegistrationOptions([{ url: `https://acme.example.test/a${tail}` }], undefined), [], tail);
    assert.deepStrictEqual(selectRegistrationOptions([{ url: `https://acme.example.test/x?q=${tail}` }], undefined), [], tail);
    assert.strictEqual(selectRegistrationOptions([{ url: `https://acme.example.test/daftar${tail}` }], undefined).length, 1, tail);
    assert.strictEqual(selectRegistrationOptions([{ url: `https://acme.example.test/x?q=${tail}&join=1` }], undefined).length, 1, tail);
  }
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://acme.example.test/%64aftar' }], undefined).length, 1);
});

test('a path-signal link keeps the 2000-byte limit and the caption source; two signals make one option', () => {
  const prefix = 'https://acme.example.test/daftar/';
  const atLimit = prefix + 'a'.repeat(MAX_REGISTRATION_OPTION_URL_BYTES - prefix.length);
  const tooLong = prefix + 'b'.repeat(2500);
  assert.deepStrictEqual(urls(selectRegistrationOptions([{ url: tooLong }, { url: atLimit }], undefined)), [atLimit]);
  const [fromCaption] = selectRegistrationOptions([{ url: 'https://acme.example.test/daftar' }], 'lihat acme.example.test/daftar');
  assert.deepStrictEqual([fromCaption?.source, fromCaption?.lowConfidence], ['CAPTION', false]);
  const both = selectRegistrationOptions([{ url: 'https://tix.id/daftar', label: 'Daftar' }, { url: 'https://tix.id/daftar/' }], undefined);
  assert.deepStrictEqual(both.map((d) => [d.url, d.label]), [['https://tix.id/daftar', 'Daftar']]);
  const filled = selectRegistrationOptions([{ url: 'https://tix.id/daftar' }, { url: 'https://tix.id/daftar/', label: 'Daftar' }], undefined);
  assert.deepStrictEqual(filled.map((d) => [d.url, d.label]), [['https://tix.id/daftar', 'Daftar']]);
});

test('label alone - a cue in the label picks a link on an unknown host with no path word', () => {
  const result = selectRegistrationOptions([{ url: 'https://acme.example.test/page-one', label: 'Daftar sekarang' }], undefined);
  assert.deepStrictEqual(urls(result), ['https://acme.example.test/page-one']);
});

test('a valid escape is decoded even when another escape in the same URL is malformed', () => {
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://acme.example.test/%64aftar/%' }], undefined).length, 1);
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://acme.example.test/x?a=%zz&b=%6Aoin' }], undefined).length, 1);
});

test('host-and-path entries match the path in any letter case', () => {
  assert.strictEqual(selectRegistrationOptions([{ url: 'https://tokopedia.com/Events/acme' }], undefined).length, 1);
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
