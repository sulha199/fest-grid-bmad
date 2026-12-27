import type { GateArm } from './gate-types.js';

/*
 * Story 11.2 (AC 6, 7): the order of the replay. Run-major (for run 1 to N, for each post, both arms), so a stop at any point leaves
 * balanced runs; the arm that goes first alternates with `(run + post index)`, so each arm goes first equally often.
 */

/** A gate is at least this many interleaved runs (A4); fewer only as a rehearsal. */
export const MIN_GATE_RUNS = 6;
/** The second call of one arm of one post is at most two requests (arm X, then the tier call); two arms: four per post (run 1 only, owner 2026-12-22; every run for a declared second-call candidate, Story 11.39a). */
export const SECOND_CALL_REQUESTS_PER_POST = 4;

export interface GatePlanCell {
  run: number;
  postIndex: number;
  arm: GateArm;
  /** 0 for the arm that goes first in its step. */
  position: 0 | 1;
}

export interface GatePlan {
  cells: GatePlanCell[];
  /** Two main calls per post per run (one, shared by both arms, for a declared second-call candidate). */
  mainRequests: number;
  /** The most the second calls can add (run 1 only; every run for a declared second-call candidate). */
  secondRequestsMax: number;
  /** The most requests a full run can make, before any retry. */
  ceiling: number;
}

/** The arm order of one step: A first when `(run + postIndex)` is even. */
export function armOrder(run: number, postIndex: number): readonly [GateArm, GateArm] {
  return (run + postIndex) % 2 === 0 ? ['A', 'B'] : ['B', 'A'];
}

export function planGate(postCount: number, runs: number, secondCallCandidate = false): GatePlan {
  if (!Number.isInteger(postCount) || postCount < 1) throw new Error('a gate needs at least one post');
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a positive whole number');
  const cells: GatePlanCell[] = [];
  for (let run = 0; run < runs; run += 1) {
    for (let postIndex = 0; postIndex < postCount; postIndex += 1) {
      armOrder(run, postIndex).forEach((arm, i) => cells.push({ run, postIndex, arm, position: i === 0 ? 0 : 1 }));
    }
  }
  // A declared second-call candidate shares one main answer per step (two cells, one request) and runs both second calls in every run.
  const mainRequests = secondCallCandidate ? postCount * runs : cells.length;
  const secondRequestsMax = SECOND_CALL_REQUESTS_PER_POST * postCount * (secondCallCandidate ? runs : 1);
  return { cells, mainRequests, secondRequestsMax, ceiling: mainRequests + secondRequestsMax };
}

/** What a resume still has to do, in plan order: every planned cell for which `isDone` says no. */
export function remainingCells(plan: GatePlan, isDone: (cell: GatePlanCell) => boolean): GatePlanCell[] {
  return plan.cells.filter((cell) => !isDone(cell));
}

/** A planned run count is refused below the minimum unless the run is a rehearsal. Returns the problem, or null. */
export function runCountProblem(runs: number, rehearsal: boolean): string | null {
  return runs < MIN_GATE_RUNS && !rehearsal ? `--runs ${runs} is below the ${MIN_GATE_RUNS} a gate needs (use --rehearsal to try the plumbing: a rehearsal is not a gate)` : null;
}
