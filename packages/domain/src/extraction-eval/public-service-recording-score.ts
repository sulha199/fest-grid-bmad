/*
 * Story 11.39 (AC 10, owner answer 2026-12-27): the Public Service figures of an owner-run replay gate, computed afterwards from the gate's
 * recording. The Story 11.2 gate does not score types; its recording keeps each recorded run's second-call events with their `types`, so a
 * post counts as FLAGGED in a run when any event of that run's second-call events carries `PUBLIC_SERVICE` (the code adds it from the
 * `publicService` answer). Pure: no file, no network; the script in apps/backend/scripts reads the files. Counts only: a post is its
 * number `#n` (the gate's own numbering: the frozen set's post ids sorted), never an id, caption, URL or event name.
 *
 * The gated reading (gate A-3, owner 2026-12-27): per post, by STRICT MAJORITY of the answered runs (six runs: at least four). "Flagged in
 * any run", the per-run counts and the split by set (old, fresh) are reported, not gated. The Story 11.38 limits are printed beside the
 * figures; the owner decides.
 */

export type PublicServiceArm = 'A' | 'B';
export const PUBLIC_SERVICE_ARMS: readonly PublicServiceArm[] = ['A', 'B'];
export const PUBLIC_SERVICE_TYPE = 'PUBLIC_SERVICE';

/** The minimums of Story 11.38 for a verdict. */
export const PUBLIC_SERVICE_MIN_POSITIVES = 10;
export const PUBLIC_SERVICE_MIN_CONTROLS = 10;
export const PUBLIC_SERVICE_MIN_HARD_NEGATIVES = 5;
/** The pass limits of Story 11.38 and AC 13 (percent). */
export const PUBLIC_SERVICE_RECALL_PERCENT = 80;
export const PUBLIC_SERVICE_CONTROL_FP_PERCENT = 10;
export const PUBLIC_SERVICE_HARD_FP_PERCENT = 20;

export type PublicServiceLabelValue = 'PUBLIC_SERVICE' | 'NOT' | 'UNSURE';
export type PublicServiceGroup = 'control' | 'candidate';
export type PublicServiceSet = 'old' | 'fresh';

/** What the owner writes per post in the private `public-service-labels.json` (keyed by post id). */
export interface PublicServiceLabel {
  label: PublicServiceLabelValue;
  group: PublicServiceGroup;
  set: PublicServiceSet;
}

export type PublicServiceLabels = Record<string, PublicServiceLabel>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const LABELS: readonly string[] = ['PUBLIC_SERVICE', 'NOT', 'UNSURE'];
const GROUPS: readonly string[] = ['control', 'candidate'];
const SETS: readonly string[] = ['old', 'fresh'];

/** Validates the labels file; names the source and the entry position, never quotes a value or an id. */
export function parsePublicServiceLabels(raw: unknown, source: string): PublicServiceLabels {
  if (!isObject(raw)) throw new Error(`${source}: public-service labels must be a JSON object keyed by post id`);
  // No prototype: a post id such as `constructor` or `__proto__` is an ordinary key.
  const out = Object.create(null) as PublicServiceLabels;
  const problems: string[] = [];
  Object.entries(raw).forEach(([postId, entry], i) => {
    if (!isObject(entry)) {
      problems.push(`entry ${i + 1} must be an object`);
      return;
    }
    const { label, group, set } = entry;
    if (typeof label !== 'string' || !LABELS.includes(label)) problems.push(`entry ${i + 1}: label must be PUBLIC_SERVICE, NOT or UNSURE`);
    if (typeof group !== 'string' || !GROUPS.includes(group)) problems.push(`entry ${i + 1}: group must be control or candidate`);
    if (typeof set !== 'string' || !SETS.includes(set)) problems.push(`entry ${i + 1}: set must be old or fresh`);
    if (label === 'PUBLIC_SERVICE' && group === 'control') problems.push(`entry ${i + 1}: a control cannot be labelled PUBLIC_SERVICE`);
    out[postId] = { label, group, set } as PublicServiceLabel;
  });
  if (problems.length > 0) throw new Error(`${source}: invalid public-service labels: ${problems.join('; ')}`);
  return out;
}

/** One recorded gate cell as this scorer needs it: the main-call outcome and, when the gate kept it, the second call's events. */
export interface PublicServiceCell {
  postId: string;
  arm: PublicServiceArm;
  runIndex: number;
  outcome: string;
  secondCall?: { arm: 'S' | 'X' | null; incomplete: boolean; events: ReadonlyArray<{ types?: readonly string[] }> };
}

export type PublicServiceKind = 'positives' | 'controls' | 'hardNegatives' | 'unsure';
export const PUBLIC_SERVICE_KINDS: readonly PublicServiceKind[] = ['positives', 'controls', 'hardNegatives', 'unsure'];
export type PublicServiceScope = 'old' | 'fresh' | 'both';
export const PUBLIC_SERVICE_SCOPES: readonly PublicServiceScope[] = ['old', 'fresh', 'both'];

function kindOf(label: PublicServiceLabel): PublicServiceKind {
  if (label.label === 'UNSURE') return 'unsure';
  if (label.label === 'PUBLIC_SERVICE') return 'positives';
  return label.group === 'control' ? 'controls' : 'hardNegatives';
}

export interface PublicServiceKindCounts {
  /** Labelled posts of this kind in the scope. */
  posts: number;
  /** Of them, posts with no usable answered run at all (counted as not flagged). */
  withoutAnswer: number[];
  /** Of them, posts with fewer usable runs than a strict majority of the planned runs needs (no run included): their reading can still change. */
  belowFloor: number[];
  /** Posts flagged by a strict majority of their answered runs (the gated figure). */
  majorityFlagged: number[];
  /** Posts flagged in at least one run (reported). */
  anyFlagged: number[];
  /** Usable answered runs on these posts, and the runs among them that flag (reported). */
  runs: number;
  flaggedRuns: number;
}

export type PublicServiceArmFigures = Record<PublicServiceScope, Record<PublicServiceKind, PublicServiceKindCounts>>;

export interface PublicServiceReport {
  postsInSet: number;
  postsLabelled: number;
  /** Post numbers of the set that are absent from the labels file (not scored). */
  postsWithoutLabels: number[];
  /** Positions (1-based, file order) of label entries whose post id is not in the set. Positions only: never an id. */
  unmatchedLabelEntries: number[];
  /** Post numbers of labelled posts with no recorded cell at all. */
  labelledPostsWithoutRecording: number[];
  /** Answered main-call cells with no usable second call (missing, incomplete or no arm): counted in no figure. */
  unreadableRuns: Record<PublicServiceArm, number>;
  /** Labelled posts per kind and scope (the same for both arms). */
  labelled: Record<PublicServiceScope, Record<PublicServiceKind, number>>;
  /** The minimums of Story 11.38 that the labels do not meet, over both sets (empty: enough). */
  insufficient: string[];
  /** Runs of arm A, on any post, that carry the type: it must be zero (the old second call cannot return it). */
  armAFlaggedRuns: number;
  /** The runs the gate planned per post and arm (the recording's `runsPlanned`). */
  runsPlanned: number;
  /** The fewest usable runs a post may have for its majority to be read: a strict majority of the planned runs (six planned: four). */
  minUsableRuns: number;
  /** Per arm: post numbers of labelled posts with some but fewer usable runs than planned (reported). */
  postsWithFewerRuns: Record<PublicServiceArm, number[]>;
  arms: Record<PublicServiceArm, PublicServiceArmFigures>;
}

const emptyKind = (): PublicServiceKindCounts => ({ posts: 0, withoutAnswer: [], belowFloor: [], majorityFlagged: [], anyFlagged: [], runs: 0, flaggedRuns: 0 });
const emptyFigures = (): PublicServiceArmFigures => {
  const scope = () => ({ positives: emptyKind(), controls: emptyKind(), hardNegatives: emptyKind(), unsure: emptyKind() });
  return { old: scope(), fresh: scope(), both: scope() };
};

const flags = (events: ReadonlyArray<{ types?: readonly string[] }>): boolean => events.some((event) => event.types?.includes(PUBLIC_SERVICE_TYPE) === true);

/**
 * Counts the figures of one recording. `setPostIds` is the frozen gate set: posts are numbered `#1..#n` over it, sorted, as the gate numbers
 * them. Only `answered` cells with a complete second call count as runs; the other answered cells are counted apart. A complete second call
 * with no arm and no events (the main answer found no event, so no second call was made) is a usable run that does not flag (owner 2026-12-28).
 * `runsPlanned` is the recording's own figure; a post with fewer usable runs than a strict majority of it needs blocks the limit (owner 2026-12-27).
 */
export function scorePublicService(cells: readonly PublicServiceCell[], labels: PublicServiceLabels, setPostIds: readonly string[], runsPlanned: number): PublicServiceReport {
  if (!Number.isInteger(runsPlanned) || runsPlanned < 1) throw new Error('the planned number of runs must be a whole number of at least 1');
  const minUsableRuns = Math.floor(runsPlanned / 2) + 1;
  const postIds = [...setPostIds].sort();
  const numberOf = new Map(postIds.map((id, i) => [id, i + 1]));
  const labelOf = (id: string): PublicServiceLabel | undefined => (Object.hasOwn(labels, id) ? labels[id] : undefined);
  const unreadableRuns: Record<PublicServiceArm, number> = { A: 0, B: 0 };
  let armAFlaggedRuns = 0;
  // arm -> post id -> the runs (true = flagged)
  const runsOf: Record<PublicServiceArm, Map<string, boolean[]>> = { A: new Map(), B: new Map() };
  const seen = new Set<string>();
  const cellKeys = new Set<string>();
  for (const cell of cells) {
    if (!numberOf.has(cell.postId)) throw new Error('the recording holds a post that is not in the frozen set');
    // A repeated cell (same post, arm and run) would count one run twice and could tip the strict majority: refuse, naming no id.
    const cellKey = JSON.stringify([cell.postId, cell.arm, cell.runIndex]);
    if (cellKeys.has(cellKey)) throw new Error(`the recording holds a repeated cell (same post, arm and run) for post #${numberOf.get(cell.postId)}`);
    cellKeys.add(cellKey);
    seen.add(cell.postId);
    if (cell.outcome !== 'answered') continue;
    const second = cell.secondCall;
    if (second === undefined || second.incomplete || (second.arm === null && second.events.length > 0)) {
      unreadableRuns[cell.arm] += 1;
      continue;
    }
    const flagged = flags(second.events);
    if (cell.arm === 'A' && flagged) armAFlaggedRuns += 1;
    runsOf[cell.arm].set(cell.postId, [...(runsOf[cell.arm].get(cell.postId) ?? []), flagged]);
  }

  const arms: Record<PublicServiceArm, PublicServiceArmFigures> = { A: emptyFigures(), B: emptyFigures() };
  const labelled: PublicServiceReport['labelled'] = {
    old: { positives: 0, controls: 0, hardNegatives: 0, unsure: 0 },
    fresh: { positives: 0, controls: 0, hardNegatives: 0, unsure: 0 },
    both: { positives: 0, controls: 0, hardNegatives: 0, unsure: 0 },
  };
  for (const id of postIds) {
    const label = labelOf(id);
    if (label === undefined) continue;
    const kind = kindOf(label);
    const number = numberOf.get(id)!;
    for (const scope of PUBLIC_SERVICE_SCOPES) {
      if (scope !== 'both' && scope !== label.set) continue;
      labelled[scope][kind] += 1;
      for (const arm of PUBLIC_SERVICE_ARMS) {
        const counts = arms[arm][scope][kind];
        const runs = runsOf[arm].get(id) ?? [];
        const flaggedRuns = runs.filter(Boolean).length;
        counts.posts += 1;
        counts.runs += runs.length;
        counts.flaggedRuns += flaggedRuns;
        if (runs.length === 0) counts.withoutAnswer.push(number);
        if (runs.length < minUsableRuns) counts.belowFloor.push(number);
        if (flaggedRuns * 2 > runs.length) counts.majorityFlagged.push(number);
        if (flaggedRuns > 0) counts.anyFlagged.push(number);
      }
    }
  }

  const insufficient: string[] = [];
  if (labelled.both.positives < PUBLIC_SERVICE_MIN_POSITIVES) insufficient.push(`positives ${labelled.both.positives} of at least ${PUBLIC_SERVICE_MIN_POSITIVES}`);
  if (labelled.both.controls < PUBLIC_SERVICE_MIN_CONTROLS) insufficient.push(`controls ${labelled.both.controls} of at least ${PUBLIC_SERVICE_MIN_CONTROLS}`);
  if (labelled.both.hardNegatives < PUBLIC_SERVICE_MIN_HARD_NEGATIVES) insufficient.push(`hard negatives ${labelled.both.hardNegatives} of at least ${PUBLIC_SERVICE_MIN_HARD_NEGATIVES}`);

  const withoutLabels = postIds.filter((id) => labelOf(id) === undefined);
  const fewerRuns = (arm: PublicServiceArm): number[] =>
    postIds.filter((id) => labelOf(id) !== undefined && (runsOf[arm].get(id)?.length ?? 0) > 0 && runsOf[arm].get(id)!.length < runsPlanned).map((id) => numberOf.get(id)!);
  return {
    runsPlanned,
    minUsableRuns,
    postsWithFewerRuns: { A: fewerRuns('A'), B: fewerRuns('B') },
    postsInSet: postIds.length,
    postsLabelled: postIds.length - withoutLabels.length,
    postsWithoutLabels: withoutLabels.map((id) => numberOf.get(id)!),
    unmatchedLabelEntries: Object.keys(labels).flatMap((id, i) => (numberOf.has(id) ? [] : [i + 1])),
    labelledPostsWithoutRecording: postIds.filter((id) => labelOf(id) !== undefined && !seen.has(id)).map((id) => numberOf.get(id)!),
    unreadableRuns,
    labelled,
    insufficient,
    armAFlaggedRuns,
    arms,
  };
}

const list = (numbers: readonly number[]): string => (numbers.length === 0 ? 'none' : numbers.map((n) => `#${n}`).join(', '));
const percent = (part: number, whole: number): string => (whole === 0 ? 'n/a' : `${((100 * part) / whole).toFixed(1)}%`);

export type PublicServiceReading = 'within' | 'outside' | 'insufficient' | 'none';

/**
 * The three limits of AC 13 for one arm and scope. A post below the run floor (no usable run included) may still change its reading, so it
 * counts as "could go either way": a limit is read `within` or `outside` only when it holds whichever way those posts end (owner 2026-12-28);
 * otherwise `insufficient`. `none`: no labelled post of the kind. With no post below the floor this is the plain strict-majority reading.
 */
export function publicServiceLimitReadings(figures: PublicServiceArmFigures[PublicServiceScope]): { recall: PublicServiceReading; controls: PublicServiceReading; hardNegatives: PublicServiceReading } {
  const read = (counts: PublicServiceKindCounts, recall: boolean, percent: number): PublicServiceReading => {
    if (counts.posts === 0) return 'none';
    const sure = counts.majorityFlagged.filter((n) => !counts.belowFloor.includes(n)).length;
    const most = sure + counts.belowFloor.length;
    if (recall) {
      if (sure * 100 >= percent * counts.posts) return 'within';
      return most * 100 < percent * counts.posts ? 'outside' : 'insufficient';
    }
    if (most * 100 <= percent * counts.posts) return 'within';
    return sure * 100 > percent * counts.posts ? 'outside' : 'insufficient';
  };
  return {
    recall: read(figures.positives, true, PUBLIC_SERVICE_RECALL_PERCENT),
    controls: read(figures.controls, false, PUBLIC_SERVICE_CONTROL_FP_PERCENT),
    hardNegatives: read(figures.hardNegatives, false, PUBLIC_SERVICE_HARD_FP_PERCENT),
  };
}

/** The report as plain text lines: counts and `#n` only. */
export function formatPublicServiceReport(report: PublicServiceReport): string[] {
  const lines = [
    '# Public Service figures of the gate run',
    '',
    `Posts in the set: ${report.postsInSet}; labelled: ${report.postsLabelled}; without labels (not scored): ${list(report.postsWithoutLabels)}.`,
    `Label entries that match no post of the set: ${report.unmatchedLabelEntries.length === 0 ? 'none' : `${report.unmatchedLabelEntries.length} (entries ${report.unmatchedLabelEntries.join(', ')} of the labels file)`}.`,
    `Labelled posts with no recorded cell: ${list(report.labelledPostsWithoutRecording)}.`,
    ...PUBLIC_SERVICE_ARMS.map((arm) => `Arm ${arm}: answered runs with no usable second call (counted nowhere below): ${report.unreadableRuns[arm]}.`),
    ...PUBLIC_SERVICE_ARMS.map((arm) => `Arm ${arm}: labelled posts with fewer usable runs than the ${report.runsPlanned} planned (their majority rests on fewer runs): ${list(report.postsWithFewerRuns[arm])}.`),
  ];
  if (report.insufficient.length > 0) lines.push('', `INSUFFICIENT LABELS: ${report.insufficient.join('; ')} (both sets together). No verdict can be read from these figures.`);
  if (report.armAFlaggedRuns > 0) {
    lines.push('', `ALARM: arm A carries ${PUBLIC_SERVICE_TYPE} in ${report.armAFlaggedRuns} run(s). The old second call cannot return it and the main call does not offer it: the main prompt may offer the type. Stop and ask.`);
  }
  lines.push('', `Gated reading: per post, by strict majority of the answered runs (six runs: at least four). Limits: recall at least ${PUBLIC_SERVICE_RECALL_PERCENT}% of the labelled positives, false positives at most ${PUBLIC_SERVICE_CONTROL_FP_PERCENT}% of the controls and at most ${PUBLIC_SERVICE_HARD_FP_PERCENT}% of the hard negatives. "Flagged in any run", the per-run counts and the old/fresh split are reported only.`);
  const names: Record<PublicServiceKind, string> = { positives: 'positives', controls: 'controls', hardNegatives: 'hard negatives', unsure: 'UNSURE (counted apart, never in a limit)' };
  for (const arm of PUBLIC_SERVICE_ARMS) {
    for (const scope of PUBLIC_SERVICE_SCOPES) {
      const figures = report.arms[arm][scope];
      lines.push('', `## Arm ${arm}, ${scope === 'both' ? 'both sets' : `${scope} set`}`);
      for (const kind of PUBLIC_SERVICE_KINDS) {
        const c = figures[kind];
        const what = kind === 'positives' ? 'detected' : 'flagged';
        lines.push(
          `- ${names[kind]}: ${c.posts} post(s); ${what} by majority ${c.majorityFlagged.length} (${percent(c.majorityFlagged.length, c.posts)}; ${list(c.majorityFlagged)}); in any run ${c.anyFlagged.length}; runs ${c.flaggedRuns} of ${c.runs}; no answered run: ${list(c.withoutAnswer)}.`,
        );
      }
      if (report.insufficient.length > 0) {
        lines.push('- limits: no verdict (labels insufficient).');
        continue;
      }
      // A post with fewer usable runs than a strict majority of the planned runs needs (no run at all included) may still change: the limit reads
      // INSUFFICIENT unless it holds either way, and a limit that holds either way keeps its verdict and names those posts.
      const limits = publicServiceLimitReadings(figures);
      const shown = (reading: PublicServiceReading, kind: PublicServiceKind): string => {
        const blocked = figures[kind].belowFloor.length;
        const note = `${blocked} post(s) with fewer than ${report.minUsableRuns} usable run(s)`;
        if (reading === 'none') return 'no labelled posts';
        if (reading === 'insufficient') return `INSUFFICIENT (${note})`;
        return `${reading === 'within' ? 'within the limit' : 'OUTSIDE the limit'}${blocked > 0 ? ` (${note})` : ''}`;
      };
      lines.push(`- limits: recall ${shown(limits.recall, 'positives')}; controls ${shown(limits.controls, 'controls')}; hard negatives ${shown(limits.hardNegatives, 'hardNegatives')}.`);
    }
  }
  lines.push('');
  return lines;
}
