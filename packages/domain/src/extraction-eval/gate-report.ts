import { composerPrecision, composerRecall, wilsonInterval, type ComposerTally } from './gate-composer.js';
import type { TicketPriceItem, TierItem } from './gate-items.js';
import type { MemoryComparison } from './gate-memory.js';
import type { ComposerState, GateScore, VerdictResult } from './gate-score.js';

/*
 * Story 11.2 (AC 19): the public report (counts only, post numbers #1..#n, safe to attach to a pull request in this public repository) and
 * the private detailed report (post ids and, where the labeller wrote one, the post URL beside its index). The builders take no caption,
 * no account name and no event name: the public one cannot print what it never receives. Post ids and URLs enter only the private builder.
 */

/** What one arm's first-look answers show for the reported items (per post, in the set's order). */
export interface ArmItems {
  ticketPrices: TicketPriceItem[];
  tiers: TierItem[];
  /** First-look events, and how many carry a core event name and an activity type. */
  firstLookEvents: number;
  withCoreEventName: number;
  withActivityType: number;
  /** Posts whose performers (or prize kinds) differ between the answered runs of the main call. */
  performersVarying: number;
  prizeKindsVarying: number;
}

/** Story 11.39a: what one arm's second calls did (counts and fingerprints only). */
export interface SecondCallArmReport {
  /** Second-call requests sent (retries not included), summed over the cells of the arm. */
  requests: number;
  capHits: number;
  rejections: number;
  secondS: string;
  secondX: string;
}

export interface GateReportInput {
  rehearsal: boolean;
  verdict: VerdictResult;
  model: string;
  armAId: string;
  armBId: string;
  promptHashA: string;
  promptHashB: string;
  /** The `size not proven by a live call` line of arm B against arm A, or null. */
  sizeLine: string | null;
  stageWrites: 'on' | 'off';
  /** `--allow-identical-arms`: an A/A control run for noise. */
  identicalArms: boolean;
  score: GateScore;
  composer: { A: ComposerTally; B: ComposerTally };
  composerState: ComposerState;
  previousPrecision: number | null;
  requests: { total: number; perDay: Record<string, number> };
  items: { A: ArmItems; B: ArmItems };
  memory: MemoryComparison | null;
  /** Differences of the production second and tier calls from the record (empty: unchanged). */
  secondCallProblems: string[];
  /** Only for a declared second-call candidate (the key is absent otherwise, so every other report and the public JSON stay as they were). */
  secondCall?: { A: SecondCallArmReport; B: SecondCallArmReport };
}

const pct = (value: number | null): string => (value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`);
const interval = (t: ComposerTally): string => {
  const { low, high } = wilsonInterval(t.correctShown, t.shown);
  return `${pct(low)} to ${pct(high)}`;
};
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

function composerLines(label: string, t: ComposerTally): string {
  return `| ${label} | ${t.shown} | ${t.correctShown} | ${pct(composerPrecision(t))} (${interval(t)}) | ${pct(composerRecall(t))} of ${t.labelled} |`;
}

function itemLines(input: GateReportInput): string[] {
  const { A, B } = input.items;
  const missedB = sum(B.ticketPrices.map((p) => p.missed));
  const trigger =
    missedB >= 2
      ? `${missedB} image ticket prices missed by arm B: two or more trigger IDEA-261124-ofm.`
      : missedB === 1
        ? '1 image ticket price missed by arm B: reported and watched (one does not trigger IDEA-261124-ofm).'
        : 'No image ticket price missed by arm B. A price label on one product is not a ticket price.';
  const tierRow = (arm: string, items: ArmItems): string =>
    `| ${arm} | ${sum(items.tiers.map((t) => t.labelledEvents))} | ${sum(items.tiers.map((t) => t.eventsWithError))} | ${sum(items.tiers.map((t) => t.missing))} | ${sum(items.tiers.map((t) => t.extra))} |`;
  const factRow = (arm: string, items: ArmItems): string => `| ${arm} | ${items.firstLookEvents} | ${items.withCoreEventName} | ${items.withActivityType} |`;
  return [
    '## Reported items (not gated)',
    '',
    '### 1. Image ticket prices missed',
    '',
    `Arm A missed ${sum(A.ticketPrices.map((p) => p.missed))} of ${sum(A.ticketPrices.map((p) => p.labelled))}; arm B missed ${missedB} of ${sum(B.ticketPrices.map((p) => p.labelled))}. ${trigger}`,
    '',
    '### 2. Tier errors on multi-event posts',
    '',
    '| Arm | Events with tier labels | Events with an error | Missing tiers | Extra tiers |',
    '| --- | --- | --- | --- | --- |',
    tierRow('A', A),
    tierRow('B', B),
    '',
    '### 3. What the merged prompts still expose',
    '',
    '| Arm | First-look events | With a core event name | With an activity type |',
    '| --- | --- | --- | --- |',
    factRow('A', A),
    factRow('B', B),
    '',
    'The POC figures (88% pairs, 29 of 30 repeats) need repeated second calls and a series labelling that this tool does not run.',
    '',
    '### 4. Peak memory pair',
    '',
    input.memory === null
      ? 'No memory pair in this report (recordable with `--memory-label`, compared with `memory-compare`).'
      : `Ratio ${input.memory.ratio.toFixed(3)} against the limit ${input.memory.maxRatio.toFixed(2)}: ${input.memory.within ? 'within the limit' : 'OVER the limit'} (Node ${input.memory.node.with}, ${input.memory.platform.with}).`,
    '',
    '### Variance across the runs of the main call',
    '',
    `Posts whose performers differ between runs: arm A ${A.performersVarying}, arm B ${B.performersVarying}. Posts whose prize kinds differ between runs: arm A ${A.prizeKindsVarying}, arm B ${B.prizeKindsVarying}.`,
  ];
}

function secondCallLines(input: GateReportInput): string[] {
  const second = input.secondCall;
  if (second === undefined) return [];
  const row = (arm: string, r: SecondCallArmReport): string => `| ${arm} | ${r.requests} | ${r.capHits} | ${r.rejections} | ${r.secondS} | ${r.secondX} |`;
  return [
    '## Second call (declared second-call candidate)',
    '',
    'One shared main answer per post and run: both arms ran their second call on a copy of it, in every run. The lost runs above are judged on the events after the second call.',
    '',
    '| Arm | Second-call requests | Cap hits | Rejections (400) | secondS | secondX |',
    '| --- | --- | --- | --- | --- | --- |',
    row('A', second.A),
    row('B', second.B),
    '',
    `Requests in all, main and second calls, retries included: ${input.requests.total}.`,
    '',
  ];
}

function reportLines(input: GateReportInput, postHeading: (index: number) => string): string[] {
  const { score, verdict } = input;
  const stamp = input.rehearsal ? ['> REHEARSAL, not a gate. Nothing here may be used as a release result.', ''] : [];
  const rows = score.posts.map(
    (p, i) =>
      `| ${postHeading(i)} | ${p.A.lost} | ${p.B.lost} | ${p.A.capped} / ${p.B.capped} | ${p.A.rejected} / ${p.B.rejected} | ${p.A.answered} / ${p.B.answered} | ${p.A.unavailable} / ${p.B.unavailable} | ${p.A.invalid} / ${p.B.invalid} | ${p.worse ? 'worse' : 'ok'} |`,
  );
  return [
    '# Extraction replay gate report',
    '',
    ...stamp,
    `**Verdict: ${verdict.verdict}** (exit code ${verdict.exitCode}). ${verdict.note}.`,
    ...verdict.failures.map((f) => `- Failed: ${f}`),
    ...verdict.reasons.map((r) => `- Reason: ${r}`),
    ...input.secondCallProblems.map((p) => `- Second-call fingerprint: ${p}`),
    '',
    '## Setup',
    '',
    `- Model: ${input.model}`,
    `- Arm A: ${input.armAId}, prompt hash ${input.promptHashA}`,
    `- Arm B: ${input.armBId}, prompt hash ${input.promptHashB}${input.identicalArms ? ' (identical arms: an A/A control run for noise)' : ''}`,
    `- Posts: ${score.posts.length}; runs per post: ${score.runs}; per-post slack: ${score.perPostSlack}${score.perPostSlack === 0 ? '' : ' (not the A4 default of 0)'}`,
    '- Validation: arm A answers are validated with the working-tree schema, a superset of the released one when a candidate only adds enum values; each arm is scored with its own validator.',
    `- Stage switch: ${input.stageWrites}`,
    `- Schema size: ${input.sizeLine ?? 'not measured'}`,
    '',
    '## Lost runs, cap hits and rejections (gated)',
    '',
    '| Post | Lost A | Lost B | Cap hits A / B | Rejected A / B | Answered A / B | Unavailable A / B | Invalid A / B | B against A |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    `| Pooled | ${score.pooled.A.lost} | ${score.pooled.B.lost} | ${score.pooled.A.capped} / ${score.pooled.B.capped} | ${score.pooled.A.rejected} / ${score.pooled.B.rejected} | ${score.pooled.A.answered} / ${score.pooled.B.answered} | ${score.pooled.A.unavailable} / ${score.pooled.B.unavailable} | ${score.pooled.A.invalid} / ${score.pooled.B.invalid} | |`,
    '',
    `Events beyond the labelled count (reported, not gated): arm A ${score.pooled.A.extraEvents}, arm B ${score.pooled.B.extraEvents}.`,
    ...(score.sharedMainCaps
      ? ['', `Cut off (MAX_TOKENS) on the shared main answer: ${score.sharedMainCaps} run(s). The text is the same in both arms, so each is a lost run for both and none is held against arm B.`]
      : []),
    '',
    '## First-look composer (run 1 of each arm)',
    '',
    '| Arm | Cards shown | Correct | Precision (95% interval) | Recall |',
    '| --- | --- | --- | --- | --- |',
    composerLines('A', input.composer.A),
    composerLines('B', input.composer.B),
    '',
    input.secondCall === undefined
      ? `Criterion: ${input.composerState} (previous release precision ${pct(input.previousPrecision)}).`
      : `Criterion: ${input.composerState} (arm A precision ${pct(composerPrecision(input.composer.A))}, the same posts and runs).`,
    '',
    ...secondCallLines(input),
    ...itemLines(input),
    '',
    '## Requests',
    '',
    `Total ${input.requests.total}. Per Pacific day: ${Object.entries(input.requests.perDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, n]) => `${day} ${n}`)
      .join(', ')}.`,
    '',
  ];
}

export interface GateReport {
  markdown: string;
  json: unknown;
}

/** Counts only: post numbers `#1..#n`, never an id, caption, URL, account or event name. */
export function buildPublicReport(input: GateReportInput): GateReport {
  return { markdown: reportLines(input, (i) => `#${i + 1}`).join('\n'), json: { kind: 'extraction-replay-gate-report', ...input } };
}

export interface PostIdentity {
  postId: string;
  /** From `gate.json`, when the labeller wrote one. */
  postUrl?: string;
}

/** The private detailed report: the same report with each post's id and URL beside its index. Never committed, never attached. */
export function buildPrivateReport(input: GateReportInput, identities: readonly PostIdentity[]): string {
  const identityRows = identities.map((p, i) => `| #${i + 1} | ${p.postId} | ${p.postUrl ?? '(no URL written)'} |`);
  return [
    ...reportLines(input, (i) => `#${i + 1} ${identities[i]!.postId}`),
    '## Post identities (PRIVATE: never commit or attach this file)',
    '',
    '| Index | Post id | Post URL |',
    '| --- | --- | --- |',
    ...identityRows,
    '',
  ].join('\n');
}
