import { DATE_WINDOW_DAYS, RACE_PACK_DATE_WINDOW_DAYS } from '@festgrid/domain/events';
import type { CoreNameClueData, MatchResult } from '../events/match-event-to-existing.js';
import { neutralMonthRuleData, type MonthRuleData } from '../events/month-placeholder-admission.js';

/** The `event` value that marks a dedup decision line; the CloudWatch Logs Insights queries in
 * `docs/infrastructure/7-event-dedup.md` filter on it. */
export const DEDUP_DECISION_LOG_EVENT = 'event_dedup_decision';

export type DedupDecisionOutcome = 'linked' | 'queued' | 'new';

export interface DedupDecisionLog {
  event: typeof DEDUP_DECISION_LOG_EVENT;
  /** What ingestion did: `linked` (high, enriched the candidate), `queued` (mid, own event plus a
   * moderator suggestion), `new` (low, or no candidate: a plain new event). */
  outcome: DedupDecisionOutcome;
  /** The tier ingestion acted on; `none` when no candidate passed the SQL pre-filter. */
  tier: 'high' | 'mid' | 'low' | 'none';
  /** The tier the unchanged weights and thresholds gave, before the promotion rule. */
  scoredTier: 'high' | 'mid' | 'low' | 'none';
  score: number | null;
  /** True when `tier` is `high` only because a promotion rule lifted it (either rule). */
  promotedByRule: boolean;
  /** Which rule: `mid-to-high` (score-based) or `stub-repeat` (name + start date + venue between
   * two stubs); `null` when the score alone decided. */
  promotionRule: 'mid-to-high' | 'stub-repeat' | null;
  nameSimilarity: number | null;
  /** `null` when there is no usable date pair. */
  minDayDiff: number | null;
  organizerMatch: boolean | null;
  sharedLink: boolean | null;
  venueMatch: boolean | null;
  venueConflict: boolean | null;
  candidateEventId: string | null;
  /** The event row ingestion inserted; `null` for `linked` (no new row). */
  newEventId: string | null;
  postId: string;
  /** Story 11.10: the new event is a race-pack pickup (activity type only, no name). */
  racePack: boolean;
  /** Story 11.10 (review): the write was the additive keep-primary race-pack link (a `high` against a main event); false for any other decision. */
  racePackLink: boolean;
  /** Story 11.10: the date window the decision used: `DATE_WINDOW_DAYS` (2) for an ordinary event, the race window for a pickup's search. */
  windowDays: number;
  /** Story 11.30 (AD-30 Rule 7, planned rule B): `on` when `DEDUP_CORE_NAME_CLUE` makes the with-clue decision the used one, `off` when it is shadow only. */
  coreNameClue: 'off' | 'on';
  /** The final tier of the with-clue decision (`none` when it found no candidate). With the switch on it equals `tier`. */
  shadowTier: 'high' | 'mid' | 'low' | 'none';
  /** The with-clue candidate when it is not the candidate used; otherwise `null`. */
  shadowCandidateEventId: string | null;
  /** pg_trgm similarity of the core inputs of the with-clue candidate; `null` when none or not measured. */
  coreNameSimilarity: number | null;
  /** The with-clue candidate was admitted by the core leg alone. */
  coreAdmitted: boolean;
  /** The with-clue tier is above the tier today's decision used (or today found no candidate and the with-clue tier is not `low`). */
  coreLift: boolean;
  /** The first failing gate (`short-core`, `contradiction`, `activity-mismatch`, `no-anchor`, `outside-window`), `shadow-error`, or `null`. */
  coreGate: CoreNameClueData['coreGate'];
  /** Story 11.35 (AD-30 Rule 7, planned rule M): the case of the best rule-M candidate (`m1`, `m2`, `m3`), `null` when none was evaluated. */
  monthRule: MonthRuleData['monthRule'];
  /** The final tier of that candidate after the cap (`none` when none). With the switch off it is shadow only. */
  monthShadowTier: MonthRuleData['monthShadowTier'];
  monthCandidateEventId: MonthRuleData['monthCandidateEventId'];
  /** The first failing gate, `name-weak`, `shadow-error`, or `null` when rule M lifted the pair. */
  monthGate: MonthRuleData['monthGate'];
  /** Lifted by a strong name alone (no place anchor). */
  monthNameOnly: boolean;
  monthPlaceAnchor: boolean;
  /** The switch `DEDUP_MONTH_PLACEHOLDER`: `off`, `place` or `all`. */
  monthRuleSwitch: MonthRuleData['monthRuleSwitch'];
}

/**
 * One structured line per ingestion match decision, so the auto-linked vs moderator-queued share
 * can be read from CloudWatch (the high path writes nothing else). Ids and numbers only: no event
 * name, caption, handle or account id.
 */
export function buildDedupDecisionLog(
  match: MatchResult | null,
  newEventId: string | null,
  postId: string,
  racePack = false,
  clue?: CoreNameClueData,
  month?: MonthRuleData
): DedupDecisionLog {
  // Numbers, ids and codes only: the clue carries no name (AD-60 Rule 5). Absent means "not evaluated" (a path with no clue data).
  const clueFields = {
    coreNameClue: clue?.coreNameClue ?? 'off',
    shadowTier: clue?.shadowTier ?? match?.tier ?? 'none',
    shadowCandidateEventId: clue?.shadowCandidateEventId ?? null,
    coreNameSimilarity: clue?.coreNameSimilarity ?? null,
    coreAdmitted: clue?.coreAdmitted ?? false,
    coreLift: clue?.coreLift ?? false,
    coreGate: clue?.coreGate ?? null,
  } satisfies Pick<DedupDecisionLog, 'coreNameClue' | 'shadowTier' | 'shadowCandidateEventId' | 'coreNameSimilarity' | 'coreAdmitted' | 'coreLift' | 'coreGate'>;
  // Story 11.35: codes, ids and numbers only. Absent means "not evaluated" (a path with no rule-M data): the neutral line with the switch off.
  const monthFields: MonthRuleData = month ?? neutralMonthRuleData('off');
  if (!match) {
    return {
      event: DEDUP_DECISION_LOG_EVENT,
      outcome: 'new',
      tier: 'none',
      scoredTier: 'none',
      score: null,
      promotedByRule: false,
      promotionRule: null,
      nameSimilarity: null,
      minDayDiff: null,
      organizerMatch: null,
      sharedLink: null,
      venueMatch: null,
      venueConflict: null,
      candidateEventId: null,
      newEventId,
      postId,
      racePack,
      racePackLink: false,
      windowDays: racePack ? RACE_PACK_DATE_WINDOW_DAYS : DATE_WINDOW_DAYS,
      ...clueFields,
      ...monthFields,
    };
  }

  const { tier, score, signals, candidate } = match;
  return {
    event: DEDUP_DECISION_LOG_EVENT,
    outcome: tier === 'high' ? 'linked' : tier === 'mid' ? 'queued' : 'new',
    tier,
    scoredTier: signals.scoredTier,
    score,
    promotedByRule: signals.promotedByRule,
    promotionRule: signals.promotionRule,
    nameSimilarity: signals.nameSimilarity,
    minDayDiff: Number.isFinite(signals.minDayDiff) ? signals.minDayDiff : null,
    organizerMatch: signals.organizerMatch,
    sharedLink: signals.sharedLink,
    venueMatch: signals.venueMatch,
    venueConflict: signals.venueConflict,
    candidateEventId: candidate.id,
    newEventId,
    postId,
    racePack,
    racePackLink: tier === 'high' && signals.racePackLink === true,
    windowDays: signals.windowDays,
    ...clueFields,
    ...monthFields,
  };
}
