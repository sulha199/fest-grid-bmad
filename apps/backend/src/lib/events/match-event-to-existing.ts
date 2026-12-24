import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { events, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import type { EventInsertValues, ScheduleInsertValues } from '@festgrid/domain/events';
import { DATE_PRECISIONS } from '@festgrid/shared-types';
import {
  DATE_WINDOW_DAYS,
  SHARED_LINK_DATE_WINDOW_DAYS,
  decideMatchTier,
  RACE_PACK_DATE_WINDOW_DAYS,
  hasSharedEventLink,
  isRacePackEvent,
  isRacePackMainCandidate,
  minScheduleDayDifference,
  normalizeEventLinkUrl,
  selectRacePackNameInput,
  type MatchTier,
  type PromotionRule,
} from '@festgrid/domain/events';
import type { DbExecutor } from './set-event-primary-post.js';
import { buildEventAccountMatchCondition } from './event-account-match.js';

type EventRow = typeof events.$inferSelect;
type ScheduleRow = typeof schedules.$inferSelect;

// AC1 -- cap the candidate set so a busy trigram/date window never turns one ingestion job into
// an unbounded scan; ordered by name similarity descending (the SQL query's own ORDER BY) so a
// truncation drops only the weakest name matches.
const CANDIDATE_LIMIT = 20;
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
  const usableNewDates = newSchedules
    .map((s) => s.eventStartDate)
    .filter((d): d is string => Boolean(d));

  if (usableNewDates.length === 0) {
    // AC1's candidate query is schedule-date-driven; with no usable date on the new item there
    // is no date window to search within, so there can be no candidate (matches today's
    // behavior of always falling through to a plain insert when nothing anchors a comparison).
    return null;
  }

  const organizerHandleAccountId = await resolveOrganizerHandleAccountId(tx, organizerHandle);
  const racePackNew = isRacePackEvent(newEvent.activityType);

  // Story 11.10 (AC 1, 6): a race-pack pickup is searched against main events first, with its own name input and window. Only a
  // usable (mid or high) result ends the search here; none, or only `low`, falls through to today's search unchanged.
  if (racePackNew) {
    const racePackMatch = await findRacePackMatch(tx, newEvent, newSchedules, usableNewDates, sourcePost, organizerHandleAccountId);
    if (racePackMatch && racePackMatch.tier !== 'low') return racePackMatch;
  }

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

  return scoreCandidates(tx, newEvent, newSchedules, sourcePost, organizerHandleAccountId, candidateRows, {
    windowDays: DATE_WINDOW_DAYS,
    // A standard-path `high` against a main event of a pickup still takes the additive, keep-primary write (AC 7).
    markRacePackLink: racePackNew,
  });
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
        buildRacePackNameCondition(nameInput),
        // The similarity filter may wrap the columns (it is not the index leg); the `%` leg above may not.
        sql`similarity(${candidateName}, ${nameInput}) > ${NAME_SIMILARITY_FLOOR}`,
        buildDateAndLinkAdmission(newEvent, newSchedules, RACE_PACK_DATE_WINDOW_DAYS),
        buildSameSourcePostGuard(sourcePost.postId)
      )
    )
    .orderBy(desc(sql`similarity(${candidateName}, ${nameInput})`), asc(events.createdAt), asc(events.id))
    .limit(CANDIDATE_LIMIT);

  return scoreCandidates(tx, newEvent, newSchedules, sourcePost, organizerHandleAccountId, candidateRows, {
    windowDays: RACE_PACK_DATE_WINDOW_DAYS,
    markRacePackLink: true,
  });
}

/**
 * Story 11.10 (AC 3): the name leg of the race-pack candidate query, built in one place so the index-shape test reads the SQL the
 * query runs. Bare indexed columns on the left of `%` (the GIN trigram indexes `idx_events_core_event_name_trgm` and
 * `idx_events_event_name_trgm` serve the column, never a function over it); a stored event without a core name (NULL or empty) is matched on its raw name.
 */
export function buildRacePackNameCondition(nameInput: string): SQL {
  return sql`(${events.coreEventName} % ${nameInput} OR ((${events.coreEventName} IS NULL OR ${events.coreEventName} = '') AND ${events.eventName} % ${nameInput}))`;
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

/**
 * Dev Note (discovered during Story 3.6v's own weight/threshold validation against the CC-024 reference posts) -- a multi-event post
 * (Story 3.6s) extracts several genuinely distinct events sharing the SAME postId at different extractionOrdinals. Without this
 * exclusion, processing a later ordinal could find an earlier ordinal's already-inserted sibling event as a "candidate" and merge two
 * deliberately-split events back together. AC1's idempotency lookup only catches a redelivery of the EXACT same (postId, ordinal) pair,
 * so the sibling case is guarded here: never match against an event already linked (via event_posts) to this same new item's postId.
 */
function buildSameSourcePostGuard(postId: string): SQL {
  return sql`NOT EXISTS (
          SELECT 1 FROM event_posts ep_self
          WHERE ep_self.event_id = ${events.id} AND ep_self.post_id = ${postId}
        )`;
}

/**
 * The scoring loop both searches share: loads each candidate, resolves the signals and asks `decideMatchTier` (never a second tier
 * derivation), then picks the best by tier rank, then score. `windowDays` is the window the search admitted with; `markRacePackLink`
 * marks `racePackLink` when the candidate is a main event (the new event is a pickup).
 */
async function scoreCandidates(
  tx: DbExecutor,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  sourcePost: MatchSourcePost,
  organizerHandleAccountId: string | null,
  candidateRows: Array<{ eventId: string; nameSim: number }>,
  options: { windowDays: number; markRacePackLink: boolean }
): Promise<MatchResult | null> {
  if (candidateRows.length === 0) {
    return null;
  }

  // Dedup by event id (a candidate may have matched on multiple schedules), keeping the
  // highest name_sim seen and the original (name_sim DESC) ordering for tie-breaking.
  const nameSimByEventId = new Map<string, number>();
  const orderedEventIds: string[] = [];
  for (const row of candidateRows) {
    if (!nameSimByEventId.has(row.eventId)) {
      orderedEventIds.push(row.eventId);
    }
    const existing = nameSimByEventId.get(row.eventId);
    if (existing === undefined || row.nameSim > existing) {
      nameSimByEventId.set(row.eventId, row.nameSim);
    }
  }

  let best: MatchResult | null = null;

  for (const candidateEventId of orderedEventIds) {
    const [candidateEvent] = await tx.select().from(events).where(eq(events.id, candidateEventId)).limit(1);
    if (!candidateEvent) continue; // defensive -- deleted between the two queries

    const candidateSchedules: ScheduleRow[] = await tx
      .select()
      .from(schedules)
      .where(eq(schedules.eventId, candidateEventId))
      .orderBy(asc(schedules.eventStartDate));

    const organizerMatch = await resolveOrganizerMatch(tx, candidateEventId, sourcePost.accountId, organizerHandleAccountId);
    const sharedLink = hasSharedEventLink(newEvent.links, candidateEvent.links);
    const minDayDiff = minScheduleDayDifference(newSchedules, candidateSchedules);
    const nameSimilarity = nameSimByEventId.get(candidateEventId) ?? 0;

    // The tier decision (weights, thresholds, mid-to-high promotion, window cap) is one pure
    // function shared with the backlog drain script, so the two can never disagree.
    const { score, tier, scoredTier, promotedByRule, promotionRule, stubRepeat, venueMatch, venueConflict } = decideMatchTier({
      organizerMatch,
      sharedLink,
      nameSimilarity,
      minDayDiff,
      newEventName: newEvent.eventName,
      candidateEventName: candidateEvent.eventName,
      newVenues: newSchedules,
      candidateVenues: candidateSchedules,
      windowDays: options.windowDays,
      newIsStub: sourcePost.isStub ?? false,
      candidateIsStub: candidateEvent.detailLevel === 'stub',
    });

    // Rank by the final tier first, so a date-distant shared-link candidate whose raw
    // score is higher can never displace an in-window `high` candidate.
    if (!best || TIER_RANK[tier] > TIER_RANK[best.tier] || (tier === best.tier && score > best.score)) {
      best = {
        candidate: candidateEvent,
        score,
        tier,
        signals: {
          scoredTier,
          promotedByRule,
          promotionRule,
          stubRepeat,
          nameSimilarity,
          minDayDiff,
          organizerMatch,
          sharedLink,
          venueMatch,
          venueConflict,
          racePackLink: options.markRacePackLink && isRacePackMainCandidate(candidateEvent.activityType),
          windowDays: options.windowDays,
        },
      };
    }
  }

  return best;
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

