import { createHmac } from 'node:crypto';
import { loadBackendEnv } from '../../env.js';
import { expandedIpv6Groups, normalizeIp } from './resolve-client-ip.js';

/**
 * The keyed hash behind a stored per-IP budget key (Story 0.57). A plain hash of an IPv4 address can be reversed by trying every address,
 * so the hash is an HMAC with `CLIENT_IP_HMAC_SECRET` (CDK-generated, read by the API Lambda only). `crypto` is Node-only: not in `packages/domain`.
 */

export const MIN_CLIENT_IP_SECRET_LENGTH = 32;
const HASH_BYTES = 16;
const MESSAGE_VERSION = 'ip1';

let secretMissingLogged = false;

/** Test hook: lets a test see the once-per-process log again. */
export function resetClientIpSecretLogForTests(): void {
  secretMissingLogged = false;
}

/** The secret, or `null` when it is missing or shorter than 32 characters (fail closed). Logs `client_ip_hmac_secret_missing` once per process, never the value. */
export function getClientIpHmacSecret(): string | null {
  const secret = loadBackendEnv().clientIpHmacSecret;
  if (secret !== undefined && secret.length >= MIN_CLIENT_IP_SECRET_LENGTH) return secret;
  if (!secretMissingLogged) {
    secretMissingLogged = true;
    console.error(JSON.stringify({ event: 'client_ip_hmac_secret_missing' }));
  }
  return null;
}

/** What is hashed: the IPv4 address, or the first four groups (the /64 prefix) of an IPv6 address, so one visitor rotating addresses keeps one budget. `null` for a non-IP. */
export function ipHashInput(address: string): string | null {
  const normalized = normalizeIp(address);
  if (!normalized) return null;
  const groups = expandedIpv6Groups(normalized);
  return groups ? groups.slice(0, 4).join(':') : normalized;
}

/** HMAC-SHA256 over `ip1\n<hash input>`, first 16 bytes, base64url without padding (22 characters). `null` for a non-IP. */
export function deriveClientIpHash(secret: string, address: string): string | null {
  const input = ipHashInput(address);
  if (input === null) return null;
  return createHmac('sha256', secret).update(`${MESSAGE_VERSION}\n${input}`).digest().subarray(0, HASH_BYTES).toString('base64url');
}
