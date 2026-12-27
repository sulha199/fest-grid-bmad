import { sql, type SQL } from 'drizzle-orm';
import { eventMatchCandidates } from '@festgrid/database';
import { eventIsOver } from './event-over.js';

/**
 * SQL form of the "both events are over" rule of `getSuggestionExpiryReason` (`packages/domain`), for a row
 * of `event_match_candidates`: `eventIsOver` for each event of the pair.
 *
 * The AI dedup review leaves such a pair out of its export and refuses it in apply. It writes nothing:
 * closing the row is the expiry tool's job (`expire-stale-match-suggestions.ts`).
 *
 * It looks at dates only, not at whether an event was deleted or merged away: apply checks that first
 * (`stale-pair`), and the export counts such a row with past dates as finished (the expiry tool closes it either way).
 *
 * Use it in a `WHERE` clause only (see `eventIsOver`).
 */
export function matchSuggestionBothOver(today: string): SQL {
  return sql`(${eventIsOver(eventMatchCandidates.eventId, today)} and ${eventIsOver(eventMatchCandidates.candidateEventId, today)})`;
}
