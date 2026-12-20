import { and, eq, exists, inArray, isNull, not, or, sql } from 'drizzle-orm';
import { buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { events, registrationOptions } from '@festgrid/database';
import { db } from '../../db/client.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 12.8 (AC 10, AD-55 Rule 2, AD-8 exception) -- the retention sweep of registration phones: a `PHONE` or `WHATSAPP` option is
 * HARD-deleted once its event is past "event end + 1 day". The definition of "within retention" is only
 * `buildEventWithinRetentionCondition` (packages/graphql-select); this file uses its NEGATION and never writes a second one. The builder has
 * no soft-delete guard on purpose, so a soft-deleted event's phones are reached too. A phone row with no number (a mixed-version rollout
 * leftover) is deleted as well. A `LINK`, `QR` or file row is never touched.
 *
 * Bounded: at most `MAX_IDS_PER_STATEMENT` ids per statement and `MAX_BATCHES_PER_RUN` statements per run (a run ends early when a statement
 * removes nothing); the next 5-minute tick takes the rest. Database only (no vendor call). It logs a count, never a number.
 */
export const MAX_IDS_PER_STATEMENT = 500;
export const MAX_BATCHES_PER_RUN = 10;

export async function deleteExpiredRegistrationPhones(options: { executor?: DbExecutor; now?: Date; eventIds?: readonly string[] } = {}): Promise<number> {
  const executor = options.executor ?? db;
  const nowIso = (options.now ?? new Date()).toISOString();
  // An empty `eventIds` means "these events: none" (a test option), never "every event": `inArray` with no values is an error.
  if (options.eventIds?.length === 0) return 0;
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    // The candidate ids are locked (`FOR UPDATE SKIP LOCKED`): two overlapping sweeps take different rows (no double count), and a row a
    // `mergeEvents` repoint holds is left for the next tick. The DELETE then re-checks the retention condition against the row's CURRENT
    // event (a correlated `EXISTS`), so a row repointed from an expired loser to a live winner after the ids were read is not deleted.
    const candidates = executor
      .select({ id: registrationOptions.id })
      .from(registrationOptions)
      .innerJoin(events, eq(events.id, registrationOptions.eventId))
      .where(
        and(
          inArray(registrationOptions.type, ['PHONE', 'WHATSAPP']),
          or(isNull(registrationOptions.phoneE164), not(buildEventWithinRetentionCondition(nowIso, events))),
          // `eventIds` limits a run to the rows of those events (tests; the job-engine sweep passes none and covers every event).
          ...(options.eventIds ? [inArray(registrationOptions.eventId, [...options.eventIds])] : [])
        )
      )
      .limit(MAX_IDS_PER_STATEMENT)
      .for('update', { of: registrationOptions, skipLocked: true });
    const expiredNow = executor
      .select({ one: sql`1` })
      .from(events)
      .where(and(eq(events.id, registrationOptions.eventId), not(buildEventWithinRetentionCondition(nowIso, events))));
    const removed = await executor
      .delete(registrationOptions)
      .where(
        and(
          inArray(registrationOptions.id, candidates),
          inArray(registrationOptions.type, ['PHONE', 'WHATSAPP']),
          or(isNull(registrationOptions.phoneE164), exists(expiredNow))
        )
      )
      .returning({ id: registrationOptions.id });
    deleted += removed.length;
    // Stop only when a statement removed nothing: a full batch of candidates can lose rows to a lock or to the retention re-check, so a
    // short result does not mean the backlog is drained.
    if (removed.length === 0) break;
  }
  return deleted;
}
