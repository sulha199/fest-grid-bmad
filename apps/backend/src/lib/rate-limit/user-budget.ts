import { takeFixedWindowSlot } from './fixed-window-budget.js';

/**
 * A per-user fixed-window budget for signed-in operations that cost something (Story 17.3, AD-7, owner decisions D5 and D7). The caller owns the
 * limits (`user-action-limits.ts`); the stored key is `user-limit:<operation>:<user id lower-cased>` in `alert_email_rate_limits`. The user id is
 * stored as given (a UUID, already the key of `prompt_filter_rate_limits`), not hashed. The user id comes only from `requireAuth`'s result,
 * never from an argument. Rows are pruned after 2 days by `pruneIpRateLimitRows`.
 */
export const USER_LIMIT_KEY_PREFIX = 'user-limit:';
const OPERATION_PATTERN = /^[a-z0-9-]{1,40}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UserBudgetLimits {
  maxRequests: number;
  windowMinutes: number;
}

export function buildUserLimitKey(operation: string, userId: string): string {
  return `${USER_LIMIT_KEY_PREFIX}${operation}:${userId.toLowerCase()}`;
}

function assertIntegerInRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`takeUserBudget: ${name} must be an integer from ${min} to ${max}`);
  }
}

/**
 * `allowed: false` means over budget. A database error propagates (a check that could not be made is not a limit, and not a silent allow
 * either). Invalid `operation`, `userId` or limits are programmer errors and throw.
 */
export async function takeUserBudget(input: {
  operation: string;
  userId: string;
  limits: UserBudgetLimits;
  clock?: () => Date;
}): Promise<{ allowed: boolean }> {
  const { operation, userId, limits } = input;
  if (!OPERATION_PATTERN.test(operation)) throw new Error('takeUserBudget: operation must match /^[a-z0-9-]{1,40}$/');
  if (!UUID_PATTERN.test(userId)) throw new Error('takeUserBudget: userId must be a UUID');
  // The 24 h cap is what makes the 2-day prune horizon safe.
  assertIntegerInRange('maxRequests', limits.maxRequests, 1, 10_000);
  assertIntegerInRange('windowMinutes', limits.windowMinutes, 1, 1_440);
  const allowed = await takeFixedWindowSlot(buildUserLimitKey(operation, userId), limits, input.clock);
  return { allowed };
}
