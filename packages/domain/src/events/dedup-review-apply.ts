import { parseDedupDecisionClues, type DedupDecisionClue } from './dedup-decision-clues.js';
import type { DedupReviewExportPair } from './dedup-review-evidence.js';
import { MID_PROMOTION_MAX_DAY_DIFF, namesContradictForReview } from './match-scoring.js';
import { SHARED_LINK_DATE_WINDOW_DAYS } from './match-signals.js';

/**
 * AI-assisted dedup review, apply side (`_bmad-output/specs/ai-dedup-review/DESIGN.md`, Piece B2b-1).
 *
 * The pure parts of acting on a reviewer's decisions: input validation, the deterministic floor, the
 * per-decision verdict (caps and shared events included) and the output format. Pure and
 * dependency-free, so the hash comparison's inputs and every database action stay in
 * `apps/backend`. The repo is public and so are Actions logs: nothing here carries event text,
 * the reviewer's `reasons`, an email or the invoker hash.
 */

export const DEDUP_REVIEW_APPLY_BEGIN = 'DEDUP_REVIEW_APPLY_BEGIN';
export const DEDUP_REVIEW_APPLY_END = 'DEDUP_REVIEW_APPLY_END';
export const DEDUP_REVIEW_APPLY_SCHEMA_VERSION = 1;
export const DEDUP_REVIEW_MAX_DECISIONS = 100;
export const DEDUP_REVIEW_MAX_DECISIONS_BYTES = 65_535;
export const DEDUP_REVIEW_MAX_REASONS = 5;
export const DEDUP_REVIEW_MAX_REASON_LENGTH = 200;
/** How many pairs one run may merge. */
export const DEDUP_REVIEW_PER_RUN_CAP = 10;
/** How many AI decisions (merges, including undone ones, and rejections) the last 24 hours may hold. */
export const DEDUP_REVIEW_PER_DAY_CAP = 25;
/** How many of those may be rejections (a reject is not undoable in the app, so it has a cap of its own). */
export const DEDUP_REVIEW_PER_DAY_REJECT_CAP = 10;
/**
 * How many `accept-override` merges (no floor, FIND-124) one run may hold, whatever the per-run cap is. Fixed in code:
 * the owner can raise the per-run cap (FIND-126) without widening the path that skips the floor.
 */
export const DEDUP_REVIEW_OVERRIDE_PER_RUN_CAP = 10;
/** The most the owner's variables may set each cap to. The code owns these: a typo in a variable cannot lift a cap past them. */
export const DEDUP_REVIEW_PER_RUN_CAP_CEILING = DEDUP_REVIEW_MAX_DECISIONS;
export const DEDUP_REVIEW_PER_DAY_CAP_CEILING = 200;
export const DEDUP_REVIEW_PER_DAY_REJECT_CAP_CEILING = 100;

/** A bad input. The message names the field and never echoes a value, which is untrusted text. */
export class DedupReviewApplyInputError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const RUN_TAG = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * What a decision does: merge the pair judged by the floor (the default), record a reject, or merge the pair
 * with no floor (`accept-override`, FIND-124: a moderator's merge of a pair the floor refuses).
 */
export type DedupReviewAction = 'accept' | 'reject' | 'accept-override';

/** What apply acts on: the action, and the clue codes it records; `reasons` are validated and then dropped, and a note is refused. */
export interface DedupReviewDecision {
  suggestionId: string;
  evidenceHash: string;
  /** Always set by the parser to the validated value: an entry without `action` is an accept. */
  action: DedupReviewAction;
  /** The validated clue codes (public-safe, a closed list). The parser always sets it, to null when the entry had none. */
  clues?: DedupDecisionClue[] | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/** Every required key is present and no key outside the required and optional ones is. */
function hasKeys(value: Record<string, unknown>, required: string[], optional: string[]): boolean {
  return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}

/**
 * Parses the decisions file: `{"schemaVersion":1,"decisions":[{suggestionId, evidenceHash, reasons, action?, clues?}]}`.
 * `clues` is a list of clue codes (`parseDedupDecisionClues`); a `note` key, like any unknown key, refuses the whole file,
 * because the decisions input is public and a note is free text.
 * `action` is exactly `accept`, `reject` or `accept-override` (no case folding, no trimming) and defaults to `accept`.
 * Every failure throws the same kind of fixed message (a JSON syntax error can quote its input), and
 * `reasons` never leaves this function.
 */
export function parseDedupReviewDecisions(raw: string): DedupReviewDecision[] {
  if (new TextEncoder().encode(raw).length > DEDUP_REVIEW_MAX_DECISIONS_BYTES) {
    throw new DedupReviewApplyInputError(`the decisions file must be at most ${DEDUP_REVIEW_MAX_DECISIONS_BYTES} bytes`);
  }
  let parsed: unknown;
  try {
    // Some editors and tools put a byte order mark in front of a UTF-8 file.
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new DedupReviewApplyInputError('the decisions file is not valid JSON');
  }
  if (!isPlainObject(parsed) || !hasExactlyKeys(parsed, ['schemaVersion', 'decisions']) || parsed.schemaVersion !== DEDUP_REVIEW_APPLY_SCHEMA_VERSION) {
    throw new DedupReviewApplyInputError(`the decisions file must be {"schemaVersion":${DEDUP_REVIEW_APPLY_SCHEMA_VERSION},"decisions":[...]} and nothing else`);
  }
  const entries = parsed.decisions;
  if (!Array.isArray(entries) || entries.length > DEDUP_REVIEW_MAX_DECISIONS) {
    throw new DedupReviewApplyInputError(`decisions must be an array of at most ${DEDUP_REVIEW_MAX_DECISIONS}`);
  }

  const seen = new Set<string>();
  return entries.map((entry): DedupReviewDecision => {
    if (!isPlainObject(entry) || !hasKeys(entry, ['suggestionId', 'evidenceHash', 'reasons'], ['action', 'clues'])) {
      throw new DedupReviewApplyInputError('each decision must hold suggestionId, evidenceHash and reasons, and may hold action and clues');
    }
    if (Object.hasOwn(entry, 'action') && entry.action !== 'accept' && entry.action !== 'reject' && entry.action !== 'accept-override') {
      throw new DedupReviewApplyInputError('action must be "accept", "reject" or "accept-override"');
    }
    const action: DedupReviewAction = Object.hasOwn(entry, 'action') ? (entry.action as DedupReviewAction) : 'accept';
    const suggestionId = typeof entry.suggestionId === 'string' ? entry.suggestionId.toLowerCase() : '';
    if (!UUID.test(suggestionId)) {
      throw new DedupReviewApplyInputError('suggestionId must be a uuid');
    }
    if (seen.has(suggestionId)) {
      throw new DedupReviewApplyInputError('a suggestion may appear in decisions only once');
    }
    seen.add(suggestionId);
    const evidenceHash = typeof entry.evidenceHash === 'string' ? entry.evidenceHash.toLowerCase() : '';
    if (!SHA256_HEX.test(evidenceHash)) {
      throw new DedupReviewApplyInputError('evidenceHash must be 64 hex characters');
    }
    const reasons = entry.reasons;
    if (
      !Array.isArray(reasons) ||
      reasons.length > DEDUP_REVIEW_MAX_REASONS ||
      reasons.some((reason) => typeof reason !== 'string' || reason.length > DEDUP_REVIEW_MAX_REASON_LENGTH)
    ) {
      throw new DedupReviewApplyInputError(`reasons must be at most ${DEDUP_REVIEW_MAX_REASONS} strings of at most ${DEDUP_REVIEW_MAX_REASON_LENGTH} characters`);
    }
    let clues: DedupDecisionClue[] | null;
    try {
      clues = parseDedupDecisionClues(entry.clues);
    } catch (err) {
      // Only `DedupDecisionClueError` is thrown, and its message never echoes a value.
      throw new DedupReviewApplyInputError((err as Error).message);
    }
    return { suggestionId, evidenceHash, action, clues };
  });
}

/** The invoker's hash (SHA-256 hex of the lowercased, trimmed account email), as the environment hands it over. */
export function parseDedupReviewInvokerHash(raw: string | undefined): string {
  const hash = raw?.trim().toLowerCase() ?? '';
  if (!SHA256_HEX.test(hash)) {
    throw new DedupReviewApplyInputError('the invoker hash must be 64 hex characters');
  }
  return hash;
}

export type DedupReviewApplyMode = 'validate' | 'apply';

export interface DedupReviewApplyOptions {
  mode: DedupReviewApplyMode;
  live: boolean;
  runTag: string | null;
  /** The run may hold reject decisions (`--allow-rejects`). Off by default. */
  allowRejects: boolean;
  /** The run may hold `accept-override` decisions (`--allow-floor-override`). Off by default. */
  allowFloorOverride: boolean;
}

export function parseDedupReviewApplyOptions(input: {
  mode?: string | null;
  live?: boolean;
  runTag?: string | null;
  allowRejects?: boolean;
  allowFloorOverride?: boolean;
}): DedupReviewApplyOptions {
  if (input.mode !== 'validate' && input.mode !== 'apply') {
    throw new DedupReviewApplyInputError('mode must be "validate" or "apply"');
  }
  const live = input.live === true;
  if (live && input.mode === 'validate') {
    throw new DedupReviewApplyInputError('--live is only valid with mode "apply"');
  }
  const rawTag = input.runTag?.trim() ?? '';
  if (rawTag && !RUN_TAG.test(rawTag)) {
    throw new DedupReviewApplyInputError('run_tag must be 1 to 64 letters, digits, ".", "_" or "-"');
  }
  return { mode: input.mode, live, runTag: rawTag || null, allowRejects: input.allowRejects === true, allowFloorOverride: input.allowFloorOverride === true };
}

/** A reject needs `--allow-rejects`, whatever the mode: the message names the flag and echoes nothing. */
export function assertDedupReviewRejectsAllowed(decisions: readonly DedupReviewDecision[], allowRejects: boolean): void {
  if (!allowRejects && decisions.some((decision) => decision.action === 'reject')) {
    throw new DedupReviewApplyInputError('a reject decision needs --allow-rejects');
  }
}

/** An `accept-override` needs `--allow-floor-override`, whatever the mode: the message names the flag and echoes nothing. */
export function assertDedupReviewFloorOverrideAllowed(decisions: readonly DedupReviewDecision[], allowFloorOverride: boolean): void {
  if (!allowFloorOverride && decisions.some((decision) => decision.action === 'accept-override')) {
    throw new DedupReviewApplyInputError('an accept-override decision needs --allow-floor-override');
  }
}

/**
 * The reject switch fails closed, the other way round from the kill switch: rejects are enabled only when
 * the variable is exactly `true` or `1`, as the workflow's own check reads it: no trimming, no case folding.
 * Unset, empty or anything else (`TRUE`, ` true`) keeps them off.
 */
export function isDedupReviewRejectEnabled(raw: string | undefined): boolean {
  return raw === 'true' || raw === '1';
}

/**
 * The floor-override switch (`DEDUP_REVIEW_FLOOR_OVERRIDE_ENABLED`) follows the same rule as the reject switch, in a function of
 * its own so that loosening one never loosens the other (the workflow's `case` statements are separate copies too).
 */
export function isDedupReviewFloorOverrideEnabled(raw: string | undefined): boolean {
  return raw === 'true' || raw === '1';
}

/**
 * The kill switch fails closed: apply is only enabled when the variable is unset, empty, `0` or `false`
 * (any case). Every other value, `1` and `true` included but also `yes`, `on` or a typo, turns it off,
 * because a safety switch must not read an unrecognised value as "carry on".
 */
export function isDedupReviewApplyDisabled(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase() ?? '';
  return !(value === '' || value === '0' || value === 'false');
}

/** Why a decision was not applied. The first group is the pair's state, the second the floor, the third run limits and the live run. */
export type DedupReviewSkipReason =
  | 'unknown-suggestion'
  | 'not-pending'
  | 'stale-pair'
  | 'both-over'
  | 'stale-evidence'
  | 'already-high'
  | 'low-tier'
  | 'core-name-only'
  | 'month-rule-only'
  | 'undone-before'
  | 'no-anchor'
  | 'venue-conflict'
  | 'outside-window'
  | 'schedule-uncovered'
  | 'name-mismatch'
  | 'event-already-in-run'
  | 'per-run-cap'
  | 'per-day-cap'
  | 'concurrent-change'
  | 'merge-failed';

export interface DedupReviewFreshPair {
  /** The pair as the export builds it, recomputed now. */
  pair: DedupReviewExportPair;
  candidateEventId: string;
  newEventId: string;
  /** From the live scoring, not the evidence: two stated venues that disagree. */
  venueConflict: boolean;
}

export type DedupReviewFreshLookup = ({ kind: 'pair' } & DedupReviewFreshPair) | { kind: 'unknown-suggestion' | 'not-pending' | 'stale-pair' | 'both-over' };

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function dayNumber(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY : Number.NaN;
}

/**
 * The deterministic floor: what must hold before the reviewer's word is enough. It is deliberately
 * weaker than the tier thresholds (otherwise the reviewer adds nothing: it may accept names a trigram
 * cannot match) and strict where an injected or mistaken reviewer could do damage. Returns the first
 * failing reason, or null.
 *
 * - tier `mid` only: `high` belongs to the drain, `low` was never queued, and not a `mid` that only the core-name clue made (`coreLift`) or that only rule M made (`monthRule`).
 * - an anchor a public post cannot fake on its own: the organizer, or a shared link together with a
 *   venue match. `sameAccount` is not used: it ignores the stub and curator discount.
 * - the day gap is 0 (the promotion rule's own limit) unless a link is shared (then up to 90 days),
 *   and every schedule of the new event must have a counterpart inside that window, because a merge
 *   copies the new event's schedules onto the winner.
 */
export function checkDedupReviewFloor(fresh: DedupReviewFreshPair): DedupReviewSkipReason | null {
  const { pair, venueConflict } = fresh;
  const { signals } = pair;
  if (signals.tier === 'high') return 'already-high';
  if (signals.tier === 'low') return 'low-tier';
  // Story 11.30 (AD-45 Rule 3, planned clause): a `mid` that only the core-name clue made is not enough for the AI reviewer yet (Story 11.31 lifts this).
  if (signals.coreLift) return 'core-name-only';
  // Story 11.35 (AD-45 Rule 3, planned clause): a `mid` that only rule M (the month-placeholder match) made is refused until the owner has had the clause removed after moderators accepted `MONTH_RULE_FLOOR_MIN_MODERATOR_ACCEPTS` such pairs. No stored marker says a suggestion came from rule M, so code cannot count them and the floor refuses unconditionally.
  if (signals.monthRule !== null) return 'month-rule-only';
  if (pair.undoneMergeCount > 0) return 'undone-before';
  if (!(signals.organizerMatch || (signals.sharedLink && signals.venueMatch))) return 'no-anchor';
  if (venueConflict) return 'venue-conflict';

  const window = signals.sharedLink ? SHARED_LINK_DATE_WINDOW_DAYS : MID_PROMOTION_MAX_DAY_DIFF;
  if (signals.minDayDiff === null || signals.minDayDiff > window) return 'outside-window';
  const candidateDays = pair.candidate.schedules.map((schedule) => dayNumber(schedule.startDate));
  const covered = pair.newEvent.schedules.every((schedule) => {
    const day = dayNumber(schedule.startDate);
    return candidateDays.some((other) => Math.abs(day - other) <= window);
  });
  if (!covered) return 'schedule-uncovered';
  if (namesContradictForReview(pair.newEvent.name, pair.candidate.name)) return 'name-mismatch';
  return null;
}

export interface DedupReviewRunState {
  /** Events already claimed by an eligible merge (accept or override) in this run. */
  claimedEventIds: ReadonlySet<string>;
  /** Merges (accepts and overrides) already judged eligible in this run (the per-run cap counts nothing else). */
  eligibleInRun: number;
  /** Of those, the `accept-override` merges (capped apart from the per-run cap, see `DEDUP_REVIEW_OVERRIDE_PER_RUN_CAP`). */
  overridesInRun: number;
  /** Rejects already judged eligible in this run. */
  rejectsInRun: number;
  /** AI merges (including undone) and AI rejections in the last 24 hours, before this run. */
  usedLast24h: number;
  /** AI rejections alone in the last 24 hours, before this run. */
  usedRejectsLast24h: number;
}

export interface DedupReviewCaps {
  perRun: number;
  perDay: number;
  perDayRejects: number;
}

export const DEDUP_REVIEW_CAP_DEFAULTS: Readonly<DedupReviewCaps> = {
  perRun: DEDUP_REVIEW_PER_RUN_CAP,
  perDay: DEDUP_REVIEW_PER_DAY_CAP,
  perDayRejects: DEDUP_REVIEW_PER_DAY_REJECT_CAP,
};

const CAP_CEILINGS: Readonly<DedupReviewCaps> = {
  perRun: DEDUP_REVIEW_PER_RUN_CAP_CEILING,
  perDay: DEDUP_REVIEW_PER_DAY_CAP_CEILING,
  perDayRejects: DEDUP_REVIEW_PER_DAY_REJECT_CAP_CEILING,
};

const CAP_VARIABLES: Readonly<Record<keyof DedupReviewCaps, string>> = {
  perRun: 'DEDUP_REVIEW_PER_RUN_CAP',
  perDay: 'DEDUP_REVIEW_PER_DAY_CAP',
  perDayRejects: 'DEDUP_REVIEW_PER_DAY_REJECT_CAP',
};

/** The owner's cap variables, as the environment gives them (a missing or empty variable keeps the default). */
export interface DedupReviewCapVariables {
  perRun?: string | undefined;
  perDay?: string | undefined;
  perDayRejects?: string | undefined;
}

/**
 * The caps for a run: the owner's variables (`DEDUP_REVIEW_PER_RUN_CAP`, `DEDUP_REVIEW_PER_DAY_CAP`,
 * `DEDUP_REVIEW_PER_DAY_REJECT_CAP` of `moderation`, FIND-126) over the defaults. A variable is exactly a positive
 * whole number written in digits (no sign, no space, no leading zero) and not above the code's ceiling; anything else
 * throws, naming the variable and never echoing its value, so a typo stops the run instead of quietly widening or
 * narrowing it. A missing or empty variable keeps the default.
 */
export function resolveDedupReviewCaps(variables: DedupReviewCapVariables = {}): DedupReviewCaps {
  const caps: DedupReviewCaps = { ...DEDUP_REVIEW_CAP_DEFAULTS };
  for (const key of Object.keys(CAP_VARIABLES) as Array<keyof DedupReviewCaps>) {
    const raw = variables[key];
    if (raw === undefined || raw === '') continue;
    if (!/^[1-9][0-9]*$/.test(raw) || Number(raw) > CAP_CEILINGS[key]) {
      throw new DedupReviewApplyInputError(
        `the variable ${CAP_VARIABLES[key]} must be a whole number from 1 to ${CAP_CEILINGS[key]}, written in digits only (or unset for the default)`
      );
    }
    caps[key] = Number(raw);
  }
  return caps;
}

/** The same bounds for caps that did not come through `resolveDedupReviewCaps` (a caller's own object): a cap above its ceiling throws. */
export function assertDedupReviewCapsWithinCeilings(caps: DedupReviewCaps): void {
  for (const key of Object.keys(CAP_VARIABLES) as Array<keyof DedupReviewCaps>) {
    const value = caps[key];
    if (!Number.isInteger(value) || value < 0 || value > CAP_CEILINGS[key]) {
      throw new DedupReviewApplyInputError(`the ${key} cap is outside 0 to ${CAP_CEILINGS[key]}`);
    }
  }
}

export type DedupReviewVerdict = { outcome: 'eligible' } | { outcome: 'skipped'; reason: DedupReviewSkipReason };

/**
 * One decision's verdict, in a fixed order. An accept: the pair's state, the evidence hash, the floor, a
 * shared event, the per-run cap, the day cap. An `accept-override` is the same without the floor (FIND-124:
 * no tier skip either; it counts as a merge in both caps, and has a per-run cap of its own, FIND-126). A reject: the pair's state, the evidence hash, `already-high`
 * (the drain merges those, so nothing rejects them), a shared event claimed by an earlier accept (read
 * only: a reject claims none), the reject cap, the day cap. There is no floor for a reject: it limits what
 * may be merged, and a reject merges nothing. The day cap is `used + merges + rejects`; the per-run cap
 * counts merges only. The caller adds an eligible decision to the state; a skipped one claims and consumes
 * nothing.
 */
export function judgeDedupReviewDecision(input: {
  decision: DedupReviewDecision;
  fresh: DedupReviewFreshLookup;
  state: DedupReviewRunState;
  caps: DedupReviewCaps;
}): DedupReviewVerdict {
  const { decision, fresh, state, caps } = input;
  if (fresh.kind !== 'pair') return { outcome: 'skipped', reason: fresh.kind };
  if (fresh.pair.evidenceHash !== decision.evidenceHash) return { outcome: 'skipped', reason: 'stale-evidence' };
  const sharesClaimedEvent = state.claimedEventIds.has(fresh.candidateEventId) || state.claimedEventIds.has(fresh.newEventId);
  const dayTotal = state.usedLast24h + state.eligibleInRun + state.rejectsInRun;
  if (decision.action === 'reject') {
    if (fresh.pair.signals.tier === 'high') return { outcome: 'skipped', reason: 'already-high' };
    if (sharesClaimedEvent) return { outcome: 'skipped', reason: 'event-already-in-run' };
    if (state.usedRejectsLast24h + state.rejectsInRun >= caps.perDayRejects) return { outcome: 'skipped', reason: 'per-day-cap' };
    if (dayTotal >= caps.perDay) return { outcome: 'skipped', reason: 'per-day-cap' };
    return { outcome: 'eligible' };
  }
  // The floor is skipped only for exactly `accept-override`: any other value, a malformed one included, gets it.
  if (decision.action !== 'accept-override') {
    const floor = checkDedupReviewFloor(fresh);
    if (floor !== null) return { outcome: 'skipped', reason: floor };
  }
  if (sharesClaimedEvent) return { outcome: 'skipped', reason: 'event-already-in-run' };
  if (state.eligibleInRun >= caps.perRun) return { outcome: 'skipped', reason: 'per-run-cap' };
  if (decision.action === 'accept-override' && state.overridesInRun >= DEDUP_REVIEW_OVERRIDE_PER_RUN_CAP) return { outcome: 'skipped', reason: 'per-run-cap' };
  if (dayTotal >= caps.perDay) return { outcome: 'skipped', reason: 'per-day-cap' };
  return { outcome: 'eligible' };
}

/** `disabled`: the kill switch stopped the run before it read anything. */
export type DedupReviewApplyRunMode = 'validate' | 'dry-run' | 'live' | 'disabled';

export interface DedupReviewApplyResult {
  suggestionId: string;
  /** What the decision asked for; set on every result, a skipped one included. */
  action: DedupReviewAction;
  /** `merged` is an accept or an override and `rejected` a reject, and only a live run reports either. */
  outcome: 'eligible' | 'merged' | 'rejected' | 'skipped';
  reason?: DedupReviewSkipReason;
  /** Only on a merge that was committed (live). */
  mergeId?: string;
}

export interface DedupReviewApplyReport {
  schemaVersion: typeof DEDUP_REVIEW_APPLY_SCHEMA_VERSION;
  generatedAt: string;
  runTag: string | null;
  mode: DedupReviewApplyRunMode;
  killSwitch: boolean;
  /** Null when the run stopped before counting (kill switch). */
  usedLast24h: number | null;
  caps: DedupReviewCaps;
  counts: { eligible: number; merged: number; rejected: number; skipped: number };
  results: DedupReviewApplyResult[];
}

export function countDedupReviewResults(results: DedupReviewApplyResult[]): DedupReviewApplyReport['counts'] {
  return {
    eligible: results.filter((r) => r.outcome === 'eligible').length,
    merged: results.filter((r) => r.outcome === 'merged').length,
    rejected: results.filter((r) => r.outcome === 'rejected').length,
    skipped: results.filter((r) => r.outcome === 'skipped').length,
  };
}

/** The lines to print: the report as one JSON line between the markers, so a reader finds it in a noisy log. */
export function formatDedupReviewApplyReport(report: DedupReviewApplyReport): string[] {
  return [DEDUP_REVIEW_APPLY_BEGIN, JSON.stringify(report), DEDUP_REVIEW_APPLY_END];
}
