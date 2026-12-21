import { createHmac, timingSafeEqual } from 'node:crypto';
import { isE164Phone } from '@festgrid/domain/events';
import { MIN_PROXY_SECRET_LENGTH } from '@/lib/trusted-proxy-headers';

/**
 * The signed, short-lived handover of a phone number from the `/go/[id]` route to the first-party call page (Story 12.10 part B, owner answer
 * 17, U6). The route has already spent its one budget slot to get the number; it serves the page in place with the token in ONE internal request
 * header of its own fetch, so the number is never in a browser URL, a redirect, a cookie or a query. The page takes a number only from a token
 * whose HMAC verifies, so a visitor-sent header can neither fake nor change it.
 *
 * Token: `v1.<E.164 digits>.<expiry in unix seconds>.<HMAC-SHA-256 hex>`. The key is derived from the existing server secret
 * (`GRAPHQL_PROXY_SECRET`) by an HMAC with the fixed purpose string `go-call-page-v1`: no new secret, no new library. Expiry: 30 seconds.
 * Pure apart from `node:crypto`; the clock and the secret are arguments. Never logs.
 */

export const GO_CALL_HEADER = 'x-festgrid-go-call';
export const GO_CALL_TOKEN_TTL_SECONDS = 30;
/**
 * The marker the call page renders (an attribute on its own wrapper, no number in it) ONLY after the token verified. The route serves the page body
 * in place only when it finds this text; otherwise (the page answered its "unavailable" content with status 200) it answers 503 (review round 3).
 */
export const GO_CALL_READY_MARKER = 'data-go-call-ready="true"';
const PURPOSE = 'go-call-page-v1';

function deriveKey(secret: string): Buffer {
  return createHmac('sha256', secret).update(PURPOSE).digest();
}

function sign(key: Buffer, payload: string): string {
  return createHmac('sha256', key).update(payload).digest('hex');
}

/** A secret shorter than the API minimum is treated as unset (`security.md`): a short key would make the token forgeable. */
function isUsableSecret(secret: string | undefined): secret is string {
  return typeof secret === 'string' && secret.length >= MIN_PROXY_SECRET_LENGTH;
}

/** `null` when the secret is unset or too short or the number is not strict E.164: nothing is signed then (fail closed). */
export function signGoCallToken(phoneE164: string, secret: string | undefined, nowMs: number): string | null {
  if (!isUsableSecret(secret) || !isE164Phone(phoneE164)) {
    return null;
  }
  const expiry = Math.floor(nowMs / 1000) + GO_CALL_TOKEN_TTL_SECONDS;
  const payload = `v1.${phoneE164.slice(1)}.${expiry}`;
  return `${payload}.${sign(deriveKey(secret), payload)}`;
}

/** The verified E.164 number, or `null` for a missing, malformed, expired or wrongly signed token. Constant-time signature compare. */
export function verifyGoCallToken(token: string | null | undefined, secret: string | undefined, nowMs: number): string | null {
  if (!token || !isUsableSecret(secret)) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    return null;
  }
  const [version, digits, expiryText, signature] = parts;
  if (!isE164Phone(`+${digits}`) || !/^[0-9]{1,12}$/.test(expiryText) || !/^[0-9a-f]{64}$/.test(signature)) {
    return null;
  }
  const expected = Buffer.from(sign(deriveKey(secret), `${version}.${digits}.${expiryText}`), 'hex');
  const given = Buffer.from(signature, 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }
  if (Number(expiryText) < Math.floor(nowMs / 1000)) {
    return null;
  }
  const phone = `+${digits}`;
  return isE164Phone(phone) ? phone : null;
}
