import { sql, type SQL } from 'drizzle-orm';
import { events } from '@festgrid/database';

/**
 * Dev Note (discovered during Story 3.6v's own weight/threshold validation against the CC-024 reference posts) -- a multi-event post
 * (Story 3.6s) extracts several genuinely distinct events sharing the SAME postId at different extractionOrdinals. Without this
 * exclusion, processing a later ordinal could find an earlier ordinal's already-inserted sibling event as a "candidate" and merge two
 * deliberately-split events back together. AC1's idempotency lookup only catches a redelivery of the EXACT same (postId, ordinal) pair,
 * so the sibling case is guarded here: never match against an event already linked (via event_posts) to this same new item's postId.
 * Shared by the ordinary candidate query, the race-pack search and the month-placeholder admission (Story 11.35).
 */
export function buildSameSourcePostGuard(postId: string): SQL {
  return sql`NOT EXISTS (
          SELECT 1 FROM event_posts ep_self
          WHERE ep_self.event_id = ${events.id} AND ep_self.post_id = ${postId}
        )`;
}
