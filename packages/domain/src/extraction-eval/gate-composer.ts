import type { HighlightKind } from '../events/compose-highlight.js';
import type { GateHighlightLabel } from './gate-labels.js';
import type { ComposerState } from './gate-score.js';
import { normalizeText } from './normalize.js';

/*
 * Story 11.2 (AC 16, D2, D9): first-look composer precision. A label is the acceptable kinds plus optional must-contain fragments, written
 * before any output is read, so a card that picked the right kind with the wrong fact counts as wrong.
 */

/** The card line the production composer produced for one labelled event, or null when it showed none. */
export interface CardLine {
  kind: HighlightKind;
  text: string;
}

export interface ComposerTally {
  /** Labelled events whose label asks for a highlight. */
  labelled: number;
  /** Events for which the composer showed a card line. */
  shown: number;
  /** Shown cards that are correct against their label. */
  correctShown: number;
}

export const emptyComposerTally = (): ComposerTally => ({ labelled: 0, shown: 0, correctShown: 0 });

/** Correct: the label asks for a highlight, the kind is acceptable and every fragment occurs in the text (normalised, case-insensitive). */
export function isCorrectCard(label: GateHighlightLabel, line: CardLine): boolean {
  if (label === 'none') return false;
  if (!label.kinds.includes(line.kind)) return false;
  const text = normalizeText(line.text);
  return (label.mustContain ?? []).every((fragment) => text.includes(normalizeText(fragment)));
}

/** One post's labels against its card lines, index by index. A labelled event with no matching model event passes `null`. */
export function scoreComposerLines(labels: readonly GateHighlightLabel[], lines: ReadonlyArray<CardLine | null>): ComposerTally {
  if (labels.length !== lines.length) throw new Error('scoreComposerLines needs one card line (or null) per labelled event');
  const tally = emptyComposerTally();
  labels.forEach((label, i) => {
    const line = lines[i]!;
    if (label !== 'none') tally.labelled += 1;
    if (line !== null) {
      tally.shown += 1;
      if (isCorrectCard(label, line)) tally.correctShown += 1;
    }
  });
  return tally;
}

export const addComposerTallies = (a: ComposerTally, b: ComposerTally): ComposerTally => ({
  labelled: a.labelled + b.labelled,
  shown: a.shown + b.shown,
  correctShown: a.correctShown + b.correctShown,
});

/** Correct shown cards over shown cards; null when nothing was shown. */
export const composerPrecision = (t: ComposerTally): number | null => (t.shown === 0 ? null : t.correctShown / t.shown);
/** Labelled highlights produced correctly over labelled highlights; null when nothing was labelled. */
export const composerRecall = (t: ComposerTally): number | null => (t.labelled === 0 ? null : t.correctShown / t.labelled);

/** The 95% Wilson score interval of `successes` out of `n`; `[0, 1]` when `n` is 0. */
export function wilsonInterval(successes: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = successes / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * Arm B's precision against the previous release's recorded precision: `baseline set` (no earlier release), `pass` (not below), `below,
 * within noise` (the previous value lies inside arm B's interval: the owner decides) or `fail` (the interval's upper bound is below it).
 * Nothing shown while the labels ask for highlights is a `fail` (owner, 2026-12-22: a composer that shows no card at all is broken, not
 * noise); with no highlight labelled it reads as precision 0 over an interval of [0, 1].
 */
export function composerCriterion(armB: ComposerTally, previousPrecision: number | null): ComposerState {
  if (previousPrecision === null) return 'baseline set';
  if (armB.shown === 0 && armB.labelled > 0) return 'fail';
  const precision = composerPrecision(armB) ?? 0;
  if (precision >= previousPrecision) return 'pass';
  return wilsonInterval(armB.correctShown, armB.shown).high < previousPrecision ? 'fail' : 'below, within noise';
}

/**
 * Story 11.39a (owner 2026-12-27): for a declared second-call candidate the reference is arm A's precision on the same posts and runs, not the
 * previous release's. Same function, same z, same three states, no new threshold. Arm A shows no card: arm B showing none while highlights are
 * labelled is a `fail`, anything else a `pass`. `baseline set` cannot occur.
 */
export function composerVersusArmA(armA: ComposerTally, armB: ComposerTally): ComposerState {
  const reference = composerPrecision(armA);
  if (reference === null) return armB.shown === 0 && armB.labelled > 0 ? 'fail' : 'pass';
  return composerCriterion(armB, reference);
}
