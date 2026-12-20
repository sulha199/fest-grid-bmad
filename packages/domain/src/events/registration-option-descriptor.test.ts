import test from 'node:test';
import * as assert from 'node:assert';
import { LINK_HUB_HOSTS, LINK_SHORTENER_HOSTS } from './classify-destination-host.js';
import {
  maskPhoneE164,
  parseRegistrationOptionPublicId,
  toRegistrationOptionDescriptor,
  toRegistrationOptionPublicId,
  toSafeRegistrationLabel,
  type RegistrationOptionDescriptor
} from './registration-option-descriptor.js';

const UUID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

test('toRegistrationOptionPublicId and parseRegistrationOptionPublicId', async (t) => {
  await t.test('build the ro_ form with a lower-case uuid', () => {
    assert.strictEqual(toRegistrationOptionPublicId(UUID), `ro_${UUID}`);
    assert.strictEqual(toRegistrationOptionPublicId(UUID.toUpperCase()), `ro_${UUID}`);
  });

  await t.test('round trip', () => {
    assert.strictEqual(parseRegistrationOptionPublicId(toRegistrationOptionPublicId(UUID)), UUID);
  });

  await t.test('reject a bare uuid', () => {
    assert.strictEqual(parseRegistrationOptionPublicId(UUID), null);
  });

  await t.test('reject an upper-case form', () => {
    assert.strictEqual(parseRegistrationOptionPublicId(`ro_${UUID.toUpperCase()}`), null);
    assert.strictEqual(parseRegistrationOptionPublicId(`RO_${UUID}`), null);
  });

  await t.test('reject ro_ followed by junk, a prefix of a uuid or a trailing suffix', () => {
    assert.strictEqual(parseRegistrationOptionPublicId('ro_junk'), null);
    assert.strictEqual(parseRegistrationOptionPublicId('ro_'), null);
    assert.strictEqual(parseRegistrationOptionPublicId(`ro_${UUID.slice(0, 20)}`), null);
    assert.strictEqual(parseRegistrationOptionPublicId(`ro_${UUID}x`), null);
    assert.strictEqual(parseRegistrationOptionPublicId(` ro_${UUID}`), null);
  });

  await t.test('reject a URL and another prefix', () => {
    assert.strictEqual(parseRegistrationOptionPublicId(`https://example.test/ro_${UUID}`), null);
    assert.strictEqual(parseRegistrationOptionPublicId(`el_${UUID}`), null);
    assert.strictEqual(parseRegistrationOptionPublicId(''), null);
  });
});

test('maskPhoneE164', async (t) => {
  await t.test('shows the +62 8** **** 78 shape for a fictitious number', () => {
    assert.strictEqual(maskPhoneE164('+6280012345678'), '+62 8** **** 78');
  });

  await t.test('shows at most five digits for every valid length (8 to 15 digits)', () => {
    for (let length = 8; length <= 15; length += 1) {
      const digits = `62${'7'.repeat(length - 4)}91`;
      assert.strictEqual(digits.length, length);
      const masked = maskPhoneE164(`+${digits}`);
      assert.ok(masked !== null, `length ${length}`);
      assert.strictEqual(masked.replace(/\D/g, '').length, 5, `length ${length}`);
      assert.match(masked, /^\+62 7\*\* \*\*\*\* 91$/);
    }
  });

  await t.test('never shows a middle digit', () => {
    const masked = maskPhoneE164('+6212345678901') as string;
    assert.ok(!masked.includes('345678'));
    assert.ok(!masked.includes('4567'));
  });

  await t.test('gives null without a leading plus, with letters or spaces, or a leading zero country code', () => {
    assert.strictEqual(maskPhoneE164('6280012345678'), null);
    assert.strictEqual(maskPhoneE164('+62800abc45678'), null);
    assert.strictEqual(maskPhoneE164('+62 800 1234 5678'), null);
    assert.strictEqual(maskPhoneE164('+0280012345678'), null);
  });

  await t.test('gives null for empty, null, undefined, too short and 16-digit values', () => {
    assert.strictEqual(maskPhoneE164(''), null);
    assert.strictEqual(maskPhoneE164(null), null);
    assert.strictEqual(maskPhoneE164(undefined), null);
    assert.strictEqual(maskPhoneE164('+6212345'), null);
    assert.strictEqual(maskPhoneE164('+6212345678901234'), null);
  });
});

test('toSafeRegistrationLabel', async (t) => {
  await t.test('keeps a plain label, trimmed', () => {
    assert.strictEqual(toSafeRegistrationLabel('  Daftar di sini  '), 'Daftar di sini');
  });

  await t.test('gives null for null, undefined, empty and whitespace-only', () => {
    assert.strictEqual(toSafeRegistrationLabel(null), null);
    assert.strictEqual(toSafeRegistrationLabel(undefined), null);
    assert.strictEqual(toSafeRegistrationLabel(''), null);
    assert.strictEqual(toSafeRegistrationLabel('   \n '), null);
  });

  await t.test('gives null for a URL with a scheme', () => {
    assert.strictEqual(toSafeRegistrationLabel('Daftar https://example.test/form'), null);
    assert.strictEqual(toSafeRegistrationLabel('HTTP://example.test'), null);
  });

  await t.test('gives null for www. and bare domains', () => {
    assert.strictEqual(toSafeRegistrationLabel('www.example'), null);
    assert.strictEqual(toSafeRegistrationLabel('Buka forms.gle/abc'), null);
    assert.strictEqual(toSafeRegistrationLabel('wa.me/628000000000'), null);
    assert.strictEqual(toSafeRegistrationLabel('Event.Example.Test'), null);
    assert.strictEqual(toSafeRegistrationLabel('café-bar.id'), null);
  });

  await t.test('keeps a label whose dot is followed by a space or a digit and has no long digit run', () => {
    assert.strictEqual(toSafeRegistrationLabel('Daftar. Sekarang'), 'Daftar. Sekarang');
    assert.strictEqual(toSafeRegistrationLabel('Versi 2.5'), 'Versi 2.5');
  });

  await t.test('gives null for a number split by any separator class (dashes of any width, dots, pipe, zero-width space, keycap emoji)', () => {
    const cases = [
      'WA 0812\u20133456\u20137890', // en dash
      'WA 0812\u20143456\u20147890', // em dash
      'WA 0812\u20113456\u20117890', // non-breaking hyphen
      'WA 0812\u00b73456\u00b77890', // middle dot
      'WA 0812|3456|7890',
      'WA 0812\u200b3456\u200b7890', // zero-width space
      'WA 0\ufe0f\u20e38\ufe0f\u20e31\ufe0f\u20e32\ufe0f\u20e33\ufe0f\u20e34\ufe0f\u20e35\ufe0f\u20e3', // keycap digits
      'WA 0812-3456-7890' // ASCII hyphen still works
    ];
    for (const label of cases) {
      assert.strictEqual(toSafeRegistrationLabel(label), null, JSON.stringify(label));
    }
  });

  await t.test('keeps a short price or a numbered round, whatever the separators', () => {
    assert.strictEqual(toSafeRegistrationLabel('Rp 75.000'), 'Rp 75.000');
    assert.strictEqual(toSafeRegistrationLabel('Daftar Gelombang 2'), 'Daftar Gelombang 2');
  });

  await t.test('gives null for a run of six or more digits, separators ignored', () => {
    assert.strictEqual(toSafeRegistrationLabel('Hubungi 0800 1234 5678'), null);
    assert.strictEqual(toSafeRegistrationLabel('(0800)-123-456'), null);
    assert.strictEqual(toSafeRegistrationLabel('+62 800.123.456'), null);
    assert.strictEqual(toSafeRegistrationLabel('Rp 150.000'), null);
  });

  await t.test('gives null for a number split by / , _ * : or written in non-ASCII digits', () => {
    assert.strictEqual(toSafeRegistrationLabel('0800/1234/567'), null);
    assert.strictEqual(toSafeRegistrationLabel('0800,1234,567'), null);
    assert.strictEqual(toSafeRegistrationLabel('0800_1234_567'), null);
    assert.strictEqual(toSafeRegistrationLabel('0800*1234*567'), null);
    assert.strictEqual(toSafeRegistrationLabel('0800:1234:567'), null);
    assert.strictEqual(toSafeRegistrationLabel('０８００１２３４５６７'), null);
    assert.strictEqual(toSafeRegistrationLabel('٠٨٠٠١٢٣٤٥٦٧'), null);
  });

  await t.test('keeps a label with a five-digit run', () => {
    assert.strictEqual(toSafeRegistrationLabel('Batch 12345'), 'Batch 12345');
    assert.strictEqual(toSafeRegistrationLabel('Kelas 1 2 3 4 5'), 'Kelas 1 2 3 4 5');
  });
});

test('toRegistrationOptionDescriptor', async (t) => {
  const base = {
    id: UUID,
    type: 'LINK' as const,
    label: 'Daftar',
    url: 'https://www.Forms.Example.test/secret-path-marker?token=query-marker',
    phoneE164: null,
    lowConfidence: false
  };

  await t.test('a LINK row gives its host, a public id and the safe label', () => {
    assert.deepStrictEqual(toRegistrationOptionDescriptor(base), {
      id: `ro_${UUID}`,
      type: 'LINK',
      label: 'Daftar',
      destinationHost: 'forms.example.test',
      destinationKind: 'DIRECT',
      maskedPhone: null,
      lowConfidence: false
    });
  });

  await t.test('a LINK row with an unparsable URL has host null, never the raw string', () => {
    const descriptor = toRegistrationOptionDescriptor({ ...base, url: 'not a url marker-raw' });
    assert.strictEqual(descriptor.destinationHost, null);
    assert.ok(!JSON.stringify(descriptor).includes('marker-raw'));
  });

  await t.test('a URL with no hostname (mailto:, tel:) has host null, not an empty string', () => {
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, url: 'mailto:someone@example.test' }).destinationHost, null);
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, url: 'tel:+10000000000' }).destinationHost, null);
  });

  await t.test('a PHONE row with no url has host null and a masked phone', () => {
    const descriptor = toRegistrationOptionDescriptor({
      ...base,
      type: 'PHONE',
      url: null,
      phoneE164: '+6280012345678'
    });
    assert.strictEqual(descriptor.destinationHost, null);
    assert.strictEqual(descriptor.maskedPhone, '+62 8** **** 78');
    assert.strictEqual(descriptor.type, 'PHONE');
  });

  await t.test('destinationKind: a shortener host is SHORTENER, a hub is LINK_HUB, an ordinary host is DIRECT', () => {
    const kindOf = (url: string) => toRegistrationOptionDescriptor({ ...base, url }).destinationKind;
    assert.strictEqual(kindOf(`https://${LINK_SHORTENER_HOSTS[0]}/marker-slug`), 'SHORTENER');
    assert.strictEqual(kindOf(`https://${LINK_HUB_HOSTS[0]}/marker-name`), 'LINK_HUB');
    assert.strictEqual(kindOf('https://tickets.example.test/marker-slug'), 'DIRECT');
  });

  await t.test('destinationKind is derived from the host the descriptor returns (upper case, www.)', () => {
    const descriptor = toRegistrationOptionDescriptor({ ...base, url: `https://WWW.${LINK_SHORTENER_HOSTS[0].toUpperCase()}/marker-slug` });
    assert.strictEqual(descriptor.destinationHost, LINK_SHORTENER_HOSTS[0]);
    assert.strictEqual(descriptor.destinationKind, 'SHORTENER');
  });

  await t.test('destinationKind is DIRECT with no url, an unparsable url or a url with no host', () => {
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, type: 'PHONE', url: null, phoneE164: '+6280012345678' }).destinationKind, 'DIRECT');
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, url: 'not a url marker-raw' }).destinationKind, 'DIRECT');
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, url: 'mailto:someone@example.test' }).destinationKind, 'DIRECT');
  });

  await t.test('destinationKind is DIRECT on a near-miss host', () => {
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, url: `https://not${LINK_SHORTENER_HOSTS[0]}/marker-slug` }).destinationKind, 'DIRECT');
  });

  await t.test('lowConfidence is passed through', () => {
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, lowConfidence: true }).lowConfidence, true);
  });

  await t.test('an unsafe label becomes null', () => {
    assert.strictEqual(toRegistrationOptionDescriptor({ ...base, label: 'Hubungi 0800 1234 5678' }).label, null);
  });

  await t.test('the serialized output holds no URL path, query, scheme or phone digits', () => {
    const serialized = JSON.stringify(
      toRegistrationOptionDescriptor({ ...base, type: 'PHONE', phoneE164: '+6280012345678' })
    );
    for (const marker of ['secret-path-marker', 'query-marker', 'https://', '80012345678', '6280012345678']) {
      assert.ok(!serialized.includes(marker), marker);
    }
  });

  await t.test('the descriptor type has no url or phone key (compile-time check)', () => {
    type Forbidden = 'url' | 'phone' | 'phoneE164' | 'source' | 'eventId' | 'userId';
    const noForbiddenKey: Extract<keyof RegistrationOptionDescriptor, Forbidden> extends never ? true : false = true;
    assert.strictEqual(noForbiddenKey, true);
    const keys: Array<keyof RegistrationOptionDescriptor> = [
      'id',
      'type',
      'label',
      'destinationHost',
      'destinationKind',
      'maskedPhone',
      'lowConfidence'
    ];
    assert.deepStrictEqual(Object.keys(toRegistrationOptionDescriptor(base)).sort(), [...keys].sort());
  });
});
