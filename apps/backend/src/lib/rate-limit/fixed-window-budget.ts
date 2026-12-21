import { and, eq, inArray, sql } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { evaluatePromptFilterRateLimit, secondsUntilRateLimitWindowEnds } from '@festgrid/domain/ai-event-filters';
import { db } from '../../db/client.js';

// The one keyed fixed-window limiter (Story 0.57), moved out of `takeAlertEmailBudget` unchanged in behaviour. The decision is the same
// pure fixed-window rule the AI-filter limiter uses (`evaluatePromptFilterRateLimit`, packages/domain); this store makes
// read-evaluate-write safe under concurrency with an optimistic compare-and-swap:
//   - no row yet: INSERT ... ON CONFLICT DO NOTHING (the loser of a first-insert race re-reads);
//   - row exists: UPDATE ... WHERE it still holds the count and window that were read, so of N parallel calls that read the same count
//     only one write lands per round, and the number allowed in a window can never exceed the maximum.
// A lost round only means another call advanced the row; the loop re-reads and the decision says allowed or denied. Every lost round is
// someone else's recorded slot, so no call loses more than `maxRequests` rounds, plus one for a window rollover and one for a lost first
// insert (the headroom below). Exhausting it, which is never expected, fails closed.
//
// `key` names the budget (a channel such as 'reportSystemError', or `ip-limit:<operation>:<hash>`), so one budget's flood cannot spend another's.
export const ROUNDS_BEYOND_MAX_SENDS = 2;

export interface FixedWindowLimits {
  maxRequests: number;
  windowMinutes: number;
}

/** Returns true iff this call may proceed (and has already been counted). A database error propagates; the caller decides. */
export async function takeFixedWindowSlot(key: string, limits: FixedWindowLimits, clock: () => Date = () => new Date()): Promise<boolean> {
  const { maxRequests, windowMinutes } = limits;
  const maxAttempts = maxRequests + ROUNDS_BEYOND_MAX_SENDS;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const now = clock();
    const [row] = await db.select().from(alertEmailRateLimits).where(eq(alertEmailRateLimits.key, key));
    const state = row ? { requestCount: row.sendCount, windowStartAt: row.windowStartAt.toISOString() } : null;

    const decision = evaluatePromptFilterRateLimit(state, maxRequests, windowMinutes, now);
    if (!decision.allowed) return false;

    const nextWindowStartAt = new Date(decision.nextState.windowStartAt);
    if (!row) {
      const inserted = await db
        .insert(alertEmailRateLimits)
        .values({ key, sendCount: decision.nextState.requestCount, windowStartAt: nextWindowStartAt })
        .onConflictDoNothing()
        .returning({ key: alertEmailRateLimits.key });
      if (inserted.length > 0) return true;
      continue;
    }

    const updated = await db
      .update(alertEmailRateLimits)
      .set({ sendCount: decision.nextState.requestCount, windowStartAt: nextWindowStartAt, updatedAt: now })
      .where(
        and(
          eq(alertEmailRateLimits.key, key),
          eq(alertEmailRateLimits.sendCount, row.sendCount),
          // `row.windowStartAt` went through a JS Date (millisecond precision); a value written by the
          // column's `defaultNow()` carries microseconds, so compare at millisecond precision.
          sql`date_trunc('milliseconds', ${alertEmailRateLimits.windowStartAt}) = ${row.windowStartAt.toISOString()}::timestamptz`
        )
      )
      .returning({ key: alertEmailRateLimits.key });
    if (updated.length > 0) return true;
  }

  return false;
}

export interface FixedWindowTier {
  key: string;
  limits: FixedWindowLimits;
}

export type FixedWindowTiersResult = { allowed: true } | { allowed: false; retryAfterSeconds: number | null };

/**
 * Several windows, one decision (Story 12.10 part A2). Each tier has its own row (`key`). One round: read every tier row in one query,
 * evaluate every tier with the same pure rule as `takeFixedWindowSlot`, and write ONLY when every tier allows, so a refusal (by any tier)
 * writes nothing in any tier. The writes are the insert-or-compare-and-swap of `takeFixedWindowSlot`, shortest window first; a lost write
 * means another call advanced a row, so the whole round is re-read. An earlier tier of that round was already written and is written again
 * by the retry: a rare extra slot in the strict direction (never more requests allowed than the maxima; owner answer 23, 2026-12-21).
 * The one exception to "a refusal writes nothing": the re-read sees this call's own earlier write, so the retry can refuse (a false
 * `RATE_LIMITED` when a shorter tier was near its cap) or run out of rounds (`retryAfterSeconds: null`) with that slot already spent.
 *
 * A refusal returns the seconds until the caller's own limit frees: the longest wait of the tiers that tripped (waiting that long frees
 * every tripped tier). Exhausting the bounded rounds, which is never expected, fails closed with `retryAfterSeconds: null`. A database
 * error propagates; the caller decides.
 */
export async function takeFixedWindowSlots(
  tiers: ReadonlyArray<FixedWindowTier>,
  clock: () => Date = () => new Date()
): Promise<FixedWindowTiersResult> {
  const ordered = [...tiers].sort((a, b) => a.limits.windowMinutes - b.limits.windowMinutes);
  const keys = ordered.map((tier) => tier.key);
  const maxAttempts = Math.max(...ordered.map((tier) => tier.limits.maxRequests)) + ROUNDS_BEYOND_MAX_SENDS;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const now = clock();
    const rows = await db.select().from(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, keys));
    const rowByKey = new Map(rows.map((row) => [row.key, row]));

    const decisions = ordered.map((tier) => {
      const row = rowByKey.get(tier.key);
      const state = row ? { requestCount: row.sendCount, windowStartAt: row.windowStartAt.toISOString() } : null;
      return { tier, row, state, decision: evaluatePromptFilterRateLimit(state, tier.limits.maxRequests, tier.limits.windowMinutes, now) };
    });

    const tripped = decisions.filter((entry) => !entry.decision.allowed);
    if (tripped.length > 0) {
      const waits = tripped.map((entry) =>
        // A tripped tier always has a state (a missing row is always allowed); a window that is no longer in force cannot trip.
        entry.state === null ? null : secondsUntilRateLimitWindowEnds(entry.state, entry.tier.limits.windowMinutes, now)
      );
      const known = waits.filter((wait): wait is number => wait !== null);
      return { allowed: false, retryAfterSeconds: known.length === 0 ? null : Math.max(...known) };
    }

    let allWritten = true;
    for (const { tier, row, decision } of decisions) {
      const nextWindowStartAt = new Date(decision.nextState.windowStartAt);
      if (!row) {
        const inserted = await db
          .insert(alertEmailRateLimits)
          .values({ key: tier.key, sendCount: decision.nextState.requestCount, windowStartAt: nextWindowStartAt })
          .onConflictDoNothing()
          .returning({ key: alertEmailRateLimits.key });
        if (inserted.length === 0) {
          allWritten = false;
          break;
        }
        continue;
      }
      const updated = await db
        .update(alertEmailRateLimits)
        .set({ sendCount: decision.nextState.requestCount, windowStartAt: nextWindowStartAt, updatedAt: now })
        .where(
          and(
            eq(alertEmailRateLimits.key, tier.key),
            eq(alertEmailRateLimits.sendCount, row.sendCount),
            sql`date_trunc('milliseconds', ${alertEmailRateLimits.windowStartAt}) = ${row.windowStartAt.toISOString()}::timestamptz`
          )
        )
        .returning({ key: alertEmailRateLimits.key });
      if (updated.length === 0) {
        allWritten = false;
        break;
      }
    }
    if (allWritten) return { allowed: true };
  }

  return { allowed: false, retryAfterSeconds: null };
}
