import { and, eq, like, sql } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { takeFixedWindowSlot } from '../rate-limit/fixed-window-budget.js';

// A fixed-window budget of alert emails per named channel. `Mutation.reportSystemError` is public, so it has
// no user to key a limit on, and every call used to email the alert address: anyone could fill that inbox.
// The compare-and-swap loop lives in `takeFixedWindowSlot` (Story 0.57: one limiter for alerts and per-IP budgets);
// `key` names the channel (e.g. 'reportSystemError'), so one channel's flood cannot spend another's budget.

export const REPORT_SYSTEM_ERROR_ALERT_KEY = 'reportSystemError';

/**
 * Returns true iff this call may send an alert email (and the send has already been counted). False means
 * the budget for the current window is spent: the caller must not send, and must log the report instead so
 * nothing is lost. A database error propagates; the caller decides (the resolver treats it as "do not send").
 */
export interface AlertEmailBudgetLimits {
  maxSends: number;
  windowMinutes: number;
}

export async function takeAlertEmailBudget(key: string, limits?: AlertEmailBudgetLimits): Promise<boolean> {
  const env = loadBackendEnv();
  // No limits argument: the `reportSystemError` budget, exactly as before. The moderator-notification helper
  // (Story 0.i1a) passes its own: one send per cooldown window.
  const maxSends = limits?.maxSends ?? env.systemErrorAlertMaxEmails;
  const windowMinutes = limits?.windowMinutes ?? env.systemErrorAlertWindowMinutes;
  return takeFixedWindowSlot(key, { maxRequests: maxSends, windowMinutes });
}

/**
 * Gives back one slot of a claimed budget: used only when every send of a claimed call failed, so a failed
 * send does not silence the next attempt for a whole window (Story 0.i1a, decision 8). Best effort: a database
 * error is logged (the key only) and swallowed.
 */
export async function releaseAlertEmailBudget(key: string): Promise<void> {
  try {
    await db
      .update(alertEmailRateLimits)
      .set({ sendCount: sql`GREATEST(${alertEmailRateLimits.sendCount} - 1, 0)`, updatedAt: new Date() })
      .where(eq(alertEmailRateLimits.key, key));
  } catch (error) {
    console.error(`[Alert Email Budget] Failed to release a slot for ${key}:`, error instanceof Error ? error.message : 'unknown error');
  }
}

export const MODERATOR_NOTIFY_KEY_PREFIX = 'moderator-notify:';
const MODERATOR_NOTIFY_PRUNE_AFTER_DAYS = 30;

/**
 * Best-effort cleanup (Story 0.i1a, decision 9): the helper writes one row per distinct template and entity, so
 * rows whose window opened more than 30 days ago are deleted. It only ever matches `moderator-notify:` keys,
 * so it can never touch the `reportSystemError` row. Errors are logged and swallowed.
 */
export async function pruneModeratorNotifyThrottle(): Promise<void> {
  try {
    await db
      .delete(alertEmailRateLimits)
      .where(
        and(
          like(alertEmailRateLimits.key, `${MODERATOR_NOTIFY_KEY_PREFIX}%`),
          sql`${alertEmailRateLimits.windowStartAt} < now() - make_interval(days => ${MODERATOR_NOTIFY_PRUNE_AFTER_DAYS})`
        )
      );
  } catch (error) {
    console.error('[Alert Email Budget] Failed to prune old moderator-notify throttle rows:', error instanceof Error ? error.message : 'unknown error');
  }
}
