import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { events, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import type { EventInsertValues, ScheduleInsertValues } from '@festgrid/domain/events';
import { DATE_PRECISIONS } from '@festgrid/shared-types';
import {
  DATE_WINDOW_DAYS,
  SHARED_LINK_DATE_WINDOW_DAYS,
  RACE_PACK_DATE_WINDOW_DAYS,
  hasSharedEventLink,
  isRacePackEvent,
  isRacePackMainCandidate,
  minScheduleDayDifference,
  normalizeEventLinkUrl,
  selectRacePackNameInput,
  type CoreNameGate,
  type CoreNameMatchDecision,
  type CoreNameMatchInput,
  type MatchTier,
  type MonthPlaceholderDecision,
  type MonthRuleSchedule,
  type MonthRuleSide,
  type PromotionRule,
} from '@festgrid/domain/events';
import type { DbExecutor } from './set-event-primary-post.js';
import { buildEventAccountMatchCondition } from './event-account-match.js';
import { buildCoreNameCondition, coreNameSimilarityExpression } from './core-name-condition.js';
import { buildSameSourcePostGuard } from './same-source-post-guard.js';
import { neutralMonthRuleData, selectMonthAdmissionRows, type MonthRuleData, type MonthRuleSwitch } from './month-placeholder-admission.js';
import { getDedupMonthPlaceholderMode, isDedupCoreNameClueOn } from '../../env.js';
import { dedupPort } from '../ports/dedup.js';
import { portCallsAreBudgeted, RemotePortError } from '../ports/remote.js';

type EventRow = typeof events.$inferSelect;
type ScheduleRow = typeof schedules.$inferSelect;

// AC1 -- cap the candidate set so a busy trigram/date window never turns one ingestion job into
// an unbounded scan; ordered by name similarity descending (the SQL query's own ORDER BY) so a
// truncation drops only the weakest name matches.
/** The most candidates one search evaluates (also the limit the evaluation mode of Story 11.30 models per new event). */
export const CANDIDATE_LIMIT = 20;
// AC1 -- do not rely on the mutable `pg_trgm.similarity_threshold` GUC; filter explicitly.
const NAME_SIMILARITY_FLOOR = 0.3;
// AC1 / BUG-063 -- the date windows live in the domain (`DATE_WINDOW_DAYS`: candidates within +/-2 days
// of a new schedule; `SHARED_LINK_DATE_WINDOW_DAYS`: +/-90 days when a normalized link is shared) so the
// AI reviewer's floor reads the same numbers. Re-exported for the callers that import them from here.
export { DATE_WINDOW_DAYS };
const TIER_RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };

export interface MatchSourcePost {
  /** The new item's own `postId` -- excluded from candidates below (see Dev Note). */
  postId: string;
  /**
   * The posting account, used as organizer-match evidence. `undefined` when the caller has
   * discounted it (roundup- or curator-sourced new item): an aggregator's own account is not the
   * organizer of the events it lists (BUG-058), so it must not earn the organizer weight, just
   * like `organizerHandle`.
   */
  accountId: string | undefined;
  groupingReason: string | null;
  /**
   * Whether the new item is a stub (roundup- or curator-sourced, AD-30 Rule 10) -- the flag
   * `evaluateIngestionMatch` already computed. Feeds the stub-repeat rule; omitted means "not a
   * stub", which switches that rule off.
   */
  isStub?: boolean;
}

/** The inputs and outcome of one scored candidate, kept for the structured ingestion log. */
export interface MatchSignals {
  /** The tier the unchanged weights and thresholds gave, before the promotion rule and window cap. */
  scoredTier: MatchTier;
  /** True when `tier` is `high` only because a promotion rule lifted it. */
  promotedByRule: boolean;
  /** Which rule lifted it; `null` when the score alone decided. */
  promotionRule: PromotionRule;
  /** True when the pair is a stub repeat (even if the score alone reached `high`): the link is additive. */
  stubRepeat: boolean;
  nameSimilarity: number;
  /** `Infinity` when there is no usable date pair. */
  minDayDiff: number;
  organizerMatch: boolean;
  sharedLink: boolean;
  venueMatch: boolean;
  venueConflict: boolean;
  /**
   * Story 11.10: the new event is a race-pack pickup and the candidate is a main event (activity null or `NONE`), so a `high` link is the
   * additive, keep-primary write. Set on the race-pack search and on the ordinary fallback.
   */
  racePackLink: boolean;
  /** The date window the search admitted this pair with: `DATE_WINDOW_DAYS`, or `RACE_PACK_DATE_WINDOW_DAYS` for a race-pack search. */
  windowDays: number;
}

export interface MatchResult {
  candidate: EventRow;
  score: number;
  /** The tier ingestion acts on: after the promotion rule and the date-window cap. */
  tier: MatchTier;
  signals: MatchSignals;
}

/**
 * Story 11.30: what the core-name clue found, for the `event_dedup_decision` line. Numbers, ids and codes only (AD-60 Rule 5).
 * With the switch off the clue is the shadow decision (computed, logged, not used); with it on, it describes the decision used.
 */
export interface CoreNameClueData {
  coreNameClue: 'off' | 'on';
  /** The final tier of the with-clue decision; `none` when it found no candidate. */
  shadowTier: MatchTier | 'none';
  /** The with-clue candidate, only when it is not the candidate used; otherwise `null`. */
  shadowCandidateEventId: string | null;
  /** pg_trgm similarity of the core inputs of the with-clue candidate; `null` when none or not measured. */
  coreNameSimilarity: number | null;
  /** True when the with-clue candidate was admitted by the core leg alone (its raw similarity is not above the floor). */
  coreAdmitted: boolean;
  /** True when the with-clue decision is above today's: its tier is higher than the tier today's decision used, or today found no candidate and the with-clue tier is not `low`. */
  coreLift: boolean;
  /** The first failing gate of the pair that decided, `shadow-error` when the shadow failed, `null` otherwise. */
  coreGate: CoreNameGate | 'shadow-error' | null;
}

export interface MatchWithClue {
  match: MatchResult | null;
  clue: CoreNameClueData;
  /** Story 11.35: what rule M (the month-placeholder match) found, for the decision log. With the switch off `match` is today's whatever this says. */
  month: MonthRuleData;
}

/**
 * AC1's candidate query + scoring pass. Called by `processIngestionJob` (Task 4) between
 * `buildEventInsertValues()` and the insert, on a genuine idempotency-lookup miss. Returns the
 * single best-scoring candidate (by composite score, ties broken by the SQL query's own
 * name-similarity ordering), or `null` when no event passes the SQL pre-filter at all.
 *
 * `organizerHandle` and `sourcePost.accountId` must already be `undefined` when the Amendment's
 * discount applies (roundup- or curator-sourced new item) -- this function does not re-derive
 * that decision, it only reads whatever the caller passed (see this story's Dev Notes, BUG-058).
 */
export async function findMatchingEvent(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  sourcePost: MatchSourcePost,
  organizerHandle: string | undefined
): Promise<MatchResult | null> {
  return (await findMatchingEventWithClue(tx, newEvent, newSchedules, sourcePost, organizerHandle)).match;
}

/**
 * `findMatchingEvent` plus the core-name clue data for the decision log (Story 11.30). With the switch (`DEDUP_CORE_NAME_CLUE`) off
 * the match is today's, from today's unchanged candidate query, and the with-clue decision is computed beside it in a savepoint and
 * only logged. With it on, the candidate query has the raw leg and the core leg and the with-clue decision is the one used.
 * `options.coreNameClueOn` overrides the environment (tests, the evaluation mode).
 */
export async function findMatchingEventWithClue(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  sourcePost: MatchSourcePost,
  organizerHandle: string | undefined,
  options: { coreNameClueOn?: boolean; monthPlaceholderMode?: MonthRuleSwitch } = {}
): Promise<MatchWithClue> {
  const clueOn = options.coreNameClueOn ?? isDedupCoreNameClueOn();
  const monthMode = options.monthPlaceholderMode ?? getDedupMonthPlaceholderMode();
  const usableNewDates = newSchedules
    .map((s) => s.eventStartDate)
    .filter((d): d is string => Boolean(d));

  if (usableNewDates.length === 0) {
    // AC1's candidate query is schedule-date-driven; with no usable date on the new item there
    // is no date window to search within, so there can be no candidate (matches today's
    // behavior of always falling through to a plain insert when nothing anchors a comparison).
    return { match: null, clue: neutralClue(null, clueOn), month: neutralMonthRuleData(monthMode) };
  }

  const organizerHandleAccountId = await resolveOrganizerHandleAccountId(tx, organizerHandle);
  const racePackNew = isRacePackEvent(newEvent.activityType);
  const context: EvaluationContext = { tx, newEvent, newSchedules, sourcePost, organizerHandleAccountId };

  // Story 11.10 (AC 1, 6): a race-pack pickup is searched against main events first, with its own name input and window. Only a
  // usable (mid or high) result ends the search here; none, or only `low`, falls through to today's search unchanged.
  // The clue does not apply to this search (it already reads the core name): today's decision in both modes.
  // Story 11.35: the race-pack search returns before rule M runs (its month fields are neutral).
  if (racePackNew) {
    const racePackMatch = await findRacePackMatch(tx, newEvent, newSchedules, usableNewDates, sourcePost, organizerHandleAccountId);
    if (racePackMatch && racePackMatch.tier !== 'low') {
      return { match: racePackMatch, clue: neutralClue(racePackMatch, clueOn), month: neutralMonthRuleData(monthMode) };
    }
  }

  // A standard-path `high` against a main event of a pickup still takes the additive, keep-primary write (AC 7).
  const scoring = { windowDays: DATE_WINDOW_DAYS, markRacePackLink: racePackNew };

  let evaluated: EvaluatedCandidate[];
  let match: MatchResult | null;
  let clue: CoreNameClueData;
  if (clueOn) {
    const rows = await selectCoreNameRows(tx, newEvent, newSchedules, sourcePost, true);
    evaluated = await evaluateCandidates(context, rows);
    const used = pickBest(evaluated, 'withClue');
    // "Today's" candidate, read from the rows the raw leg admitted (an approximation: the log is diagnostic, the used decision is exact).
    const todayBest = pickBest(
      evaluated.filter((e) => e.rawSim > NAME_SIMILARITY_FLOOR),
      'today'
    );
    match = used ? toMatchResult(used, 'withClue', scoring) : null;
    clue = describeClue(evaluated, todayBest ? toMatchResult(todayBest, 'today', scoring) : null, 'on');
  } else {
    // Candidate SELECT: events joined to schedules, soft-delete/merge-excluded, within the date
    // window, and trigram-similar on event_name. One row per (event, matching schedule) pair --
    // deduplicated into per-event aggregates below.
    const candidateRows = await tx
      .select({
        eventId: events.id,
        nameSim: sql<number>`similarity(${events.eventName}, ${newEvent.eventName})`,
      })
      .from(events)
      .innerJoin(schedules, eq(schedules.eventId, events.id))
      .where(
        and(
          activeOnly(events),
          isNull(events.mergedIntoEventId),
          sql`${events.eventName} % ${newEvent.eventName}`,
          sql`similarity(${events.eventName}, ${newEvent.eventName}) > ${NAME_SIMILARITY_FLOOR}`,
          buildDateAndLinkAdmission(newEvent, newSchedules, DATE_WINDOW_DAYS),
          buildSameSourcePostGuard(sourcePost.postId)
        )
      )
      // Name similarity first (so the LIMIT drops only the weakest), then oldest first: with N
      // identical stubs the absorbing event is always the oldest, never an arbitrary one (AD-30
      // Rule 7, 2026-10-25).
      .orderBy(desc(sql`similarity(${events.eventName}, ${newEvent.eventName})`), asc(events.createdAt), asc(events.id))
      .limit(CANDIDATE_LIMIT);

    evaluated = await evaluateCandidates(
      context,
      candidateRows.map((row) => ({ eventId: row.eventId, rawSim: row.nameSim, coreSim: null }))
    );
    const todayBest = pickBest(evaluated, 'today');
    match = todayBest ? toMatchResult(todayBest, 'today', scoring) : null;
    // With the clue off the shadow only feeds the log: it must not spend a shared time budget for remote calls.
    clue = portCallsAreBudgeted() ? neutralClue(match, false) : await runCoreNameShadow(context, evaluated, match);
  }

  // Story 11.35: rule M runs after today's decision, in its own nested transaction; with the switch off `match` is returned as it is.
  // It then only feeds the log, so it is skipped where remote calls share a time budget.
  if (monthMode === 'off' && portCallsAreBudgeted()) return { match, clue, month: neutralMonthRuleData(monthMode) };
  const month = await runMonthRule(context, evaluated, match, { clueOn, monthMode, scoring });
  return { match: month.match, clue, month: month.data };
}

/** The rule-M facts of a stored or incoming schedule row (the helper reads plain data; no DB type). */
function toMonthRuleSchedule(row: ScheduleInsertValues | ScheduleRow): MonthRuleSchedule {
  return {
    eventStartDate: row.eventStartDate,
    eventEndDate: row.eventEndDate,
    datePrecision: row.datePrecision ?? 'day',
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    locationDetails: row.locationDetails,
    locationResolution: row.locationResolution,
  };
}

/** The pg_trgm core-name similarity of the new event and a stored one: the same expression `evaluateStoredPair` reads. */
async function measureCoreSimilarity(tx: DbExecutor, newEvent: EventInsertValues, candidate: EventRow): Promise<number> {
  const newInput = selectRacePackNameInput(newEvent);
  const candidateInput = selectRacePackNameInput(candidate);
  const [row] = (await tx.execute(sql`SELECT similarity(${newInput}, ${candidateInput}) AS core_similarity`)) as unknown as Array<{
    core_similarity: number | string;
  }>;
  return Number(row?.core_similarity ?? 0);
}

interface MonthRuleEntry {
  id: string;
  createdAt: Date;
  decision: MonthPlaceholderDecision;
  evaluated: EvaluatedCandidate;
  /** Found only by the M1/M2 admission query: used only when rule M lifted it, and at most as `mid`. */
  admissionOnly: boolean;
}

/** The entry rule M picks among these. The port is sent ids, dates and decisions only. */
async function pickMonthEntry(entries: MonthRuleEntry[]): Promise<MonthRuleEntry | null> {
  const id = await dedupPort.pickMonthCandidate(entries.map(({ id, createdAt, decision }) => ({ id, createdAt, decision })));
  return entries.find((entry) => entry.id === id) ?? null;
}

function dataOf(best: MonthRuleEntry | null, monthMode: MonthRuleSwitch): MonthRuleData {
  if (best === null || best.decision.case === null) return neutralMonthRuleData(monthMode);
  const { decision } = best;
  return {
    monthRule: decision.case,
    monthShadowTier: best.admissionOnly && decision.lift ? 'mid' : decision.final,
    monthCandidateEventId: best.id,
    monthGate: decision.gate,
    monthNameOnly: decision.nameOnly,
    monthPlaceAnchor: decision.placeAnchor,
    monthRuleSwitch: monthMode,
  };
}

/**
 * Story 11.35 (AD-30 Rule 7 rule M): after today's decision, evaluate the month-placeholder rule for today's evaluated candidates (M3,
 * and any pair a shared link admitted) and for the candidates only the M1/M2 admission query finds. Everything runs in a nested
 * transaction (a savepoint under postgres.js, as the core-name shadow does) and a failure is caught, logged as `monthGate: 'shadow-error'`
 * and never changes or aborts the ingestion
 * (except a `RemotePortError` with the rule acting, which is thrown on). With the switch off the returned match is `usedMatch` untouched. With it acting
 * (`place`: only pairs with a place anchor; `all`: the name-only branch too) a lifted candidate replaces the used match only when the
 * used tier is `low` or there is none, and then it is used at `mid` with today's score: rule M never makes a `high`.
 */
async function runMonthRule(
  context: EvaluationContext,
  evaluated: EvaluatedCandidate[],
  usedMatch: MatchResult | null,
  options: { clueOn: boolean; monthMode: MonthRuleSwitch; scoring: { windowDays: number; markRacePackLink: boolean } }
): Promise<{ match: MatchResult | null; data: MonthRuleData }> {
  const { newEvent, newSchedules, sourcePost } = context;
  const { clueOn, monthMode, scoring } = options;
  try {
    return await (context.tx as unknown as { transaction: <T>(fn: (inner: DbExecutor) => Promise<T>) => Promise<T> }).transaction(async (inner) => {
      const admissionRows = await selectMonthAdmissionRows(inner, newEvent, newSchedules, sourcePost.postId);
      const known = new Set(evaluated.map((candidate) => candidate.event.id));
      const added = await evaluateCandidates(
        { ...context, tx: inner },
        admissionRows.filter((row) => !known.has(row.eventId))
      );
      const newSide: MonthRuleSide = {
        id: 'new',
        eventName: newEvent.eventName,
        coreEventName: newEvent.coreEventName,
        activityType: newEvent.activityType,
        schedules: newSchedules.map(toMonthRuleSchedule),
        createdAt: new Date(),
      };
      const pairs = [
        ...evaluated.map((candidate) => ({ candidate, admissionOnly: false })),
        ...added.map((candidate) => ({ candidate, admissionOnly: true })),
      ].map(({ candidate, admissionOnly }) => {
        const kind: DecisionKind = clueOn && !admissionOnly ? 'withClue' : 'today';
        const input = {
          today: { tier: tierOf(candidate, kind), score: scoreOf(candidate, kind) },
          newSide,
          candidate: {
            id: candidate.event.id,
            eventName: candidate.event.eventName,
            coreEventName: candidate.event.coreEventName,
            activityType: candidate.event.activityType,
            schedules: candidate.candidateSchedules.map(toMonthRuleSchedule),
            createdAt: candidate.event.createdAt,
          },
          coreNameSimilarity: candidate.coreSim,
        };
        return { candidate, admissionOnly, input };
      });
      const decisions = pairs.length > 0 ? await dedupPort.decideMonthPlaceholders(pairs.map((pair) => pair.input)) : [];
      // "Similar name with a place anchor" (M3) needs a measured core similarity. The clue-off candidate query and the admission query
      // measure none, so when every gate held and only the name was short ('name-weak') it is measured here, the way `evaluateStoredPair`
      // does, and the helper decides again: the same pair then lifts at ingestion, in the backlog and in the export.
      const weak = pairs.map((pair, index) => ({ ...pair, index })).filter((pair) => decisions[pair.index].gate === 'name-weak' && pair.candidate.coreSim === null);
      if (weak.length > 0) {
        const measured: (typeof pairs)[number]['input'][] = [];
        for (const pair of weak) {
          const coreNameSimilarity = await measureCoreSimilarity(inner, newEvent, pair.candidate.event);
          measured.push({ ...pair.input, coreNameSimilarity });
        }
        const again = await dedupPort.decideMonthPlaceholders(measured);
        weak.forEach((pair, at) => {
          decisions[pair.index] = again[at];
        });
      }
      const entries: MonthRuleEntry[] = pairs.map(({ candidate, admissionOnly }, index) => ({
        id: candidate.event.id,
        createdAt: candidate.event.createdAt,
        decision: decisions[index],
        evaluated: candidate,
        admissionOnly,
      }));
      const withCase = entries.filter((entry) => entry.decision.case !== null);
      const data = dataOf(await pickMonthEntry(withCase), monthMode);
      if (monthMode === 'off') return { match: usedMatch, data };

      const acting = withCase.filter((entry) => entry.decision.lift && (monthMode === 'all' || entry.decision.placeAnchor));
      const chosen = await pickMonthEntry(acting);
      if (chosen === null || (usedMatch !== null && usedMatch.tier !== 'low')) return { match: usedMatch, data };
      const base = toMatchResult(chosen.evaluated, clueOn && !chosen.admissionOnly ? 'withClue' : 'today', scoring);
      // The suggestion keeps today's score of the pair (rule M is a tier rule); the tier is `mid` and never above.
      return { match: { ...base, tier: 'mid' as MatchTier, score: chosen.decision.today.score }, data };
    });
  } catch (error) {
    // With the rule acting, a remote answer that never came must fail the job: going on as "no match" would duplicate the event.
    if (error instanceof RemotePortError && monthMode !== 'off') throw error;
    // The error class name only: a message can carry text (AD-60 Rule 5).
    console.error('month_rule_shadow_error', error instanceof Error ? error.name : 'unknown');
    return { match: usedMatch, data: { ...neutralMonthRuleData(monthMode), monthGate: 'shadow-error' } };
  }
}

/**
 * Story 11.10 (AC 1 to 4): the race-pack candidate search. Main events only (`isRacePackMainCandidate`), the name input is the
 * new event's core name, a candidate's name is its core name or, when that is null, its raw name, and the date window is
 * `RACE_PACK_DATE_WINDOW_DAYS` (the shared `DATE_WINDOW_DAYS` is untouched). Scored by the same `decideMatchTier`, with the race
 * window passed as its `windowDays`. Exported for Stories 11.11 and 11.15's race-pack step.
 */
export async function findRacePackMatch(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  usableNewDates: string[],
  sourcePost: MatchSourcePost,
  organizerHandleAccountId: string | null
): Promise<MatchResult | null> {
  const nameInput = selectRacePackNameInput(newEvent);
  if (nameInput.length === 0 || usableNewDates.length === 0) return null;

  const candidateName = sql`COALESCE(NULLIF(${events.coreEventName}, ''), ${events.eventName})`;
  const candidateRows = await tx
    .select({ eventId: events.id, nameSim: sql<number>`similarity(${candidateName}, ${nameInput})` })
    .from(events)
    .innerJoin(schedules, eq(schedules.eventId, events.id))
    .where(
      and(
        activeOnly(events),
        isNull(events.mergedIntoEventId),
        sql`(${events.activityType} IS NULL OR ${events.activityType} = 'NONE')`,
        buildCoreNameCondition(nameInput),
        // The similarity filter may wrap the columns (it is not the index leg); the `%` leg above may not.
        sql`similarity(${candidateName}, ${nameInput}) > ${NAME_SIMILARITY_FLOOR}`,
        buildDateAndLinkAdmission(newEvent, newSchedules, RACE_PACK_DATE_WINDOW_DAYS),
        buildSameSourcePostGuard(sourcePost.postId)
      )
    )
    .orderBy(desc(sql`similarity(${candidateName}, ${nameInput})`), asc(events.createdAt), asc(events.id))
    .limit(CANDIDATE_LIMIT);

  const evaluated = await evaluateCandidates(
    { tx, newEvent, newSchedules, sourcePost, organizerHandleAccountId },
    candidateRows.map((row) => ({ eventId: row.eventId, rawSim: row.nameSim, coreSim: null })),
    RACE_PACK_DATE_WINDOW_DAYS
  );
  const best = pickBest(evaluated, 'today');
  return best ? toMatchResult(best, 'today', { windowDays: RACE_PACK_DATE_WINDOW_DAYS, markRacePackLink: true }) : null;
}

/** The organizer-handle leg (AC1, Design Decision 4): `(platform, username)` against `social_media_account_profiles`, case-insensitive, `@` stripped. */
async function resolveOrganizerHandleAccountId(tx: DbExecutor, organizerHandle: string | undefined): Promise<string | null> {
  if (!organizerHandle) return null;
  const normalizedHandle = organizerHandle.trim().replace(/^@/, '').toLowerCase();
  if (normalizedHandle.length === 0) return null;
  const [handleAccount] = await tx
    .select({ id: socialMediaAccountProfiles.id })
    .from(socialMediaAccountProfiles)
    .where(sql`lower(${socialMediaAccountProfiles.username}) = ${normalizedHandle}`)
    .limit(1);
  return handleAccount?.id ?? null;
}

/**
 * Date admission: a schedule within +/-`windowDays` of one of the new item's dates, OR (BUG-063) a stored link equal (after the same
 * normalization `hasSharedEventLink` applies) to one of the new item's links with a schedule within +/-SHARED_LINK_DATE_WINDOW_DAYS.
 * `events.links` is read raw here, and the column is written JSON-stringified through drizzle/postgres.js, so it is usually a jsonb
 * *string* holding the array -- unwrap it with `#>> '{}'` before `jsonb_path_query` (lax mode: tolerates a non-array).
 */
/** Exported for its own SQL test (Story 11.33 review): the precision leg is otherwise hidden behind the domain scorer, which also rejects a mixed pair. */
export function buildDateAndLinkAdmission(newEvent: EventInsertValues, newSchedules: ScheduleInsertValues[], windowDays: number): SQL | undefined {
  const usableNewDates = newSchedules.map((s) => s.eventStartDate).filter((d): d is string => Boolean(d));
  // Story 11.33 (dedup safety rule): the +/-window legs pair a new row only with candidate rows of the same precision (absent means `day`),
  // so a month placeholder is never admitted by, nor admits, a day row on the 1st. The shared-link leg below is unchanged.
  const datedNewSchedules = newSchedules.filter((s) => Boolean(s.eventStartDate));
  const dateConditions = datedNewSchedules.map(
    (s) =>
      sql`(${schedules.eventStartDate} BETWEEN (${s.eventStartDate}::date - INTERVAL '${sql.raw(String(windowDays))} days') AND (${s.eventStartDate}::date + INTERVAL '${sql.raw(String(windowDays))} days') AND ${schedules.datePrecision} = ${s.datePrecision ?? DATE_PRECISIONS[0]})`
  );

  const newLinkUrls = Array.from(
    new Set((newEvent.links ?? []).map((link) => link.url).filter((url): url is string => Boolean(url)).map(normalizeEventLinkUrl))
  );
  const sharedLinkWindowDays = sql.raw(String(SHARED_LINK_DATE_WINDOW_DAYS));
  const sharedLinkCandidate =
    newLinkUrls.length === 0
      ? undefined
      : and(
          or(
            ...usableNewDates.map(
              (d) =>
                sql`${schedules.eventStartDate} BETWEEN (${d}::date - INTERVAL '${sharedLinkWindowDays} days') AND (${d}::date + INTERVAL '${sharedLinkWindowDays} days')`
            )
          ),
          sql`EXISTS (
            SELECT 1
            FROM jsonb_path_query(
              CASE
                WHEN jsonb_typeof(${events.links}) = 'array' THEN ${events.links}
                WHEN jsonb_typeof(${events.links}) = 'string' AND (${events.links} #>> '{}') LIKE '[%' THEN (${events.links} #>> '{}')::jsonb
                ELSE '[]'::jsonb
              END,
              '$[*].url'
            ) AS link_url(value)
            WHERE regexp_replace(split_part(lower(btrim(link_url.value #>> '{}', E' 	
')), '?', 1), '/$', '') IN (${sql.join(
              newLinkUrls.map((url) => sql`${url}`),
              sql`, `
            )})
          )`
        );

  return or(...dateConditions, sharedLinkCandidate);
}

interface EvaluationContext {
  tx: DbExecutor;
  newEvent: EventInsertValues;
  newSchedules: ScheduleInsertValues[];
  sourcePost: MatchSourcePost;
  organizerHandleAccountId: string | null;
}

/** One candidate event as the searches see it: the similarity of its raw name and, when measured, of its core input. */
interface CandidateRow {
  eventId: string;
  rawSim: number;
  coreSim: number | null;
}

/** One candidate with both decisions the helper returns; the caller picks which one it acts on. */
interface EvaluatedCandidate {
  event: EventRow;
  rawSim: number;
  coreSim: number | null;
  input: CoreNameMatchInput;
  decision: CoreNameMatchDecision;
  /** The candidate's stored schedule rows (rule M reads their precision, venue and country). */
  candidateSchedules: ScheduleRow[];
}

type DecisionKind = 'today' | 'withClue';

/**
 * A candidate the raw name leg did not admit (its raw similarity is not above the floor) exists only because of the core leg. Today's
 * decision never saw it, so the clue may only make it a `mid` suggestion (D1: never `high`), and only when every gate holds.
 */
function admittedByCoreLegOnly(candidate: EvaluatedCandidate): boolean {
  return candidate.coreSim !== null && candidate.rawSim <= NAME_SIMILARITY_FLOOR;
}

/** A with-clue candidate may be used unless it is a core-leg-only admission that failed a gate (nothing lifts it into the list). */
function usableWithClue(candidate: EvaluatedCandidate): boolean {
  if (!admittedByCoreLegOnly(candidate)) return true;
  return candidate.decision.coreGate === null && candidate.decision.withClue.tier !== 'low';
}

function tierOf(candidate: EvaluatedCandidate, kind: DecisionKind): MatchTier {
  if (kind === 'today') return candidate.decision.today.tier;
  const tier = candidate.decision.withClue.tier;
  return admittedByCoreLegOnly(candidate) && TIER_RANK[tier] > TIER_RANK.mid ? 'mid' : tier;
}

function scoreOf(candidate: EvaluatedCandidate, kind: DecisionKind): number {
  return kind === 'today' ? candidate.decision.today.score : candidate.decision.withClue.score;
}

/** The same decision with another core similarity (the helper is pure; the signals stay). */
async function redecide(changes: ReadonlyArray<{ candidate: EvaluatedCandidate; coreSim: number }>): Promise<EvaluatedCandidate[]> {
  if (changes.length === 0) return [];
  const redone = changes.map(({ candidate, coreSim }) => ({ ...candidate, coreSim, input: { ...candidate.input, coreNameSimilarity: coreSim } }));
  const decisions = await dedupPort.decidePairs(redone.map((candidate) => candidate.input));
  return redone.map((candidate, index) => ({ ...candidate, decision: decisions[index] }));
}

/**
 * Best candidate by tier rank, then score; the first in the query's order wins a tie. Rank by the final tier first, so a
 * date-distant shared-link candidate whose raw score is higher can never displace an in-window `high` candidate.
 */
function pickBest(candidates: EvaluatedCandidate[], kind: DecisionKind): EvaluatedCandidate | null {
  let best: EvaluatedCandidate | null = null;
  for (const candidate of candidates) {
    if (kind === 'withClue' && !usableWithClue(candidate)) continue;
    if (!best || TIER_RANK[tierOf(candidate, kind)] > TIER_RANK[tierOf(best, kind)] || (tierOf(candidate, kind) === tierOf(best, kind) && scoreOf(candidate, kind) > scoreOf(best, kind))) {
      best = candidate;
    }
  }
  return best;
}

/** A core-only candidate whose with-clue tier was `high` and is reported as `mid` (D1): today's promotion and stub signals do not describe it. */
function cappedByCoreLimit(candidate: EvaluatedCandidate, kind: DecisionKind): boolean {
  return kind === 'withClue' && admittedByCoreLegOnly(candidate) && TIER_RANK[candidate.decision.withClue.tier] > TIER_RANK.mid;
}

function toMatchResult(candidate: EvaluatedCandidate, kind: DecisionKind, options: { windowDays: number; markRacePackLink: boolean }): MatchResult {
  const today = candidate.decision.today;
  const capped = cappedByCoreLimit(candidate, kind);
  const tier = tierOf(candidate, kind);
  return {
    candidate: candidate.event,
    score: scoreOf(candidate, kind),
    tier,
    signals: {
      // A capped core-only candidate reports the tier it was capped to and no promotion or stub repeat (the line must not show `tier: mid` with `promotionRule: stub-repeat`).
      scoredTier: capped ? tier : today.scoredTier,
      promotedByRule: capped ? false : today.promotedByRule,
      promotionRule: capped ? null : today.promotionRule,
      stubRepeat: capped ? false : today.stubRepeat,
      nameSimilarity: candidate.rawSim,
      minDayDiff: candidate.input.minDayDiff,
      organizerMatch: candidate.input.organizerMatch,
      sharedLink: candidate.input.sharedLink,
      venueMatch: today.venueMatch,
      venueConflict: today.venueConflict,
      racePackLink: options.markRacePackLink && isRacePackMainCandidate(candidate.event.activityType),
      windowDays: options.windowDays,
    },
  };
}

/**
 * The scoring loop every search shares: loads each candidate, resolves the signals and asks the one helper
 * (the dedup port's `decidePairs`: `decideMatchTierWithCoreName`, which calls `decideMatchTier`; never a second tier derivation). A row without a core similarity
 * is not evaluated for the clue, so its `withClue` equals `today`. Rows are deduplicated by event id (a candidate may have matched
 * on several schedules), keeping the highest similarities and the query's order.
 */
async function evaluateCandidates(
  context: EvaluationContext,
  candidateRows: CandidateRow[],
  windowDays: number = DATE_WINDOW_DAYS
): Promise<EvaluatedCandidate[]> {
  const { tx, newEvent, newSchedules, sourcePost, organizerHandleAccountId } = context;
  const merged = new Map<string, CandidateRow>();
  for (const row of candidateRows) {
    const existing = merged.get(row.eventId);
    if (!existing) {
      merged.set(row.eventId, { ...row });
      continue;
    }
    if (row.rawSim > existing.rawSim) existing.rawSim = row.rawSim;
    if (row.coreSim !== null && (existing.coreSim === null || row.coreSim > existing.coreSim)) existing.coreSim = row.coreSim;
  }

  const loaded: Omit<EvaluatedCandidate, 'decision'>[] = [];
  for (const row of merged.values()) {
    const [candidateEvent] = await tx.select().from(events).where(eq(events.id, row.eventId)).limit(1);
    if (!candidateEvent) continue; // defensive -- deleted between the two queries

    const candidateSchedules: ScheduleRow[] = await tx
      .select()
      .from(schedules)
      .where(eq(schedules.eventId, row.eventId))
      .orderBy(asc(schedules.eventStartDate));

    const organizerMatch = await resolveOrganizerMatch(tx, row.eventId, sourcePost.accountId, organizerHandleAccountId);
    const input: CoreNameMatchInput = {
      organizerMatch,
      sharedLink: hasSharedEventLink(newEvent.links, candidateEvent.links),
      nameSimilarity: row.rawSim,
      minDayDiff: minScheduleDayDifference(newSchedules, candidateSchedules),
      newEventName: newEvent.eventName,
      candidateEventName: candidateEvent.eventName,
      newVenues: newSchedules,
      candidateVenues: candidateSchedules,
      windowDays,
      newIsStub: sourcePost.isStub ?? false,
      candidateIsStub: candidateEvent.detailLevel === 'stub',
      newCoreName: newEvent.coreEventName,
      candidateCoreName: candidateEvent.coreEventName,
      newActivityType: newEvent.activityType,
      candidateActivityType: candidateEvent.activityType,
      coreNameSimilarity: row.coreSim,
    };
    loaded.push({ event: candidateEvent, rawSim: row.rawSim, coreSim: row.coreSim, input, candidateSchedules });
  }
  if (loaded.length === 0) return [];
  const decisions = await dedupPort.decidePairs(loaded.map((candidate) => candidate.input));
  return loaded.map((candidate, index) => ({ ...candidate, decision: decisions[index] }));
}

/**
 * Story 11.30 (AC 4): the candidate query with the core leg. Raw leg and core leg are both `%` on bare indexed columns (the
 * similarity filter may wrap them, the `%` may not); date and link admission, exclusions and the same-source-post guard as today's;
 * grouped per event so the limit counts events, not event-by-schedule rows. The raw-leg admissions come first in today's order, so the limit never displaces one of today's candidates. `includeRawLeg` false is the core leg only.
 */
export async function selectCoreNameRows(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  sourcePost: MatchSourcePost,
  includeRawLeg: boolean
): Promise<CandidateRow[]> {
  const query = buildCoreNameRowsQuery(tx, newEvent, newSchedules, sourcePost, includeRawLeg);
  if (query === null) return [];
  const rows = await query;
  return rows.map((row) => ({ eventId: row.eventId, rawSim: Number(row.rawSim), coreSim: Number(row.coreSim) }));
}

/** The query of `selectCoreNameRows`, not yet run, so a test can read the SQL (`.toSQL()`). `null` when the new event has no name input. */
export function buildCoreNameRowsQuery(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  sourcePost: MatchSourcePost,
  includeRawLeg: boolean
) {
  const coreInput = selectRacePackNameInput(newEvent);
  if (coreInput.length === 0) return null;
  const rawSimilarity = sql`similarity(${events.eventName}, ${newEvent.eventName})`;
  const coreSimilarity = coreNameSimilarityExpression(coreInput);
  const coreLeg = and(buildCoreNameCondition(coreInput), sql`${coreSimilarity} > ${NAME_SIMILARITY_FLOOR}`);
  const rawLeg = and(sql`${events.eventName} % ${newEvent.eventName}`, sql`${rawSimilarity} > ${NAME_SIMILARITY_FLOOR}`);

  return tx
    .select({
      eventId: events.id,
      rawSim: sql<number>`max(${rawSimilarity})`,
      coreSim: sql<number>`max(${coreSimilarity})`,
    })
    .from(events)
    .innerJoin(schedules, eq(schedules.eventId, events.id))
    .where(
      and(
        activeOnly(events),
        isNull(events.mergedIntoEventId),
        includeRawLeg ? or(rawLeg, coreLeg) : coreLeg,
        buildDateAndLinkAdmission(newEvent, newSchedules, DATE_WINDOW_DAYS),
        buildSameSourcePostGuard(sourcePost.postId)
      )
    )
    .groupBy(events.id, events.createdAt)
    // Today's candidates first, in today's order (raw similarity, oldest, id), then the core-only admissions: the 20 slots can never
    // push out a candidate today's query would have kept, so the used decision stays `max(today, clue)` (AC 1, 4).
    .orderBy(
      desc(sql`(max(${rawSimilarity}) > ${NAME_SIMILARITY_FLOOR})`),
      desc(sql`CASE WHEN max(${rawSimilarity}) > ${NAME_SIMILARITY_FLOOR} THEN max(${rawSimilarity}) ELSE max(${coreSimilarity}) END`),
      asc(events.createdAt),
      asc(events.id)
    )
    .limit(CANDIDATE_LIMIT);
}

function neutralClue(match: MatchResult | null, clueOn: boolean): CoreNameClueData {
  return {
    coreNameClue: clueOn ? 'on' : 'off',
    shadowTier: match?.tier ?? 'none',
    shadowCandidateEventId: null,
    coreNameSimilarity: null,
    coreAdmitted: false,
    coreLift: false,
    coreGate: null,
  };
}

/** `none` ranks below `low`: a candidate where there was none counts as a lift only when it is not `low`. */
function describeClue(evaluated: EvaluatedCandidate[], todayMatch: MatchResult | null, mode: 'on' | 'off'): CoreNameClueData {
  const withClue = pickBest(evaluated, 'withClue');
  if (!withClue) {
    // No usable candidate: report the gate that refused the closest core-leg-only candidate, so the gate counts stay readable.
    const refused = evaluated
      .filter((candidate) => !usableWithClue(candidate))
      .sort((a, b) => (b.coreSim ?? 0) - (a.coreSim ?? 0))[0];
    return {
      ...neutralClue(null, mode === 'on'),
      coreNameClue: mode,
      coreNameSimilarity: refused?.coreSim ?? null,
      coreAdmitted: refused !== undefined,
      coreGate: refused?.decision.coreGate ?? null,
    };
  }
  const tier = tierOf(withClue, 'withClue');
  const differs = todayMatch === null || todayMatch.candidate.id !== withClue.event.id;
  // The same meaning as the helper's `coreLift`: the with-clue tier is above the tier today's decision used (`none` ranks below `low`).
  const higher = todayMatch === null ? tier !== 'low' : TIER_RANK[tier] > TIER_RANK[todayMatch.tier];
  return {
    coreNameClue: mode,
    shadowTier: tier,
    shadowCandidateEventId: mode === 'off' && differs ? withClue.event.id : null,
    coreNameSimilarity: withClue.coreSim,
    coreAdmitted: withClue.coreSim !== null && withClue.rawSim <= NAME_SIMILARITY_FLOOR && withClue.coreSim > NAME_SIMILARITY_FLOOR,
    coreLift: higher,
    coreGate: withClue.decision.coreGate,
  };
}

/**
 * Story 11.30 (AC 3): with the switch off, the with-clue decision is computed beside today's and only logged. The core-leg query and
 * the evaluation run in a nested transaction, which the driver (postgres.js) makes a savepoint: a failed statement rolls back to it and
 * the error reaches this function alone. (A bare `SAVEPOINT` statement is NOT enough with this driver: it remembers any failed query of
 * a transaction and rethrows it when the outer scope ends, which would abort the whole ingestion.) Any failure is caught and logged as
 * `coreGate: 'shadow-error'` and never changes the ingestion. A candidate that today's query found and the core leg did not has a core
 * similarity at or below the floor, cannot gain from the clue, and keeps its `today` decision.
 */
async function runCoreNameShadow(
  context: EvaluationContext,
  todayEvaluated: EvaluatedCandidate[],
  usedMatch: MatchResult | null
): Promise<CoreNameClueData> {
  const { newEvent, newSchedules, sourcePost } = context;
  try {
    return await (context.tx as unknown as { transaction: <T>(fn: (inner: DbExecutor) => Promise<T>) => Promise<T> }).transaction(async (inner) => {
      // The same query the switch-on path runs (both legs, the same limit), so the shadow sees the candidates the used decision would.
      const coreRows = await selectCoreNameRows(inner, newEvent, newSchedules, sourcePost, true);
      const coreById = new Map(coreRows.map((row) => [row.eventId, row]));
      const changes = todayEvaluated.flatMap((candidate) => {
        const coreSim = coreById.get(candidate.event.id)?.coreSim ?? null;
        return coreSim === null ? [] : [{ candidate, coreSim }];
      });
      const redecided = new Map((await redecide(changes)).map((candidate) => [candidate.event.id, candidate]));
      const union: EvaluatedCandidate[] = todayEvaluated.map((candidate) => redecided.get(candidate.event.id) ?? candidate);
      const known = new Set(todayEvaluated.map((candidate) => candidate.event.id));
      const added = coreRows.filter((row) => !known.has(row.eventId));
      union.push(...(await evaluateCandidates({ ...context, tx: inner }, added)));
      return describeClue(union, usedMatch, 'off');
    });
  } catch (error) {
    // The error class name only: a message can carry text (AD-60 Rule 5), the name tells a systematic failure from a one-off.
    console.error('core_name_shadow_error', error instanceof Error ? error.name : 'unknown');
    // The match used is today's, so the line keeps its tier and says only that the shadow failed.
    return { ...neutralClue(usedMatch, false), coreGate: 'shadow-error' };
  }
}

/**
 * AC1's organizer-match signal: true when the new item's source account matches the candidate
 * event via `buildEventAccountMatchCondition` (same account linked to the candidate via any of
 * its posts), OR the resolved `organizerHandle` account matches the same way. Either leg alone
 * is sufficient -- this mirrors the pure scorer's single `organizerMatch: boolean` input, with
 * the "discount" decision (passing `organizerHandleAccountId: null`) already made by the caller.
 */
export async function resolveOrganizerMatch(
  tx: DbExecutor,
  candidateEventId: string,
  sourceAccountId: string | undefined,
  organizerHandleAccountId: string | null
): Promise<boolean> {
  const idsToCheck = Array.from(
    new Set([...(sourceAccountId ? [sourceAccountId] : []), ...(organizerHandleAccountId ? [organizerHandleAccountId] : [])])
  );
  if (idsToCheck.length === 0) return false;

  const [row] = await tx
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.id, candidateEventId),
        or(...idsToCheck.map((id) => buildEventAccountMatchCondition(id)))
      )
    )
    .limit(1);

  return Boolean(row);
}

