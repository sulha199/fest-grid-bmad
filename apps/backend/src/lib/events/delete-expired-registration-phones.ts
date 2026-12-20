import { and, eq, inArray, isNull, not, or } from 'drizzle-orm';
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
 * Bounded: at most `MAX_IDS_PER_STATEMENT` ids per statement and `MAX_BATCHES_PER_RUN` statements per run; the next 5-minute tick takes
 * the rest. Database only (no vendor call). It logs a count, never a number.
 */
export const MAX_IDS_PER_STATEMENT = 500;
export const MAX_BATCHES_PER_RUN = 10;

export async function deleteExpiredRegistrationPhones(options: { executor?: DbExecutor; now?: Date } = {}): Promise<number> {
  const executor = options.executor ?? db;
  const nowIso = (options.now ?? new Date()).toISOString();
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    const rows = await executor
      .select({ id: registrationOptions.id })
      .from(registrationOptions)
      .innerJoin(events, eq(events.id, registrationOptions.eventId))
      .where(
        and(
          inArray(registrationOptions.type, ['PHONE', 'WHATSAPP']),
          or(isNull(registrationOptions.phoneE164), not(buildEventWithinRetentionCondition(nowIso, events)))
        )
      )
      .limit(MAX_IDS_PER_STATEMENT);
    if (rows.length === 0) break;
    await executor.delete(registrationOptions).where(
      inArray(
        registrationOptions.id,
        rows.map((row) => row.id)
      )
    );
    deleted += rows.length;
    if (rows.length < MAX_IDS_PER_STATEMENT) break;
  }
  return deleted;
}
