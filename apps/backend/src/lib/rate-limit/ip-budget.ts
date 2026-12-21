import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { deriveClientIpHash, getClientIpHmacSecret } from '../client-ip/client-ip-hash.js';
import { takeFixedWindowSlot, takeFixedWindowSlots, type FixedWindowTiersResult } from './fixed-window-budget.js';

/**
 * A per-IP fixed-window budget for public operations (Story 0.57, AD-7). The caller owns the limits; the first consumer is Story 12.10's
 * registration-contact budget (`registration-contact-budget.ts`, which uses `takeIpBudgetTiers`). The stored key is `ip-limit:<operation>:<hash>`: the IP is never stored raw. `takeIpBudgetTiers` (several windows, one decision) stores one row per tier under
 * `ip-limit:<operation>-<windowMinutes>m:<hash>`. `ClientIp.address === null` (local development,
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

const MAX_TIERS = 6;

/**
 * Several windows per IP in one decision (Story 12.10 part A2): 1 to 6 tiers with strictly increasing windows, the same operation pattern,
 * bucket and fail-closed rules and the same per-tier range checks as `takeIpBudget`. Each tier has its own row,
 * `ip-limit:<operation>-<windowMinutes>m:<hash>` (the window is in the key, so changing a window starts a fresh row and an old row is never
 * evaluated under a new length); at most one row per IP per tier. `allowed: true` has spent exactly one slot in every tier; a refusal
 * writes nothing. `retryAfterSeconds` is the wait until the tripped tiers free, or `null` when no tier can be named (an address the
 * limiter cannot key, or the bounded rounds ran out). A database error propagates; the caller decides.
 */
export async function takeIpBudgetTiers(input: {
  operation: string;
  clientIp: ClientIp;
  tiers: ReadonlyArray<IpBudgetLimits>;
  clock?: () => Date;
}): Promise<FixedWindowTiersResult> {
  const { operation, clientIp, tiers } = input;
  if (!OPERATION_PATTERN.test(operation)) throw new Error('takeIpBudgetTiers: operation must match /^[a-z0-9-]{1,40}$/');
  if (tiers.length < 1 || tiers.length > MAX_TIERS) throw new Error(`takeIpBudgetTiers: 1 to ${MAX_TIERS} tiers are required`);
  tiers.forEach((tier, index) => {
    assertIntegerInRange('maxRequests', tier.maxRequests, 1, 10_000);
    assertIntegerInRange('windowMinutes', tier.windowMinutes, 1, 1_440);
    const previous = tiers[index - 1];
    if (previous !== undefined && tier.windowMinutes <= previous.windowMinutes) {
      throw new Error('takeIpBudgetTiers: the windows must be strictly increasing');
    }
  });
  const tierOperations = tiers.map((tier) => `${operation}-${tier.windowMinutes}m`);
  // The tier operation is what is stored, so it must fit the same pattern as an operation.
  if (tierOperations.some((tierOperation) => !OPERATION_PATTERN.test(tierOperation))) {
    throw new Error('takeIpBudgetTiers: operation plus the window suffix must match /^[a-z0-9-]{1,40}$/');
  }

  let bucket = IP_LIMIT_UNKNOWN_BUCKET;
  if (clientIp.address !== null) {
    const secret = getClientIpHmacSecret();
    if (secret === null) return { allowed: false, retryAfterSeconds: null };
    const hash = deriveClientIpHash(secret, clientIp.address);
    if (hash === null) return { allowed: false, retryAfterSeconds: null };
    bucket = hash;
  }
  return takeFixedWindowSlots(
    tiers.map((limits, index) => ({ key: buildIpLimitKey(tierOperations[index] ?? operation, bucket), limits })),
    input.clock
  );
}
