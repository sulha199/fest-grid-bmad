import { sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { getEventGroupDetectorInstants } from '../../env.js';
import {
  createdAfterSwitch,
  type EventGroupDetectorInstants,
  EVENT_GROUP_ACTIVITY_WINDOW_DAYS_BEFORE,
  EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER,
  EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT,
  EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT,
  type EventGroupKind,
  type GroupCandidate,
  type GroupEventFacts,
  type GroupPlan,
} from '@festgrid/domain/events';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import { ACTIVE_EVENT, DAY_RANGE_LATERAL, FACT_COLUMNS, MAIN_SCHEDULE_LATERAL } from './event-fact-sql.js';
import { eventGroupsPort } from '../ports/event-groups.js';
import { attachMember, createGroupWithMembers, markEventEvaluated, takeEventGroupWriteLock } from './event-group-writer.js';

/**
 * Story 13.1 part A (AD-63 Rules 2 to 5): detection after ingestion. `detectGroupsForEvent` reads one event, checks that it may be
 * evaluated, fetches bounded candidates by detector, hands the facts to the pure planner in `packages/domain`, and applies the plan through
 * the group writer. Code only: no model call. It runs AFTER the ingestion transaction has committed, in its own short transaction, and
 * never throws into ingestion (the caller catches; a failure leaves the event unevaluated).
 *
 * The log line carries ids, codes and counts only: never an event name, a group name or a series key.
 */

export type DetectGroupsOutcome =
  | { outcome: 'off' }
  | { outcome: 'skipped'; reason: 'not-found' | 'deleted' | 'already-evaluated' | 'already-grouped' | 'stub' | 'before-switch' }
  | { outcome: 'none'; reason: string }
  | { outcome: 'attached'; groupId: string }
  | { outcome: 'created'; groupId: string; kind: EventGroupKind; members: number }
  | { outcome: 'cap-reached' };

const DAY_MS = 86_400_000;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

interface FactRow {
  id: string;
  account_id: string | null;
  event_name: string;
  core_event_name: string | null;
  series_key: string | null;
  activity_type: string | null;
  organizer_name: string | null;
  detail_level: string | null;
  group_detection_state: string | null;
  created_at: string;
  first_date: string | null;
  last_date: string | null;
  place: string | null;
  resolution: string | null;
  country: string | null;
}

interface CandidateRow extends FactRow {
  group_id: string | null;
  group_kind: EventGroupKind | null;
  group_start: string | null;
  group_end: string | null;
  activity_group_id: string | null;
  sim: number | null;
}

function seriesKeyName(row: FactRow): string {
  return row.core_event_name?.trim() || row.event_name;
}

function toFacts(row: FactRow, derivedSeriesKey: string): GroupEventFacts {
  return {
    id: row.id,
    accountId: row.account_id,
    eventName: row.event_name,
    coreEventName: row.core_event_name,
    // An event stored before the detectors existed has no key yet (no backfill): derive it the same way the first evaluation stores it.
    seriesKey: row.series_key ?? (derivedSeriesKey || null),
    activityType: row.activity_type,
    organizerName: row.organizer_name,
    detailLevel: row.detail_level,
    createdAt: row.created_at,
    firstDate: row.first_date,
    lastDate: row.last_date,
    placeText: row.place,
    locationResolution: row.resolution,
    countryCode: row.country,
  };
}

function toCandidate(row: CandidateRow, derivedSeriesKey: string): GroupCandidate {
  return {
    ...toFacts(row, derivedSeriesKey),
    detectionState: row.group_detection_state,
    group: row.group_id
      ? { id: row.group_id, kind: row.group_kind!, windowStartDate: row.group_start, windowEndDate: row.group_end }
      : null,
    activityGroupId: row.activity_group_id,
    similarity: row.sim,
  };
}

/** The candidates as the planner reads them. The rows without a stored series key get theirs in one port call. */
async function toCandidates(rows: CandidateRow[]): Promise<GroupCandidate[]> {
  const missing = rows.filter((row) => row.series_key === null);
  const keys = missing.length > 0 ? await eventGroupsPort.seriesKeys(missing.map(seriesKeyName)) : [];
  const derived = new Map(missing.map((row, index) => [row.id, keys[index]]));
  return rows.map((row) => toCandidate(row, derived.get(row.id) ?? ''));
}

async function queryRows<T>(executor: DbExecutor, query: SQL): Promise<T[]> {
  return (await executor.execute(query)) as unknown as T[];
}

async function readEventRow(executor: DbExecutor, eventId: string): Promise<(FactRow & { group_id: string | null; deleted: boolean }) | null> {
  const rows = await queryRows<FactRow & { group_id: string | null; deleted: boolean }>(
    executor,
    sql`SELECT ${FACT_COLUMNS}, e.group_id::text AS group_id, (e.deleted_at IS NOT NULL OR e.merged_into_event_id IS NOT NULL) AS deleted
        FROM events e LEFT JOIN posts p ON p.id = e.post_id ${DAY_RANGE_LATERAL} ${MAIN_SCHEDULE_LATERAL}
        WHERE e.id = ${eventId}`,
  );
  return rows[0] ?? null;
}

const CANDIDATE_LIMIT = 200;

/** The candidate columns: the facts plus the ACTIVE group of the candidate and the ACTIVE ACTIVITY group anchored at it. */
function candidateSelect(similarity: SQL): SQL {
  return sql`SELECT ${FACT_COLUMNS},
      g.id::text AS group_id, g.kind::text AS group_kind, to_char(g.window_start_date, 'YYYY-MM-DD') AS group_start, to_char(g.window_end_date, 'YYYY-MM-DD') AS group_end,
      (SELECT ag.id::text FROM event_groups ag WHERE ag.anchor_event_id = e.id AND ag.kind = 'ACTIVITY' AND ag.status = 'ACTIVE' LIMIT 1) AS activity_group_id,
      ${similarity} AS sim
    FROM events e
    LEFT JOIN posts p ON p.id = e.post_id
    ${DAY_RANGE_LATERAL} ${MAIN_SCHEDULE_LATERAL}
    LEFT JOIN event_groups g ON g.id = e.group_id AND g.status = 'ACTIVE'`;
}

async function fetchCandidates(executor: DbExecutor, event: GroupEventFacts, instants: EventGroupDetectorInstants): Promise<GroupCandidate[]> {
  const first = event.firstDate!;
  const last = event.lastDate ?? first;
  const rows = new Map<string, CandidateRow>();
  const add = (list: CandidateRow[]): void => list.forEach((row) => rows.set(row.id, row));
  const notSelf = sql`e.id <> ${event.id} AND ${ACTIVE_EVENT} AND e.detail_level <> 'stub' AND d.first_date IS NOT NULL`;
  const accountId = event.accountId;

  if (accountId !== null && createdAfterSwitch(event.createdAt, instants.activity) && event.activityType !== null && event.activityType !== 'NONE') {
    // Main events of the same account whose own window (28 days before the first day up to the last day) holds the activity's first date.
    add(
      await queryRows<CandidateRow>(
        executor,
        sql`${candidateSelect(sql`NULL::float8`)}
            WHERE ${notSelf} AND p.account_id = ${accountId} AND (e.activity_type IS NULL OR e.activity_type = 'NONE')
              AND d.first_date <= ${addDays(first, EVENT_GROUP_ACTIVITY_WINDOW_DAYS_BEFORE)}::date AND d.last_date >= ${first}::date
            ORDER BY d.first_date, e.id LIMIT ${CANDIDATE_LIMIT}`,
      ),
    );
    return toCandidates([...rows.values()]);
  }

  if (accountId !== null && createdAfterSwitch(event.createdAt, instants.programmeTitle)) {
    add(
      await queryRows<CandidateRow>(
        executor,
        sql`${candidateSelect(sql`NULL::float8`)}
            WHERE ${notSelf} AND p.account_id = ${accountId} AND e.event_name ~ '\\s[-–—]\\s'
              AND d.first_date <= ${last}::date AND d.last_date >= ${first}::date
            ORDER BY d.first_date, e.id LIMIT ${CANDIDATE_LIMIT}`,
      ),
    );
  }

  if (accountId !== null && createdAfterSwitch(event.createdAt, instants.seriesSameAccount)) {
    add(
      await queryRows<CandidateRow>(
        executor,
        sql`${candidateSelect(sql`NULL::float8`)}
            WHERE ${notSelf} AND p.account_id = ${accountId}
              AND d.first_date <= ${addDays(last, EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT)}::date AND d.last_date >= ${addDays(first, -EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT)}::date
            ORDER BY abs(d.first_date - ${first}::date), e.id LIMIT ${CANDIDATE_LIMIT}`,
      ),
    );
  }

  if (event.seriesKey && createdAfterSwitch(event.createdAt, instants.seriesCrossAccount)) {
    // `%` uses the trigram index (bare column left of it); the explicit similarity is the real threshold. the same-organizer similarity is the lowest the planner accepts.
    add(
      await queryRows<CandidateRow>(
        executor,
        sql`${candidateSelect(sql`similarity(e.series_key, ${event.seriesKey})::float8`)}
            WHERE ${notSelf} AND e.series_key % ${event.seriesKey} AND similarity(e.series_key, ${event.seriesKey}) >= ${EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER}
              AND (p.account_id IS DISTINCT FROM ${accountId}::uuid)
              AND d.first_date <= ${addDays(last, EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT)}::date AND d.last_date >= ${addDays(first, -EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT)}::date
            ORDER BY similarity(e.series_key, ${event.seriesKey}) DESC, e.id LIMIT 50`,
      ),
    );
  }
  return toCandidates([...rows.values()]);
}

function applyLog(eventId: string, result: DetectGroupsOutcome): void {
  console.log(JSON.stringify({ event: 'event_group_detection', eventId, ...result }));
}

/**
 * Detects the group of one event and writes it (AC 4 to 8). The series key is computed and stored here, on the first evaluation. A stub
 * is left unevaluated so a later promotion is evaluated then; so is an event stopped by the daily cap (`event_group_cap_reached`).
 */
export async function detectGroupsForEvent(eventId: string, options: { executor?: DbExecutor; now?: Date } = {}): Promise<DetectGroupsOutcome> {
  const instants = getEventGroupDetectorInstants();
  if (Object.values(instants).every((instant) => instant === null)) return { outcome: 'off' };

  const run = async (executor: DbExecutor): Promise<DetectGroupsOutcome> => {
    // LOCK ORDER: the group write lock comes first, before any row of `events` is read or written, and the candidates are read under it.
    // A transaction that holds the lock may update the same event row (attach it), so row-then-lock here could deadlock; and with the
    // lock held, a concurrent detection has finished (and is visible) before this one plans, so a plan is not made on stale candidates.
    // (A stuck lock gives up after 10 s, set below in the transaction this function opens itself.)
    await takeEventGroupWriteLock(executor);
    const row = await readEventRow(executor, eventId);
    if (!row) return { outcome: 'skipped', reason: 'not-found' };
    if (row.deleted) return { outcome: 'skipped', reason: 'deleted' };
    if (row.group_detection_state !== null) return { outcome: 'skipped', reason: 'already-evaluated' };
    if (row.group_id !== null) return { outcome: 'skipped', reason: 'already-grouped' };
    if (row.detail_level === 'stub') return { outcome: 'skipped', reason: 'stub' };

    const [seriesKey] = await eventGroupsPort.seriesKeys([seriesKeyName(row)]);
    await executor.execute(sql`UPDATE events SET series_key = ${seriesKey === '' ? null : seriesKey} WHERE id = ${eventId}`);
    const event: GroupEventFacts = { ...toFacts(row, ''), seriesKey: seriesKey === '' ? null : seriesKey };
    if (!Object.values(instants).some((instant) => createdAfterSwitch(event.createdAt, instant))) {
      return { outcome: 'skipped', reason: 'before-switch' };
    }

    const candidates = event.firstDate === null ? [] : await fetchCandidates(executor, event, instants);
    const plan: GroupPlan = await eventGroupsPort.planGroup(event, candidates, instants);

    if (plan.action === 'attach') {
      const attached = await attachMember(executor, plan.groupId, eventId);
      if (attached.status === 'attached') return { outcome: 'attached', groupId: plan.groupId };
      await markEventEvaluated(executor, eventId);
      return { outcome: 'none', reason: `attach-${attached.status}` };
    }
    if (plan.action === 'create') {
      const created = await createGroupWithMembers(executor, {
        name: plan.name,
        kind: plan.kind,
        source: plan.source,
        confidence: plan.confidence,
        anchorEventId: plan.anchorEventId,
        memberEventIds: plan.memberEventIds,
        requiredMemberId: eventId,
        enforceDailyCap: true,
        now: options.now,
      });
      if (created.status === 'cap-reached') {
        console.log(JSON.stringify({ event: 'event_group_cap_reached', eventId }));
        return { outcome: 'cap-reached' };
      }
      if (created.status === 'activity-group-exists') {
        const attached = await attachMember(executor, created.groupId, eventId);
        if (attached.status === 'attached') return { outcome: 'attached', groupId: created.groupId };
        await markEventEvaluated(executor, eventId);
        return { outcome: 'none', reason: `attach-${attached.status}` };
      }
      if (created.status === 'members-unavailable') {
        // A member or the event itself was taken since the plan (not reachable while the lock is held from the start, but the writer
        // still re-checks): the event is NOT marked evaluated, so a later pass can plan it again.
        return { outcome: 'none', reason: 'members-unavailable' };
      }
      return { outcome: 'created', groupId: created.groupId, kind: plan.kind, members: created.memberEventIds.length };
    }
    // A stub (not reached: filtered above) and an event no detector is on for are left as they are; everything else is final.
    if (plan.reason !== 'detector-off') await markEventEvaluated(executor, eventId);
    return { outcome: 'none', reason: plan.reason };
  };

  // `SET LOCAL` lasts to the end of the transaction, so it is set only in the transaction opened here: a caller's own transaction keeps
  // its own `lock_timeout` for its later row locks. A stuck lock gives up after 10 s instead of holding the Ingestor until its own
  // timeout (the error is caught by the hook).
  const result = options.executor
    ? await run(options.executor)
    : await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '10s'`);
        return run(tx);
      });
  applyLog(eventId, result);
  return result;
}

/**
 * The ingestion hook: runs detection and never lets a failure reach the caller (a failure never fails or rolls back ingestion, AC 8).
 * Logs the error class only.
 */
export async function detectGroupsAfterIngestion(eventId: string): Promise<void> {
  try {
    await detectGroupsForEvent(eventId);
  } catch (error) {
    console.error(JSON.stringify({ event: 'event_group_detection_failed', eventId, error: error instanceof Error ? error.name : 'unknown' }));
  }
}
