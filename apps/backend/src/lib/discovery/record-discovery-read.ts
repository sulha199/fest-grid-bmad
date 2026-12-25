import { sql } from 'drizzle-orm';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { isPersonalizationOnFor } from './personalization-access.js';
import type { DiscoveryCallKind } from './read-pipeline.js';

/**
 * Story 15.5 (AD-67 rule 7, contracts 2.6): what a read records. Today only `open_days` and `last_opened_at`, once per viewer day, on first
 * calls, with personalization on (switch, then the user's setting; a `personalized: false` call is recorded too). One statement; a day already
 * present updates nothing. Story 15.9 adds `discovered_ids` inside this function (`returnedIds` is accepted for it and not used here). An error
 * is logged (name only) and never fails the list.
 */
export async function recordDiscoveryRead(args: {
  userId: string;
  now: Date;
  timezone: string;
  callKind: DiscoveryCallKind;
  returnedIds: string[];
}): Promise<void> {
  if (args.callKind !== 'first') return;
  try {
    if (!(await isPersonalizationOnFor(args.userId))) return;
    const day = resolveTodayISO(args.now, args.timezone);
    const nowIso = args.now.toISOString();
    await db.execute(sql`
      INSERT INTO user_discovery_state (user_id, open_days, last_opened_at, created_at, updated_at)
      VALUES (${args.userId}::uuid, ARRAY[${day}::date], ${nowIso}::timestamptz, ${nowIso}::timestamptz, ${nowIso}::timestamptz)
      ON CONFLICT (user_id) DO UPDATE SET
        open_days = ARRAY(
          SELECT d FROM (SELECT DISTINCT x AS d FROM unnest(user_discovery_state.open_days || ${day}::date) AS x) AS days
          WHERE d > (SELECT max(m) FROM unnest(user_discovery_state.open_days || ${day}::date) AS m) - 7 ORDER BY d
        ),
        last_opened_at = ${nowIso}::timestamptz,
        updated_at = ${nowIso}::timestamptz
      WHERE NOT (${day}::date = ANY(user_discovery_state.open_days))
    `);
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_record_read_failed', message: error instanceof Error ? error.name : 'error' }));
  }
}
