import { GraphQLError } from 'graphql';
import { loadBackendEnv } from '../../env.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { takeIpBudget, type IpBudgetLimits } from '../rate-limit/ip-budget.js';

/**
 * The one per-IP budget of a number-carrying destination (Story 12.10, AD-55 Rule 3, owner 2026-12-20): `Mutation.revealRegistrationContact`
 * and `Query.resolveOutboundLink` (for a destination that carries a phone number) take a slot from the SAME bucket. Every request spends
 * one slot, a repeat of the same option included. The operation string lives only in this file (a ratchet pins it).
 */
export const REGISTRATION_CONTACT_BUDGET_OPERATION = 'registration-contact';

/** "One operation, one limit constant": the only place the limits are read (default 30 requests per 60 minutes, two settings). */
export function getRegistrationContactBudgetLimits(): IpBudgetLimits {
  const env = loadBackendEnv();
  return { maxRequests: env.registrationContactBudgetMaxRequests, windowMinutes: env.registrationContactBudgetWindowMinutes };
}

export interface RegistrationContactBudgetDeps {
  clock?: () => Date;
  limits?: IpBudgetLimits;
  take?: typeof takeIpBudget;
}

/**
 * True when the caller may proceed (a slot is now spent), false when it is over budget (or has an address the limiter cannot key: fail
 * closed). A database error in the limiter fails closed too, as a generic `SERVICE_UNAVAILABLE` error and never as "over budget": a check
 * that could not be made is not a limit. The error carries no number, IP or secret, and neither does the log line (the error name only).
 */
export async function takeRegistrationContactSlot(clientIp: ClientIp, deps: RegistrationContactBudgetDeps = {}): Promise<boolean> {
  try {
    const { allowed } = await (deps.take ?? takeIpBudget)({
      operation: REGISTRATION_CONTACT_BUDGET_OPERATION,
      clientIp,
      limits: deps.limits ?? getRegistrationContactBudgetLimits(),
      clock: deps.clock
    });
    return allowed;
  } catch (error) {
    console.error('registration_contact_budget_unavailable', { errorName: error instanceof Error ? error.name : 'unknown' });
    throw new GraphQLError('Service temporarily unavailable', { extensions: { code: 'SERVICE_UNAVAILABLE' } });
  }
}
