import { matchEvents } from './match-events.js';
import { MIN_GATE_RUNS } from './gate-plan.js';
import type { GateArm, GateCell, GateOutcome } from './gate-types.js';
import type { LabelledPost, ScorableEvent } from './types.js';

/*
 * Story 11.2 (AC 14, 15, 17): the gated criteria and the verdict. The reference is the LABEL, never the production arm (a consistently short
 * arm would hide behind itself). A run that gave no valid answer is a lost run for the arm that produced it (D8); only `unavailable` is
 * excluded, and it makes the cell incomplete.
 */

/** One call as the scorer sees it: the outcome, and the parsed events when the outcome is `answered`. */
export interface GateCellView {
  arm: GateArm;
  runIndex: number;
  outcome: GateOutcome;
  events?: ScorableEvent[];
  /** A `capped` cell whose cut-off answer is the one main answer both arms share (declared second-call candidate only). */
  sharedMainCap?: true;
}

export interface PostGateCells {
  label: LabelledPost;
  cells: GateCellView[];
}

export interface ArmTally {
  /** Runs that lost events or schedules (or gave no valid answer). */
  lost: number;
  /** Runs that were not `unavailable`. */
  answered: number;
  unavailable: number;
  capped: number;
  rejected: number;
  invalid: number;
  /** Events beyond the labelled count, summed over the answered runs: reported, not gated. */
  extraEvents: number;
  /** Fewer answered runs than planned. */
  incomplete: boolean;
}

export interface PostGateScore {
  A: ArmTally;
  B: ArmTally;
  /** Arm B lost more runs than arm A plus the slack. */
  worse: boolean;
}

export interface GateCriteria {
  lossPerPost: boolean;
  lossPooled: boolean;
  capHits: boolean;
  rejections: boolean;
}

export interface GateScore {
  runs: number;
  perPostSlack: number;
  posts: PostGateScore[];
  pooled: { A: ArmTally; B: ArmTally };
  criteria: GateCriteria;
  incomplete: boolean;
  /** Runs cut off on the shared main answer in both arms: lost for both, not held against arm B. Absent when there are none. */
  sharedMainCaps?: number;
}

const emptyTally = (): ArmTally => ({ lost: 0, answered: 0, unavailable: 0, capped: 0, rejected: 0, invalid: 0, extraEvents: 0, incomplete: false });

/** A run loses when it has fewer events than the label, or a matched event has fewer schedules than its label. */
export function lostEventsOrSchedules(label: LabelledPost, events: ScorableEvent[]): boolean {
  if (events.length < label.events.length) return true;
  const { matches } = matchEvents(label.events, events);
  return matches.some((m) => (events[m.model]!.schedules?.length ?? 0) < label.events[m.labelled]!.schedules.length);
}

/** The planned runs of one arm. The last cell of an (arm, run) wins: a resume replaces an `unavailable` cell by its retry. */
function cellsByRun(cells: GateCellView[], arm: GateArm, runs: number): Map<number, GateCellView> {
  const byRun = new Map<number, GateCellView>();
  for (const cell of cells) if (cell.arm === arm && cell.runIndex < runs) byRun.set(cell.runIndex, cell);
  return byRun;
}

/** Runs whose shared main answer was cut off: flagged on both arms' cells of the run, never on one arm alone. */
function sharedMainCapRuns(cells: GateCellView[], runs: number): number {
  const a = cellsByRun(cells, 'A', runs);
  return [...cellsByRun(cells, 'B', runs)].filter(([run, cell]) => cell.sharedMainCap && a.get(run)?.sharedMainCap).length;
}

function tallyArm(label: LabelledPost, cells: GateCellView[], arm: GateArm, runs: number): ArmTally {
  const byRun = cellsByRun(cells, arm, runs);
  const tally = emptyTally();
  for (let run = 0; run < runs; run += 1) {
    const cell = byRun.get(run);
    if (cell === undefined || cell.outcome === 'unavailable') {
      tally.unavailable += 1;
      continue;
    }
    tally.answered += 1;
    if (cell.outcome === 'capped') tally.capped += 1;
    if (cell.outcome === 'rejected') tally.rejected += 1;
    if (cell.outcome === 'invalid') tally.invalid += 1;
    if (cell.outcome !== 'answered') {
      tally.lost += 1;
      continue;
    }
    const events = cell.events ?? [];
    if (lostEventsOrSchedules(label, events)) tally.lost += 1;
    tally.extraEvents += Math.max(0, events.length - label.events.length);
  }
  tally.incomplete = tally.unavailable > 0;
  return tally;
}

function addTallies(a: ArmTally, b: ArmTally): ArmTally {
  return {
    lost: a.lost + b.lost,
    answered: a.answered + b.answered,
    unavailable: a.unavailable + b.unavailable,
    capped: a.capped + b.capped,
    rejected: a.rejected + b.rejected,
    invalid: a.invalid + b.invalid,
    extraEvents: a.extraEvents + b.extraEvents,
    incomplete: a.incomplete || b.incomplete,
  };
}

/** Per post and pooled lost runs, cap hits and rejections, and the four gated criteria (the slack is printed by the verdict when it is not 0). */
export function scoreGate(posts: PostGateCells[], runs: number, perPostSlack = 0): GateScore {
  const scored: PostGateScore[] = posts.map(({ label, cells }) => {
    const A = tallyArm(label, cells, 'A', runs);
    const B = tallyArm(label, cells, 'B', runs);
    return { A, B, worse: B.lost > A.lost + perPostSlack };
  });
  const pooled = scored.reduce((sum, p) => ({ A: addTallies(sum.A, p.A), B: addTallies(sum.B, p.B) }), { A: emptyTally(), B: emptyTally() });
  const sharedMainCaps = posts.reduce((n, { cells }) => n + sharedMainCapRuns(cells, runs), 0);
  return {
    runs,
    perPostSlack,
    posts: scored,
    pooled,
    criteria: {
      lossPerPost: scored.every((p) => !p.worse),
      lossPooled: pooled.B.lost <= pooled.A.lost,
      // Only arm B's own cap hits: a cut-off shared main answer is the same text in both arms (owner, 2026-12-29).
      capHits: pooled.B.capped === sharedMainCaps,
      rejections: pooled.B.rejected === 0,
    },
    incomplete: pooled.A.incomplete || pooled.B.incomplete,
    ...(sharedMainCaps > 0 ? { sharedMainCaps } : {}),
  };
}

export type ComposerState = 'pass' | 'baseline set' | 'below, within noise' | 'fail';
export type GateVerdict = 'PASS' | 'FAIL' | 'OWNER DECISION' | 'INCOMPLETE' | 'REHEARSAL' | 'STOP AND ASK';

export interface VerdictInput {
  rehearsal: boolean;
  runs: number;
  /** A second-call fingerprint differs, arm A is not the last gate, labels are not frozen, a post is stale: the reasons, one each. */
  stopReasons: string[];
  score: GateScore;
  composer: ComposerState;
  /** Story 11.39a: a declared second-call candidate: the composer state compares arm B with arm A (only the wording changes here). */
  secondCallCandidate?: boolean;
}

export interface VerdictResult {
  verdict: GateVerdict;
  exitCode: 0 | 2 | 3 | 4 | 5;
  /** The gated criteria that failed, as readable lines. */
  failures: string[];
  /** Why the gate is not a pass when it is `STOP AND ASK` or `INCOMPLETE`. */
  reasons: string[];
  note: string;
}

const EXIT: Record<GateVerdict, 0 | 2 | 3 | 4 | 5> = { PASS: 0, REHEARSAL: 0, FAIL: 2, 'OWNER DECISION': 3, INCOMPLETE: 4, 'STOP AND ASK': 5 };

export function failedCriteria(score: GateScore, composer: ComposerState, secondCallCandidate = false): string[] {
  const failures: string[] = [];
  const { criteria } = score;
  if (!criteria.lossPerPost) failures.push(`losing events or schedules: arm B lost more runs than arm A on ${score.posts.filter((p) => p.worse).length} post(s) (slack ${score.perPostSlack})`);
  if (!criteria.lossPooled) failures.push(`losing events or schedules, pooled: arm B ${score.pooled.B.lost} lost runs against arm A ${score.pooled.A.lost}`);
  if (!criteria.capHits) failures.push(`output cap: arm B had ${score.pooled.B.capped - (score.sharedMainCaps ?? 0)} MAX_TOKENS finish(es)`);
  if (!criteria.rejections) failures.push(`rejections: arm B had ${score.pooled.B.rejected} rejected call(s) (a 400 after arm A answered)`);
  if (composer === 'fail') failures.push(`first-look composer precision of arm B is below ${secondCallCandidate ? 'arm A on the same posts and runs' : 'the previous release'} beyond the sampling noise`);
  return failures;
}

/** The verdict and its exit code (AC 17). A pass needs every gated criterion, a frozen and fresh set and at least six runs. */
export function decideVerdict(input: VerdictInput): VerdictResult {
  const { rehearsal, runs, stopReasons, score, composer, secondCallCandidate = false } = input;
  const done = (verdict: GateVerdict, failures: string[], reasons: string[], note: string): VerdictResult => ({ verdict, exitCode: EXIT[verdict], failures, reasons, note });
  const failures = failedCriteria(score, composer, secondCallCandidate);
  if (rehearsal) return done('REHEARSAL', failures, stopReasons, 'REHEARSAL, this is not a gate');
  const reasons = runs < MIN_GATE_RUNS ? [...stopReasons, `only ${runs} run(s) were planned, a gate needs ${MIN_GATE_RUNS}`] : stopReasons;
  if (reasons.length > 0) return done('STOP AND ASK', failures, reasons, 'stop and ask the owner');
  if (score.incomplete) return done('INCOMPLETE', failures, ['a cell has fewer answered runs than planned, or a post was not sent in full (run again with --resume)'], 'incomplete: not a pass');
  if (failures.length > 0) return done('FAIL', failures, [], 'a gated criterion failed');
  if (composer === 'below, within noise') return done('OWNER DECISION', failures, [], `composer precision is below ${secondCallCandidate ? 'arm A on the same posts and runs' : 'the previous release'} but within the sampling noise: the owner decides`);
  return done('PASS', failures, [], composer === 'baseline set' ? 'pass; composer precision is the new baseline' : 'pass');
}

/**
 * Story 11.39a: the scorer's view of one recorded cell of a declared second-call candidate recording. The events are the ones AFTER the
 * second call (what production would store); a second call that was not finished (or never recorded) for an answered cell with events is
 * `unavailable` (a resume repeats it, it is never scored as zero); otherwise a second-call cap hit is a `capped` cell and a 400 a `rejected` one.
 * A main call that did not answer, or answered with no event, keeps its main view (no second call exists for it); a cut-off main answer is
 * marked as shared by both arms.
 */
export function secondCallCellView(cell: GateCell, mainView: GateCellView): GateCellView {
  if (mainView.outcome === 'capped') return { ...mainView, sharedMainCap: true };
  if (mainView.outcome !== 'answered' || (mainView.events ?? []).length === 0) return mainView;
  const second = cell.secondCall;
  const base = { arm: mainView.arm, runIndex: mainView.runIndex };
  // An unfinished second call comes first: a resume repeats it and replaces its counts, so nothing of it is scored yet.
  if (second === undefined || second.incomplete) return { ...base, outcome: 'unavailable' };
  if ((second.capHits ?? 0) > 0) return { ...base, outcome: 'capped' };
  if ((second.rejections ?? 0) > 0) return { ...base, outcome: 'rejected' };
  return { ...base, outcome: 'answered', events: second.events as unknown as ScorableEvent[] };
}
