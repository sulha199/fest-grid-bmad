import { GraphQLError } from 'graphql';
import { loadBackendEnv } from '../../env.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { takeIpBudgetTiers, type IpBudgetLimits } from '../rate-limit/ip-budget.js';

/**
 * The one per-IP budget of a number-carrying destination (Story 12.10, AD-55 Rule 3, owner 2026-12-20; four tiers from part A2, owner
 * answer 18, 2026-12-21): `Mutation.revealRegistrationContact` and `Query.resolveOutboundLink` (for a destination that carries a phone
 * number) take a slot from the SAME buckets. Every request spends one slot in every tier, a repeat of the same option included. The
 * operation family string lives only in this file (a ratchet pins it); the stored keys carry the tier window as a suffix.
 */
export const REGISTRATION_CONTACT_BUDGET_OPERATION = 'registration-contact';

/** "One operation, one limit constant": the only place the tier table is read (default 10/5, 30/60, 120/720, 200/1440, one setting). */
export function getRegistrationContactBudgetTiers(): ReadonlyArray<IpBudgetLimits> {
  return loadBackendEnv().registrationContactBudgetTiers;
}

export interface RegistrationContactBudgetDeps {
  clock?: () => Date;
  tiers?: ReadonlyArray<IpBudgetLimits>;
  take?: typeof takeIpBudgetTiers;
}

export type RegistrationContactSlot = { allowed: true } | { allowed: false; retryAfterSeconds: number | null };

/**
 * `allowed: true` when the caller may proceed (a slot is now spent in every tier); otherwise it is over budget (or has an address the
 * limiter cannot key: fail closed) and `retryAfterSeconds` is the wait until its own limit frees, `null` when it cannot be named. A
 * database error in the limiter fails closed too, as a generic `SERVICE_UNAVAILABLE` error and never as "over budget": a check that could
 * not be made is not a limit. The error carries no number, IP, tier or secret, and neither does the log line (the error name only).
 */
export async function takeRegistrationContactSlot(clientIp: ClientIp, deps: RegistrationContactBudgetDeps = {}): Promise<RegistrationContactSlot> {
  try {
    return await (deps.take ?? takeIpBudgetTiers)({
      operation: REGISTRATION_CONTACT_BUDGET_OPERATION,
      clientIp,
      tiers: deps.tiers ?? getRegistrationContactBudgetTiers(),
      clock: deps.clock
    });
  } catch (error) {
    console.error('registration_contact_budget_unavailable', { errorName: error instanceof Error ? error.name : 'unknown' });
    throw new GraphQLError('Service temporarily unavailable', { extensions: { code: 'SERVICE_UNAVAILABLE' } });
  }
}
