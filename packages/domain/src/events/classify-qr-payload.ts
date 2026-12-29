import { MAX_REGISTRATION_OPTION_URL_BYTES, getDestinationHost } from './select-registration-options.js';
import { isAllowedHttpUrl, sanitizeEventLinks } from './sanitize-event-links.js';
import { isHostOrSubdomain, stripTrailingDots } from './phone-number-link.js';

/**
 * Story 12.2 (AD-57 Rule 4): what a decoded QR payload may become. A payment or donation code is never a registration option, whatever any
 * label says; a usable link is one option; everything else is counted and discarded (never stored, never logged).
 */
export type QrPayloadClass = { kind: 'url'; url: string } | { kind: 'payment' } | { kind: 'other' };

/** The longest payload (in UTF-8 bytes) that can become an option: the same cap as a stored option URL. */
export const MAX_QR_PAYLOAD_BYTES = MAX_REGISTRATION_OPTION_URL_BYTES;

/** An EMVCo merchant-presented payload starts with the payload format indicator `000201` (QRIS included). */
const EMV_MERCHANT_PREFIX = '000201';

/** URI schemes of payment and donation payloads (lower-case, without the colon). */
export const QR_PAYMENT_SCHEMES: readonly string[] = ['upi', 'bitcoin', 'ethereum', 'litecoin', 'lightning', 'monero', 'paypal'];

/**
 * Payment and donation hosts (closed list, one place; an addition is a one-line change with a test). A URL on one of these hosts, or a
 * subdomain of it, is a payment payload. A host the list misses still shows its host and caution mark in the app (AD-57).
 */
export const QR_PAYMENT_HOSTS: readonly string[] = [
  'paypal.me',
  'paypal.com',
  'link.dana.id',
  'dana.id',
  'gopay.co.id',
  'ovo.id',
  'linkaja.id',
  'saweria.co',
  'trakteer.id',
  'sociabuzz.com',
  'kitabisa.com',
  'ko-fi.com',
  'buymeacoffee.com',
  'donate.stripe.com'
];

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i;
// Whitespace or a control character anywhere: a decoded string like that is not "a single URL".
// eslint-disable-next-line no-control-regex
const UNSAFE_URL_CHARACTERS = /[\s\u0000-\u001f\u007f]/;
const HTTP_URL_START = /^https?:\/\//i;

/**
 * Classifies one decoded QR payload (pure). `payment` for an EMVCo payload, a payment scheme or a URL on `QR_PAYMENT_HOSTS`; `url` only for
 * a single http(s) URL with no whitespace or control character, within `MAX_QR_PAYLOAD_BYTES`, that survives `sanitizeEventLinks` (a number in
 * the host or path, a `wa.me` link: dropped, the rule of Story 12.8); `other` for everything else.
 */
export function classifyQrPayload(payload: string): QrPayloadClass {
  const trimmed = payload.trim();
  if (trimmed.startsWith(EMV_MERCHANT_PREFIX)) {
    return { kind: 'payment' };
  }
  const scheme = SCHEME_PATTERN.exec(trimmed);
  if (scheme && QR_PAYMENT_SCHEMES.includes(scheme[1].toLowerCase())) {
    return { kind: 'payment' };
  }
  if (!HTTP_URL_START.test(trimmed) || !isAllowedHttpUrl(trimmed) || UNSAFE_URL_CHARACTERS.test(trimmed)) {
    return { kind: 'other' };
  }
  if (new TextEncoder().encode(trimmed).length > MAX_QR_PAYLOAD_BYTES) {
    return { kind: 'other' };
  }
  const host = stripTrailingDots(getDestinationHost(trimmed) as string);
  if (QR_PAYMENT_HOSTS.some((candidate) => isHostOrSubdomain(host, candidate))) {
    return { kind: 'payment' };
  }
  const sanitized = sanitizeEventLinks([{ url: trimmed }]);
  if (!sanitized) {
    return { kind: 'other' };
  }
  return { kind: 'url', url: sanitized[0].url };
}

/** How many payloads of a post fell into each class: counts only, for the one log line per post (no payload is ever named). */
export function countQrPayloadKinds(payloads: readonly string[]): { urls: number; payment: number; other: number } {
  const counts = { urls: 0, payment: 0, other: 0 };
  for (const payload of payloads) {
    const { kind } = classifyQrPayload(payload);
    if (kind === 'url') counts.urls += 1;
    else if (kind === 'payment') counts.payment += 1;
    else counts.other += 1;
  }
  return counts;
}
