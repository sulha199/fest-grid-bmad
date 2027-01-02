// Story 16.4 (AC 6): the cap rule, pure. The server (Story 16.6) counts the active filters under a
// row lock and calls this; nothing else is decided here, so a count above a lowered cap only refuses
// a new filter.

export type ScoutFilterCapDecision =
  | { allowed: true }
  | { allowed: false; activeCount: number; cap: number };

/** A moderator is never capped. A `cap` that is `NaN` refuses (fail closed: `n < NaN` is false). */
export function evaluateScoutFilterCap(args: {
  isModerator: boolean;
  activeCount: number;
  cap: number;
}): ScoutFilterCapDecision {
  if (args.isModerator || args.activeCount < args.cap) return { allowed: true };
  return { allowed: false, activeCount: args.activeCount, cap: args.cap };
}

/** The message holds the cap number only: no filter part, place or id. */
export class ScoutFilterCapReachedError extends Error {
  readonly activeCount: number;
  readonly cap: number;

  constructor(activeCount: number, cap: number) {
    super(`Scout filter limit of ${cap} reached`);
    this.name = 'ScoutFilterCapReachedError';
    this.activeCount = activeCount;
    this.cap = cap;
  }
}
