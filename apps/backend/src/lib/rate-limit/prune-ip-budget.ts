import { and, like, sql } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';
import { IP_LIMIT_KEY_PREFIX } from './ip-budget.js';

const IP_LIMIT_PRUNE_AFTER_DAYS = 2;

/**
 * Best-effort cleanup (Story 0.57, AC 3), run by the job-engine sweep's `retention` step: deletes `ip-limit:` rows whose window opened more
 * than 2 days ago (a window is at most 24 h, so none of them can still be in force). It only ever matches `ip-limit:` keys. Errors are
 * logged (message only) and swallowed.
 */
export async function pruneIpRateLimitRows(): Promise<void> {
  try {
    await db
      .delete(alertEmailRateLimits)
      .where(
        and(
          like(alertEmailRateLimits.key, `${IP_LIMIT_KEY_PREFIX}%`),
          sql`${alertEmailRateLimits.windowStartAt} < now() - make_interval(days => ${IP_LIMIT_PRUNE_AFTER_DAYS})`
        )
      );
  } catch (error) {
    console.error('[IP Budget] Failed to prune old ip-limit rows:', error instanceof Error ? error.message : 'unknown error');
  }
}
