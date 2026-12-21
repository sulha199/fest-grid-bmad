import test from 'node:test';
import * as assert from 'node:assert';
import {
  REGISTRATION_MESSAGE_LOCALES,
  buildPhoneDestination,
  isE164Phone,
  buildWhatsAppDestination,
  composeWhatsAppMessage
} from './registration-contact-message.js';

// Story 12.10 (AC 3, 5): fictional names and numbers only.
const GENERIC = {
  ID: 'Halo, saya ingin mendaftar untuk acara ini. Boleh minta informasinya? Terima kasih.',
  EN: 'Hello, I would like to register for this event. Could you share the details? Thank you.'
} as const;

test('the closed locale list is EN and ID', () => {
  assert.deepStrictEqual([...REGISTRATION_MESSAGE_LOCALES], ['EN', 'ID']);
});

test('composeWhatsAppMessage', async (t) => {
  await t.test('names the event in both locales', () => {
    assert.strictEqual(
      composeWhatsAppMessage({ locale: 'ID', eventName: 'Fun Run Contoh' }),
      'Halo, saya ingin mendaftar untuk acara "Fun Run Contoh". Boleh minta informasinya? Terima kasih.'
    );
    assert.strictEqual(
      composeWhatsAppMessage({ locale: 'EN', eventName: 'Fun Run Contoh' }),
      'Hello, I would like to register for "Fun Run Contoh". Could you share the details? Thank you.'
    );
  });

  await t.test('trims and collapses whitespace, and swaps a double quote for a single one', () => {
    assert.strictEqual(
      composeWhatsAppMessage({ locale: 'EN', eventName: '  Fun   Run "Contoh"  ' }),
      'Hello, I would like to register for "Fun Run \'Contoh\'". Could you share the details? Thank you.'
    );
  });

  await t.test('uses the generic text for a name that is empty, blank or holds control or format characters', () => {
    for (const locale of REGISTRATION_MESSAGE_LOCALES) {
      for (const eventName of ['', '   ', 'Fun\u0000Run', 'Fun\u202ERun', 'Fun\u200BRun', 'Fun\u2066Run']) {
        assert.strictEqual(composeWhatsAppMessage({ locale, eventName }), GENERIC[locale], JSON.stringify(eventName));
      }
    }
  });

  await t.test('collapses a line break or a tab to one space instead of dropping the name', () => {
    assert.strictEqual(
      composeWhatsAppMessage({ locale: 'EN', eventName: 'Fun\nRun\tSeries' }),
      'Hello, I would like to register for "Fun Run Series". Could you share the details? Thank you.'
    );
  });

  await t.test('uses the generic text for a name that carries a number, a URL or an e-mail', () => {
    for (const eventName of [
      'Fun Run hubungi 081234567890',
      'Daftar di wa.me/6280012345678',
      'Fun Run info@contoh.test',
      'Fun Run https://contoh.test/daftar',
      'Fun Run www.contoh.test',
      'Fun Run contoh.com',
      'Fun Run +62 800 1234 5678'
    ]) {
      assert.strictEqual(composeWhatsAppMessage({ locale: 'ID', eventName }), GENERIC.ID, eventName);
    }
  });

  await t.test('keeps an ordinary name with digits, dots and an edition number', () => {
    assert.match(composeWhatsAppMessage({ locale: 'EN', eventName: 'Fun Run 5K Vol. 2' }), /"Fun Run 5K Vol\. 2"/);
  });

  await t.test('keeps 80 characters whole and cuts 81 with an ellipsis', () => {
    const eighty = 'a'.repeat(80);
    assert.ok(composeWhatsAppMessage({ locale: 'EN', eventName: eighty }).includes(`"${eighty}"`));
    const cut = composeWhatsAppMessage({ locale: 'EN', eventName: 'a'.repeat(81) });
    assert.ok(cut.includes(`"${eighty}…"`));
  });

  await t.test('does not leave a trailing space before the ellipsis', () => {
    const name = `${'a'.repeat(79)} bcd`;
    assert.ok(composeWhatsAppMessage({ locale: 'EN', eventName: name }).includes(`"${'a'.repeat(79)}…"`));
  });
});

test('destination builders', async (t) => {
  await t.test('WhatsApp: digits of the E.164 number and an encoded text', () => {
    assert.strictEqual(
      buildWhatsAppDestination('+6280012345678', 'Halo "a" & b, é?'),
      'https://wa.me/6280012345678?text=Halo%20%22a%22%20%26%20b%2C%20%C3%A9%3F'
    );
  });

  await t.test('phone: tel with the plus', () => {
    assert.strictEqual(buildPhoneDestination('+6280012345678'), 'tel:+6280012345678');
  });

  await t.test('both refuse a value that is not E.164', () => {
    for (const value of ['', '6280012345678', '+0123456789', '+62 800', '+6280012', '+1234567890123456', 'tel:+6280012345678']) {
      assert.strictEqual(buildWhatsAppDestination(value, 'x'), null, value);
      assert.strictEqual(buildPhoneDestination(value), null, value);
    }
  });
});

test('isE164Phone is the one strict E.164 check', async (t) => {
  await t.test('accepts 8 to 15 digits after the plus', () => {
    assert.strictEqual(isE164Phone('+62800000001'), true);
    assert.strictEqual(isE164Phone('+12345678'), true);
    assert.strictEqual(isE164Phone('+123456789012345'), true);
  });

  await t.test('refuses a non-string and every malformed string', () => {
    for (const value of [undefined, null, 62800000001, '', '+', '62800000001', '+0800000001', '+1234567', '+1234567890123456', '+62 800000001', '+62800000001;ext=1', ' +62800000001', '+62800000001\n']) {
      assert.strictEqual(isE164Phone(value), false, String(value));
    }
  });
});
