/*
 * Story 11.2 (AC 14 to 19): `score`, offline, from a recording and the labelled set. Parses each recorded answer with its own arm's
 * validator, runs the domain scorer, derives the first-look composer lines through the production path (no database), and builds the
 * verdict and the two reports. No network, no key, no gateway client.
 */
import {
  addComposerTallies,
  buildPrivateReport,
  buildPublicReport,
  composerCriterion,
  composerPrecision,
  composerVersusArmA,
  countVaryingPosts,
  decideVerdict,
  emptyComposerTally,
  matchEvents,
  missedTicketPrices,
  previousComposerPrecision,
  scoreComposerLines,
  scoreGate,
  secondCallCellView,
  tierDifferences,
  type ArmItems,
  type CardLine,
  type ComposerState,
  type ComposerTally,
  type GateArm,
  type GateCell,
  type GateCellView,
  type GateHistory,
  type GateRecording,
  type GateReport,
  type GateReportInput,
  type GateScore,
  type MemoryComparison,
  type ScorableEvent,
  type SecondCallArmReport,
  type TicketPriceItem,
  type TierItem,
  type VerdictResult,
} from '@festgrid/domain/extraction-eval';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import type { Schema } from 'ajv';
import { parseLikePipeline } from './extraction-eval-run.js';
import { deriveCardLines } from './gate-highlight.js';
import type { GateRunPost } from './extraction-replay-gate-run.js';

export interface ScoreInputs {
  posts: GateRunPost[];
  recording: GateRecording;
  /** The validators of the two arms (arm A's is the working-tree one; a candidate brings its own). */
  validators: Record<GateArm, Schema>;
  history: GateHistory;
  perPostSlack: number;
  identicalArms: boolean;
  sizeLine: string | null;
  memory: MemoryComparison | null;
  /** Why the gate must stop and ask, from the command layer (labels not frozen, stale posts, arm A not the last gate). */
  stopReasons: string[];
}

export interface ScoreResult {
  score: GateScore;
  verdict: VerdictResult;
  composer: { A: ComposerTally; B: ComposerTally };
  composerState: ComposerState;
  previousPrecision: number | null;
  reportInput: GateReportInput;
  publicReport: GateReport;
  privateReport: string;
}

const cellOf = (cells: GateCell[], postId: string, arm: GateArm, run: number): GateCell | undefined =>
  [...cells].reverse().find((c) => c.postId === postId && c.arm === arm && c.runIndex === run);

const prizeKindsOf = (event: ScorableEvent): string[] => ((event as { prizes?: Array<{ kind?: string }> }).prizes ?? []).flatMap((p) => (p.kind ? [p.kind] : []));
const performersOf = (events: ScorableEvent[]): string[] => events.flatMap((e) => (e.schedules ?? []).flatMap((s) => s.performers ?? []));
const tierLabelsOf = (event: GeminiEventPayload): string[] => ((event.eventTiers ?? []) as Array<{ label: string }>).map((t) => t.label);

/** One arm's second-call counts: what its cells recorded (requests sent, cap hits, 400s) and the fingerprints it ran with. */
function secondCallReport(recording: GateRecording, arm: GateArm, prints: { secondS: string; secondX: string }): SecondCallArmReport {
  const calls = recording.cells.filter((c) => c.arm === arm && c.secondCall !== undefined).map((c) => c.secondCall!);
  const total = (pick: (c: (typeof calls)[number]) => number): number => calls.reduce((n, c) => n + pick(c), 0);
  return { requests: total((c) => c.requests), capHits: total((c) => c.capHits ?? 0), rejections: total((c) => c.rejections ?? 0), secondS: prints.secondS, secondX: prints.secondX };
}

/** Scores a recording against its frozen set. Everything it reads is already on disk; it changes nothing. */
export function scoreRecording(input: ScoreInputs): ScoreResult {
  const { recording, posts } = input;
  const runs = recording.runsPlanned;
  const stageWrites = recording.stageWrites === 'on';
  // Story 11.39a: a declared second-call candidate is scored on the events after the second call, with the composer compared with arm A.
  const candidate = recording.secondCallCandidate;

  // 1. The gated criteria: every recorded answer parsed with its own arm's validator.
  const views = posts.map(({ post }) => ({
    label: post,
    cells: recording.cells
      .filter((c) => c.postId === post.postId)
      .map((c): GateCellView => {
        const view = ((): GateCellView => {
          if (c.outcome !== 'answered') return { arm: c.arm, runIndex: c.runIndex, outcome: c.outcome };
          const parsed = c.text === undefined ? undefined : parseLikePipeline(c.text, input.validators[c.arm]);
          return parsed === undefined ? { arm: c.arm, runIndex: c.runIndex, outcome: 'invalid' } : { arm: c.arm, runIndex: c.runIndex, outcome: 'answered', events: (parsed.events ?? []) as ScorableEvent[] };
        })();
        return candidate === undefined ? view : secondCallCellView(c, view);
      }),
  }));
  const score = scoreGate(views, runs, input.perPostSlack);

  // 2. First-look composer precision and the reported items, from run 1 of each arm.
  const composer: Record<GateArm, ComposerTally> = { A: emptyComposerTally(), B: emptyComposerTally() };
  const items: Record<GateArm, ArmItems> = {
    A: { ticketPrices: [], tiers: [], firstLookEvents: 0, withCoreEventName: 0, withActivityType: 0, performersVarying: 0, prizeKindsVarying: 0 },
    B: { ticketPrices: [], tiers: [], firstLookEvents: 0, withCoreEventName: 0, withActivityType: 0, performersVarying: 0, prizeKindsVarying: 0 },
  };
  for (const arm of ['A', 'B'] as const) {
    const performers: string[][][] = [];
    const prizeKinds: string[][][] = [];
    posts.forEach(({ post, gate }, index) => {
      const first = cellOf(recording.cells, post.postId, arm, 0);
      // The events the composer reads: the first-look answer after the production second call (tiers, names), else the answer as given.
      const mainEvents = first?.outcome === 'answered' ? ((views[index]!.cells.find((c) => c.arm === arm && c.runIndex === 0)?.events ?? []) as ScorableEvent[]) : [];
      const secondView = candidate === undefined ? undefined : views[index]!.cells.find((c) => c.arm === arm && c.runIndex === 0);
      // A candidate run reads the second call's events only through the same view the loss criteria use: an incomplete, capped or rejected cell feeds none.
      const finalEvents = candidate === undefined ? (first?.secondCall?.events ?? (mainEvents as unknown as GeminiEventPayload[])) : ((secondView?.outcome === 'answered' ? (secondView.events ?? []) : []) as unknown as GeminiEventPayload[]);
      const modelEvents = (first?.outcome === 'answered' ? finalEvents : []) as GeminiEventPayload[];
      const lines = deriveCardLines(modelEvents, { caption: post.caption, stageWrites });
      const { matches } = matchEvents(post.events, modelEvents as unknown as ScorableEvent[]);
      const byLabelled: Array<CardLine | null> = post.events.map((_, li) => {
        const m = matches.find((x) => x.labelled === li);
        return m === undefined ? null : lines[m.model]!;
      });
      composer[arm] = addComposerTallies(composer[arm], scoreComposerLines(gate.events.map((e) => e.highlight), byLabelled));
      // A card shown on a model event that matches no labelled event (an invented event) is a shown card that is wrong (owner, 2026-12-22).
      const matchedModel = new Set(matches.map((m) => m.model));
      const extraCards = lines.filter((line, li) => line !== null && !matchedModel.has(li)).length;
      composer[arm] = addComposerTallies(composer[arm], { labelled: 0, shown: extraCards, correctShown: 0 });

      const scorable = modelEvents as unknown as ScorableEvent[];
      const price: TicketPriceItem = missedTicketPrices(gate.events, post.events, scorable);
      const tiers: TierItem = tierDifferences(gate.events, post.events, modelEvents.map((e) => ({ ...(e as unknown as ScorableEvent), tierLabels: tierLabelsOf(e) })));
      items[arm].ticketPrices.push(price);
      items[arm].tiers.push(tiers);
      items[arm].firstLookEvents += modelEvents.length;
      items[arm].withCoreEventName += modelEvents.filter((e) => typeof e.coreEventName === 'string' && e.coreEventName !== '').length;
      items[arm].withActivityType += modelEvents.filter((e) => e.activityType != null).length;

      // Variance across the answered runs of the main call.
      const answered = views[index]!.cells.filter((c) => c.arm === arm && c.outcome === 'answered');
      performers.push(answered.map((c) => performersOf(c.events ?? [])));
      prizeKinds.push(answered.map((c) => (c.events ?? []).flatMap(prizeKindsOf)));
    });
    items[arm].performersVarying = countVaryingPosts(performers);
    items[arm].prizeKindsVarying = countVaryingPosts(prizeKinds);
  }

  // 3. The verdict.
  const previousPrecision = previousComposerPrecision(input.history);
  const composerState = candidate === undefined ? composerCriterion(composer.B, previousPrecision) : composerVersusArmA(composer.A, composer.B);
  const secondCallStops = recording.secondCallProblems.map((p) => `the production second or tier call differs from the record: ${p}`);
  const verdict = decideVerdict({ rehearsal: recording.rehearsal, runs, stopReasons: [...input.stopReasons, ...secondCallStops], score, composer: composerState, ...(candidate === undefined ? {} : { secondCallCandidate: true }) });

  const reportInput: GateReportInput = {
    rehearsal: recording.rehearsal,
    verdict,
    model: recording.model,
    armAId: recording.armAId,
    armBId: recording.armBId,
    promptHashA: recording.promptHashA,
    promptHashB: recording.promptHashB,
    sizeLine: input.sizeLine,
    stageWrites: recording.stageWrites,
    identicalArms: input.identicalArms,
    score,
    composer,
    composerState,
    previousPrecision,
    requests: recording.requests,
    items,
    memory: input.memory,
    secondCallProblems: recording.secondCallProblems,
    ...(candidate === undefined ? {} : { secondCall: { A: secondCallReport(recording, 'A', candidate.A), B: secondCallReport(recording, 'B', candidate.B) } }),
  };
  return {
    score,
    verdict,
    composer,
    composerState,
    previousPrecision,
    reportInput,
    publicReport: buildPublicReport(reportInput),
    privateReport: buildPrivateReport(reportInput, posts.map(({ post, gate }) => ({ postId: post.postId, ...(gate.postUrl ? { postUrl: gate.postUrl } : {}) }))),
  };
}

/** Arm B's first-look composer precision, as the history records it. */
export const composerHistoryEntry = (tally: ComposerTally): { shown: number; correct: number; precision: number | null } => ({ shown: tally.shown, correct: tally.correctShown, precision: composerPrecision(tally) });
