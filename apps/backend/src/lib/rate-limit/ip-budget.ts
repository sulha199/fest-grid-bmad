import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { deriveClientIpHash, getClientIpHmacSecret } from '../client-ip/client-ip-hash.js';
import { takeFixedWindowSlot } from './fixed-window-budget.js';

/**
 * A per-IP fixed-window budget for public operations (Story 0.57, AD-7). The caller owns the limits; the first consumer is Story 12.10's
 * registration-contact budget (`registration-contact-budget.ts`). The stored key is `ip-limit:<operation>:<hash>`: the IP is never stored raw. `ClientIp.address === null` (local development,
 * a malformed gateway value) shares one `unknown` bucket, the strict choice.
 */
export const IP_LIMIT_KEY_PREFIX = 'ip-limit:';
export const IP_LIMIT_UNKNOWN_BUCKET = 'unknown';
const OPERATION_PATTERN = /^[a-z0-9-]{1,40}$/;

export interface IpBudgetLimits {
  maxRequests: number;
  windowMinutes: number;
}

export function buildIpLimitKey(operation: string, hash: string): string {
  return `${IP_LIMIT_KEY_PREFIX}${operation}:${hash}`;
}

function assertIntegerInRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`takeIpBudget: ${name} must be an integer from ${min} to ${max}`);
  }
}

/**
 * `allowed: false` covers over-budget and a missing or short `CLIENT_IP_HMAC_SECRET` (fail closed). A database error propagates; the caller
 * decides (the precedent, `reportSystemError`, fails closed). Invalid `operation` or limits are programmer errors and throw.
 */
export async function takeIpBudget(input: {
  operation: string;
  clientIp: ClientIp;
  limits: IpBudgetLimits;
  clock?: () => Date;
}): Promise<{ allowed: boolean }> {
  const { operation, clientIp, limits } = input;
  if (!OPERATION_PATTERN.test(operation)) throw new Error('takeIpBudget: operation must match /^[a-z0-9-]{1,40}$/');
  // The 24 h cap is what makes the 2-day prune horizon safe.
  assertIntegerInRange('maxRequests', limits.maxRequests, 1, 10_000);
  assertIntegerInRange('windowMinutes', limits.windowMinutes, 1, 1_440);

  let bucket = IP_LIMIT_UNKNOWN_BUCKET;
  if (clientIp.address !== null) {
    const secret = getClientIpHmacSecret();
    if (secret === null) return { allowed: false };
    const hash = deriveClientIpHash(secret, clientIp.address);
    if (hash === null) return { allowed: false };
    bucket = hash;
  }
  const allowed = await takeFixedWindowSlot(buildIpLimitKey(operation, bucket), limits, input.clock);
  return { allowed };
}
