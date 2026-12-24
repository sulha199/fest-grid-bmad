import { sql, type SQL } from 'drizzle-orm';
import { events } from '@festgrid/database';

/**
 * The core-name leg of a candidate query, shared by the race-pack search (Story 11.10) and the core-name clue (Story 11.30), built in
 * one place so the index-shape test reads the SQL the queries run. Bare indexed columns on the left of `%` (the GIN trigram indexes
 * `idx_events_core_event_name_trgm` and `idx_events_event_name_trgm` serve the column, never a function over it); a stored event
 * without a core name (NULL or empty) is matched on its raw name.
 */
export function buildCoreNameCondition(nameInput: string): SQL {
  return sql`(${events.coreEventName} % ${nameInput} OR ((${events.coreEventName} IS NULL OR ${events.coreEventName} = '') AND ${events.eventName} % ${nameInput}))`;
}

/** The name a stored candidate offers the core comparison: its trimmed core name, else its raw name. Used in the similarity filter and score only, never as the `%` leg. */
export function candidateCoreNameExpression(): SQL {
  return sql`COALESCE(NULLIF(btrim(${events.coreEventName}), ''), ${events.eventName})`;
}

/** pg_trgm similarity of the stored candidate's core input and the new event's core input. */
export function coreNameSimilarityExpression(nameInput: string): SQL {
  return sql`similarity(${candidateCoreNameExpression()}, ${nameInput})`;
}
