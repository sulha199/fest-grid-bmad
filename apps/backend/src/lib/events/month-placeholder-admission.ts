import { and, asc, desc, isNull, or, eq, sql, type SQL } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { normalizeMonthSchedule, selectRacePackNameInput, type EventInsertValues, type MonthRuleCase, type MonthRuleGate, type MatchTier, type ScheduleInsertValues } from '@festgrid/domain/events';
import type { DbExecutor } from './set-event-primary-post.js';
import { buildCoreNameCondition, coreNameSimilarityExpression } from './core-name-condition.js';
import { buildSameSourcePostGuard } from './same-source-post-guard.js';

/** The name-similarity floor of every candidate query (the same 0.3 as the ordinary search). */
const NAME_SIMILARITY_FLOOR = 0.3;

/** Story 11.35 (AC 2): at most this many EVENTS are admitted by the M1/M2 query (the per-event limit, not a per-row one). */
export const MONTH_ADMISSION_LIMIT = 20;

/** How the switch `DEDUP_MONTH_PLACEHOLDER` acts (read once in `env.ts`). */
export type MonthRuleSwitch = 'off' | 'place' | 'all';

/**
 * Story 11.35 (AD-30 Rule 7 rule M, AD-60 Rule 5): what rule M found, for the `event_dedup_decision` line. Numbers, ids and codes only.
 * `monthRule` is the case of the best rule-M candidate (`null` when none was evaluated); `monthShadowTier` its final tier after the cap
 * (`none` when none); `monthGate` the first failing gate of that candidate, `name-weak`, `shadow-error` or `null` when it lifted.
 */
export interface MonthRuleData {
  monthRule: MonthRuleCase | null;
  monthShadowTier: MatchTier | 'none';
  monthCandidateEventId: string | null;
  monthGate: MonthRuleGate | 'shadow-error' | null;
  monthNameOnly: boolean;
  monthPlaceAnchor: boolean;
  monthRuleSwitch: MonthRuleSwitch;
}

/** The data of a search where rule M found nothing (or did not run). */
export function neutralMonthRuleData(monthRuleSwitch: MonthRuleSwitch): MonthRuleData {
  return { monthRule: null, monthShadowTier: 'none', monthCandidateEventId: null, monthGate: null, monthNameOnly: false, monthPlaceAnchor: false, monthRuleSwitch };
}

export interface MonthAdmissionRow {
  eventId: string;
  rawSim: number;
  coreSim: number;
}

/**
 * The M1/M2 admission condition on the stored schedule rows. M1: a stored `month` row whose month contains one of the new `day` dates (the
 * stored whole-month range, so the same year by construction). M2: a stored `day` row inside the month of one of the new `month` rows.
 * `null` when the new event has neither kind of row (nothing to look for).
 */
function buildMonthRowCondition(newSchedules: ScheduleInsertValues[]): SQL | undefined {
  const conditions: SQL[] = [];
  for (const row of newSchedules) {
    if (!row.eventStartDate) continue;
    if ((row.datePrecision ?? 'day') === 'month') {
      const end = row.eventEndDate ?? normalizeMonthSchedule(row.eventStartDate).endDate;
      conditions.push(sql`(${schedules.datePrecision} = 'day' AND ${schedules.eventStartDate} BETWEEN ${row.eventStartDate}::date AND ${end}::date)`);
    } else {
      conditions.push(
        sql`(${schedules.datePrecision} = 'month' AND ${schedules.eventStartDate} <= ${row.eventStartDate}::date AND ${schedules.eventEndDate} >= ${row.eventStartDate}::date)`
      );
    }
  }
  return conditions.length === 0 ? undefined : or(...conditions);
}

/**
 * The M1/M2 admission query, not yet run (a test reads its SQL with `.toSQL()`). Read-only. Candidates are active, not merged, outside the
 * new item's own post, found by the shared core-name leg (`buildCoreNameCondition`: bare indexed columns left of `%`; the similarity
 * filter may wrap the columns, the `%` may not), floor 0.3, grouped per event so the limit counts events, ordered by core similarity,
 * then oldest, then id. `null` when there is no name input or no row kind to look for.
 */
export function buildMonthAdmissionQuery(tx: DbExecutor, newEvent: EventInsertValues, newSchedules: ScheduleInsertValues[], postId: string) {
  const coreInput = selectRacePackNameInput(newEvent);
  const rowCondition = buildMonthRowCondition(newSchedules);
  if (coreInput.length === 0 || rowCondition === undefined) return null;
  const coreSimilarity = coreNameSimilarityExpression(coreInput);
  const rawSimilarity = sql`similarity(${events.eventName}, ${newEvent.eventName})`;
  return tx
    .select({ eventId: events.id, rawSim: sql<number>`max(${rawSimilarity})`, coreSim: sql<number>`max(${coreSimilarity})` })
    .from(events)
    .innerJoin(schedules, eq(schedules.eventId, events.id))
    .where(
      and(
        activeOnly(events),
        isNull(events.mergedIntoEventId),
        buildCoreNameCondition(coreInput),
        sql`${coreSimilarity} > ${NAME_SIMILARITY_FLOOR}`,
        rowCondition,
        buildSameSourcePostGuard(postId)
      )
    )
    .groupBy(events.id, events.createdAt)
    .orderBy(desc(sql`max(${coreSimilarity})`), asc(events.createdAt), asc(events.id))
    .limit(MONTH_ADMISSION_LIMIT);
}

/** Runs the admission query. Never call it outside a nested transaction on the ingestion path (a failure must not abort the ingestion). */
export async function selectMonthAdmissionRows(tx: DbExecutor, newEvent: EventInsertValues, newSchedules: ScheduleInsertValues[], postId: string): Promise<MonthAdmissionRow[]> {
  const query = buildMonthAdmissionQuery(tx, newEvent, newSchedules, postId);
  if (query === null) return [];
  const rows = await query;
  return rows.map((row) => ({ eventId: row.eventId, rawSim: Number(row.rawSim), coreSim: Number(row.coreSim) }));
}
