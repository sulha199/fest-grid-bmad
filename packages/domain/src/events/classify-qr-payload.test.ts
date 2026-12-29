// Fictional fixtures only: hosts are example domains, numbers belong to no one.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_QR_PAYLOAD_BYTES,
  QR_PAYMENT_HOSTS,
  QR_PAYMENT_SCHEMES,
  classifyQrPayload,
  countQrPayloadKinds
} from './classify-qr-payload.js';

const other = { kind: 'other' };
const payment = { kind: 'payment' };

describe('classifyQrPayload', () => {
  it('returns the sanitised URL for a single http or https URL (trimmed)', () => {
    assert.deepEqual(classifyQrPayload('  https://tickets.example.org/run?x=1 \n'), { kind: 'url', url: 'https://tickets.example.org/run?x=1' });
    assert.deepEqual(classifyQrPayload('http://forms.example.net/join'), { kind: 'url', url: 'http://forms.example.net/join' });
  });

  it('classifies an EMVCo merchant payload (QRIS) as payment', () => {
    assert.deepEqual(classifyQrPayload('00020101021226570011ID.EXAMPLE.WWW0118936000000000000005204599953033605802ID5912FICTIONAL SHOP6007JAKARTA6304ABCD'), payment);
  });

  it('classifies every payment scheme, in any case, as payment', () => {
    for (const scheme of QR_PAYMENT_SCHEMES) {
      assert.deepEqual(classifyQrPayload(`${scheme}:abc123`), payment, scheme);
    }
    assert.deepEqual(classifyQrPayload('UPI://pay?pa=someone@bank'), payment);
  });

  it('classifies a URL on a listed payment host or a subdomain as payment, but not a look-alike host', () => {
    for (const host of QR_PAYMENT_HOSTS) {
      assert.deepEqual(classifyQrPayload(`https://${host}/abc`), payment, host);
      assert.deepEqual(classifyQrPayload(`https://pay.${host}/abc`), payment, `sub.${host}`);
    }
    assert.deepEqual(classifyQrPayload('https://www.saweria.co./abc'), payment);
    assert.deepEqual(classifyQrPayload('https://notsaweria.co/abc'), { kind: 'url', url: 'https://notsaweria.co/abc' });
    assert.deepEqual(classifyQrPayload('https://saweria.co.example.org/abc'), { kind: 'url', url: 'https://saweria.co.example.org/abc' });
  });

  it('classifies everything that is not a usable URL as other', () => {
    for (const text of [
      '',
      '   ',
      'plain text',
      'WIFI:T:WPA;S:Home;P:secret;;',
      'BEGIN:VCARD\nVERSION:3.0\nFN:Fictional Person\nEND:VCARD',
      'tel:+6281234567890',
      'mailto:someone@example.org',
      'sms:+6281234567890',
      'geo:-6.2,106.8',
      'ftp://files.example.org/a',
      'javascript:alert(1)',
      'http:nohost-slashes.example.org',
      'https://example.org/a b',
      'https://example.org/a\tb',
      'https://example.org/a\u0000b',
      'https://example.org/a\u007fb',
      'https://',
      'https://example.org/a\nhttps://example.org/b'
    ]) {
      assert.deepEqual(classifyQrPayload(text), other, JSON.stringify(text));
    }
  });

  it('drops a WhatsApp number link and a link with a number in its path (the rule of Story 12.8)', () => {
    assert.deepEqual(classifyQrPayload('https://wa.me/6281234567890'), other);
    assert.deepEqual(classifyQrPayload('https://api.whatsapp.com/send?phone=6281234567890'), other);
    assert.deepEqual(classifyQrPayload('https://example.org/event/081234567890'), other);
  });

  it('treats an over-long URL as other, and a URL at the limit as a URL', () => {
    const base = 'https://example.org/';
    const atLimit = base + 'a'.repeat(MAX_QR_PAYLOAD_BYTES - base.length);
    assert.equal(classifyQrPayload(atLimit).kind, 'url');
    assert.deepEqual(classifyQrPayload(`${atLimit}a`), other);
  });
});

describe('countQrPayloadKinds', () => {
  it('counts each class and never names a payload', () => {
    assert.deepEqual(
      countQrPayloadKinds(['https://example.org/a', '000201xyz', 'upi:x', 'hello', 'tel:+6281234567890', 'https://example.org/b']),
      { urls: 2, payment: 2, other: 2 }
    );
    assert.deepEqual(countQrPayloadKinds([]), { urls: 0, payment: 0, other: 0 });
  });
});
