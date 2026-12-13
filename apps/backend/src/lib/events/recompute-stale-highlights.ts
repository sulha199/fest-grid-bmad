import { and, asc, gt, isNotNull, lt } from 'drizzle-orm';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { events } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION } from '@festgrid/domain';
import { db } from '../../db/client.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

/**
 * Story 11.13 (AD-59 Rule 4): the step of the 5-minute `job-engine-sweep` that rewrites the stored highlight of ACTIVE events whose
 * `highlight_rules_version` is older than the code's. Database only: no LLM, no new Lambda or rule. A NULL version is NOT older (owner
 * answer 2026-12-12): the first fill is Story 11.11's. Past events keep their stored text. Each event is refreshed in its own transaction.
 *
 * Bounds (code review 2026-12-13): at most `HIGHLIGHT_RECOMPUTE_BATCH` events REFRESHED per run, read in pages by a keyset on the id, so an
 * event that keeps failing (logged, skipped) is stepped over and never fills the batch or hides the stale events after it; at most
 * `HIGHLIGHT_RECOMPUTE_MAX_FAILURES` failures per run; and a time budget (`HIGHLIGHT_RECOMPUTE_BUDGET_MS`) checked before each event, so a
 * slow run stops by itself and leaves the retention and the announcer steps of the same tick their time. The next tick continues.
 */
export const HIGHLIGHT_RECOMPUTE_BATCH = 100;
export const HIGHLIGHT_RECOMPUTE_MAX_FAILURES = 20;
export const HIGHLIGHT_RECOMPUTE_BUDGET_MS = 60_000;

export interface RecomputeStaleHighlightsOptions {
  /** One instant for the whole run ("active" is judged at it). */
  now?: Date;
  batch?: number;
  /** Page size of the id keyset read. */
  pageSize?: number;
  maxFailures?: number;
  budgetMs?: number;
  /** Test seam: the clock of the time budget. */
  clock?: () => number;
}

/** Returns the number of events refreshed. */
export async function recomputeStaleHighlights(options: RecomputeStaleHighlightsOptions = {}): Promise<number> {
  const instant = (options.now ?? new Date()).toISOString();
  const batch = options.batch ?? HIGHLIGHT_RECOMPUTE_BATCH;
  const pageSize = options.pageSize ?? batch;
  const maxFailures = options.maxFailures ?? HIGHLIGHT_RECOMPUTE_MAX_FAILURES;
  const clock = options.clock ?? Date.now;
  const deadline = clock() + (options.budgetMs ?? HIGHLIGHT_RECOMPUTE_BUDGET_MS);

  let refreshed = 0;
  let failed = 0;
  let cursor: string | null = null;
  outer: while (refreshed < batch && failed < maxFailures) {
    const stale: { id: string }[] = await db
      .select({ id: events.id })
      .from(events)
      .where(
        and(
          buildActiveEventCondition(instant, events),
          isNotNull(events.highlightRulesVersion),
          lt(events.highlightRulesVersion, HIGHLIGHT_RULES_VERSION),
          cursor === null ? undefined : gt(events.id, cursor)
        )
      )
      .orderBy(asc(events.id))
      .limit(pageSize);
    if (stale.length === 0) break;
    for (const { id } of stale) {
      if (refreshed >= batch || failed >= maxFailures || clock() >= deadline) break outer;
      cursor = id;
      try {
        await db.transaction(async (tx) => {
          await refreshEventDerivedFields(tx, id);
        });
        refreshed += 1;
      } catch (error) {
        failed += 1;
        console.error(`[job-engine-sweep] highlight recompute failed for event ${id}; continuing:`, error);
      }
    }
    if (stale.length < pageSize) break;
  }
  if (refreshed > 0) console.log(`[job-engine-sweep] recomputed the highlight of ${refreshed} event(s)`);
  return refreshed;
}
