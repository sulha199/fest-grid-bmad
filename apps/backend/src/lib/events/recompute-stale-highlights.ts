import { and, asc, isNotNull, lt } from 'drizzle-orm';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { events } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION } from '@festgrid/domain';
import { db } from '../../db/client.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

/**
 * Story 11.13 (AD-59 Rule 4): the step of the 5-minute `job-engine-sweep` that rewrites the stored highlight of ACTIVE events whose
 * `highlight_rules_version` is older than the code's. Database only: no LLM, no new Lambda or rule. A NULL version is NOT older (owner
 * answer 2026-12-12): the first fill is Story 11.11's. Past events keep their stored text. At most `HIGHLIGHT_RECOMPUTE_BATCH` events per
 * run, ordered by id, each in its own transaction; a failing event is logged and skipped so it can never block the ones after it.
 */
export const HIGHLIGHT_RECOMPUTE_BATCH = 100;

export interface RecomputeStaleHighlightsOptions {
  /** One instant for the whole run ("active" is judged at it). */
  now?: Date;
  batch?: number;
  /** The version the code writes; tests pass a higher one to make stored rows stale. */
  rulesVersion?: number;
}

/** Returns the number of events refreshed. */
export async function recomputeStaleHighlights(options: RecomputeStaleHighlightsOptions = {}): Promise<number> {
  const instant = (options.now ?? new Date()).toISOString();
  const rulesVersion = options.rulesVersion ?? HIGHLIGHT_RULES_VERSION;
  const stale = await db
    .select({ id: events.id })
    .from(events)
    .where(and(buildActiveEventCondition(instant, events), isNotNull(events.highlightRulesVersion), lt(events.highlightRulesVersion, rulesVersion)))
    .orderBy(asc(events.id))
    .limit(options.batch ?? HIGHLIGHT_RECOMPUTE_BATCH);

  let refreshed = 0;
  for (const { id } of stale) {
    try {
      await db.transaction(async (tx) => {
        await refreshEventDerivedFields(tx, id);
      });
      refreshed += 1;
    } catch (error) {
      console.error(`[job-engine-sweep] highlight recompute failed for event ${id}; continuing:`, error);
    }
  }
  if (refreshed > 0) console.log(`[job-engine-sweep] recomputed the highlight of ${refreshed} event(s)`);
  return refreshed;
}
