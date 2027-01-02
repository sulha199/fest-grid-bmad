import { sql } from 'drizzle-orm';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { DiscoveryCallKind } from './read-pipeline.js';

/** AD-66 rule 7: the record keeps the newest this many ids (migration 0114 CHECKs `cardinality(discovered_ids) <= 2000`; the CHECK rejects, it never trims). */
export const DISCOVERED_IDS_MAX = 2000;

/**
 * Story 15.5 / 15.9 (AD-67 rule 7, AD-66 rule 7, contracts 2.6): what a read records, with personalization on (`personalizationOn`, decided once by
 * `readDiscoveryPage`: switch, then the user's setting; a `personalized: false` call is recorded too). No statement when it is false.
 * Two parts, each in its own `try`, so one failing never skips the other:
 * - open days: first calls only, one statement, once per viewer day (Story 15.5);
 * - discovered: every call kind with returned cards, one upsert; the ids of the returned cards are added distinct, oldest first, a repeated id
 *   moves to the newest end, the newest 2,000 kept (the trim and de-duplication are in the same statement).
 *   Story 15.10 (AD-64 rule 4): the update runs only when the user's `reset_at` is not later than this read's `now`, in the same statement, so a read
 *   that finished just after a reset writes nothing into the cleared record. The insert branch (no row yet) needs no guard: a reset leaves a row.
 * An error is logged (name and part only) and never fails the list.
 */
export async function recordDiscoveryRead(args: {
  userId: string;
  now: Date;
  timezone: string;
  callKind: DiscoveryCallKind;
  returnedIds: string[];
  personalizationOn: boolean;
}): Promise<void> {
  if (!args.personalizationOn) return;
  const nowIso = args.now.toISOString();
  if (args.callKind === 'first') {
    try {
      const day = resolveTodayISO(args.now, args.timezone);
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
      logRecordFailure('OPEN_DAYS', error);
    }
  }
  // The ids are event ids of returned cards (UUIDs from the database): no comma, safe in one text parameter (the pooler runs `prepare: false`).
  const incoming = [...new Set(args.returnedIds.filter((id) => typeof id === 'string' && id.length > 0))].slice(-DISCOVERED_IDS_MAX);
  if (incoming.length === 0) return;
  try {
    const csv = incoming.join(',');
    const max = sql.raw(String(DISCOVERED_IDS_MAX));
    await db.execute(sql`
      INSERT INTO user_discovery_state (user_id, discovered_ids, created_at, updated_at)
      VALUES (${args.userId}::uuid, string_to_array(${csv}, ',')::uuid[], ${nowIso}::timestamptz, ${nowIso}::timestamptz)
      ON CONFLICT (user_id) DO UPDATE SET
        discovered_ids = ARRAY(
          SELECT kept.id FROM (
            SELECT t.id, max(t.ord) AS pos
            FROM unnest(user_discovery_state.discovered_ids || EXCLUDED.discovered_ids) WITH ORDINALITY AS t(id, ord)
            WHERE t.id IS NOT NULL
            GROUP BY t.id
            ORDER BY pos DESC
            LIMIT ${max}
          ) kept ORDER BY kept.pos ASC
        ),
        updated_at = ${nowIso}::timestamptz
      WHERE user_discovery_state.reset_at IS NULL OR user_discovery_state.reset_at <= ${nowIso}::timestamptz
    `);
  } catch (error) {
    logRecordFailure('DISCOVERED', error);
  }
}

function logRecordFailure(part: 'OPEN_DAYS' | 'DISCOVERED', error: unknown): void {
  console.error(JSON.stringify({ event: 'discovery_record_read_failed', part, message: error instanceof Error ? error.name : 'error' }));
}
