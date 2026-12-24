/*
 * Story 11.27 (AC 18): the taxonomy figures of an owner-run replay gate, computed afterwards from the gate's recording.
 * The Story 11.2 gate does not score types or categories (its labels carry none); the recording keeps every arm's raw answer text, so
 * the "reported, not gated" figures of the release (how the new values land on the new-kind posts, and false moves away from
 * COMPETITION, FAMILY_AND_KIDS and SCIENCE_AND_ENGINEERING) are counted here. Pure: no file, no network; the script in
 * apps/backend/scripts reads the files. Counts only: a post is its number `#n` (the same numbering as the gate's public report: the
 * frozen set's post ids sorted), never an id, caption, URL or event name.
 */

export type TaxonomyArm = 'A' | 'B';
export const TAXONOMY_ARMS: readonly TaxonomyArm[] = ['A', 'B'];

/** The new values this release adds, and the axis each one lives on. */
export const NEW_TAXONOMY_VALUES: ReadonlyArray<{ value: string; axis: 'types' | 'categories' }> = [
  { value: 'ACTIVITY', axis: 'types' },
  { value: 'PARENTING', axis: 'categories' },
  { value: 'NATURE_AND_ADVENTURE', axis: 'categories' },
];

/** The existing values whose losses are reported (false moves away from them). */
export const WATCHED_TAXONOMY_VALUES: ReadonlyArray<{ value: string; axis: 'types' | 'categories' }> = [
  { value: 'COMPETITION', axis: 'types' },
  { value: 'FAMILY_AND_KIDS', axis: 'categories' },
  { value: 'SCIENCE_AND_ENGINEERING', axis: 'categories' },
];

/** What the owner writes per post in the private `taxonomy-labels.json` (keyed by post id). */
export interface TaxonomyLabel {
  /** A tag for the kind of post: fun-run, mass-workout, hike, parenting, nature-walk, none (free text, counted nowhere by name). */
  kind: string;
  expectedTypes: string[];
  mustNotTypes: string[];
  expectedCategories: string[];
  mustNotCategories: string[];
}

export type TaxonomyLabels = Record<string, TaxonomyLabel>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const stringList = (v: unknown): string[] | undefined => (v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined);

/** Validates the labels file; names the source and the field, never quotes a value. */
export function parseTaxonomyLabels(raw: unknown, source: string): TaxonomyLabels {
  if (!isObject(raw)) throw new Error(`${source}: taxonomy labels must be a JSON object keyed by post id`);
  // No prototype: a post id such as `constructor` or `__proto__` is an ordinary key.
  const out = Object.create(null) as TaxonomyLabels;
  const problems: string[] = [];
  Object.entries(raw).forEach(([postId, entry], i) => {
    if (!isObject(entry) || typeof entry.kind !== 'string') {
      problems.push(`entry ${i + 1} needs a string kind`);
      return;
    }
    const fields = {
      expectedTypes: stringList(entry.expectedTypes),
      mustNotTypes: stringList(entry.mustNotTypes),
      expectedCategories: stringList(entry.expectedCategories),
      mustNotCategories: stringList(entry.mustNotCategories),
    };
    for (const [name, value] of Object.entries(fields)) if (value === undefined) problems.push(`entry ${i + 1}: ${name} must be a list of strings`);
    if (Object.values(fields).some((v) => v === undefined)) return;
    out[postId] = { kind: entry.kind, ...(fields as Omit<TaxonomyLabel, 'kind'>) };
  });
  if (problems.length > 0) throw new Error(`${source}: invalid taxonomy labels: ${problems.join('; ')}`);
  return out;
}

/** One recorded main-call cell as this scorer needs it. */
export interface TaxonomyCell {
  postId: string;
  arm: TaxonomyArm;
  runIndex: number;
  outcome: string;
  text?: string;
}

export interface TaxonomyRunEvent {
  types: string[];
  categories: string[];
}

/** The events of a recorded answer, read tolerantly (this scorer is not the validator): null when the text is not an event answer. */
export function readTaxonomyEvents(text: string | undefined): TaxonomyRunEvent[] | null {
  if (text === undefined) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.events)) return null;
  return parsed.events.filter(isObject).map((event) => ({
    types: Array.isArray(event.types) ? event.types.filter((t): t is string => typeof t === 'string') : [],
    categories: Array.isArray(event.categories) ? event.categories.filter((c): c is string => typeof c === 'string') : [],
  }));
}

const carries = (events: TaxonomyRunEvent[], value: string, axis: 'types' | 'categories'): boolean => events.some((e) => e[axis].includes(value));
const expects = (label: TaxonomyLabel, value: string, axis: 'types' | 'categories'): boolean =>
  (axis === 'types' ? label.expectedTypes : label.expectedCategories).includes(value);
const forbids = (label: TaxonomyLabel, value: string, axis: 'types' | 'categories'): boolean =>
  (axis === 'types' ? label.mustNotTypes : label.mustNotCategories).includes(value);

export interface NewValueArmCounts {
  /** Runs answered on the posts labelled with the value. */
  answeredRuns: number;
  /** Of those, runs where at least one event carries the value. */
  hitRuns: number;
  /** answeredRuns minus hitRuns. */
  missRuns: number;
  /** Post numbers (`#n`) of labelled posts with at least one missed run. */
  postsWithMisses: number[];
  /** Runs, on posts that list the value as must-not-include, that carry it anyway. */
  forbiddenRuns: number;
  /** Runs, on posts neither labelled with it nor forbidding it, that carry it (reported only: the value may be right). */
  unlabelledRuns: number;
}

export interface NewValueReport {
  value: string;
  /** Post numbers of the posts whose label expects the value. */
  labelledPosts: number[];
  /** Post numbers by kind tag of those posts. */
  kindCounts: Record<string, number>;
  A: NewValueArmCounts;
  B: NewValueArmCounts;
}

export interface WatchedArmCounts {
  answeredRuns: number;
  /** Runs where no event carries the watched value. */
  lostRuns: number;
  /** Of the lost runs, runs that carry one of the new values (a move TO a new value). */
  lostToNewValueRuns: number;
  postsWithLosses: number[];
}

export interface WatchedValueReport {
  value: string;
  /** Posts that expect the value and expect none of the new values. */
  posts: number[];
  A: WatchedArmCounts;
  B: WatchedArmCounts;
}

export interface UnreadableCounts {
  /** Answered runs whose text is not a readable event answer: counted in no figure. */
  runs: number;
  posts: number[];
}

export interface TaxonomyReport {
  postsInSet: number;
  postsLabelled: number;
  /** Post numbers of the set that are absent from the labels file (not scored). */
  postsWithoutLabels: number[];
  /** Positions (1-based, file order) of label entries whose post id is not in the set. Positions only: never an id. */
  unmatchedLabelEntries: number[];
  unreadable: Record<TaxonomyArm, UnreadableCounts>;
  newValues: NewValueReport[];
  watched: WatchedValueReport[];
}

const emptyNew = (): NewValueArmCounts => ({ answeredRuns: 0, hitRuns: 0, missRuns: 0, postsWithMisses: [], forbiddenRuns: 0, unlabelledRuns: 0 });
const emptyWatched = (): WatchedArmCounts => ({ answeredRuns: 0, lostRuns: 0, lostToNewValueRuns: 0, postsWithLosses: [] });

/**
 * Counts the taxonomy figures of one recording. `setPostIds` is the frozen gate set: posts are numbered `#1..#n` over it, sorted, as the
 * gate numbers them, so a post with no recorded cell does not shift the others. Only `answered` cells with a readable events list count
 * as runs; the unreadable ones are counted apart.
 */
export function scoreTaxonomy(cells: readonly TaxonomyCell[], labels: TaxonomyLabels, setPostIds: readonly string[]): TaxonomyReport {
  const postIds = [...setPostIds].sort();
  const numberOf = new Map(postIds.map((id, i) => [id, i + 1]));
  const labelOf = (id: string): TaxonomyLabel | undefined => (Object.hasOwn(labels, id) ? labels[id] : undefined);
  const unreadable: Record<TaxonomyArm, UnreadableCounts> = { A: { runs: 0, posts: [] }, B: { runs: 0, posts: [] } };
  const answered = cells.flatMap((cell) => {
    const postNumber = numberOf.get(cell.postId);
    if (postNumber === undefined) throw new Error('the recording holds a post that is not in the frozen set');
    if (cell.outcome !== 'answered') return [];
    const events = readTaxonomyEvents(cell.text);
    if (events === null) {
      unreadable[cell.arm].runs += 1;
      if (!unreadable[cell.arm].posts.includes(postNumber)) unreadable[cell.arm].posts.push(postNumber);
      return [];
    }
    return [{ postNumber, arm: cell.arm, events, label: labelOf(cell.postId) }];
  });

  const newValues: NewValueReport[] = NEW_TAXONOMY_VALUES.map(({ value, axis }) => {
    const report: NewValueReport = { value, labelledPosts: [], kindCounts: {}, A: emptyNew(), B: emptyNew() };
    for (const id of postIds) {
      const label = labelOf(id);
      if (label !== undefined && expects(label, value, axis)) {
        report.labelledPosts.push(numberOf.get(id)!);
        report.kindCounts[label.kind] = (report.kindCounts[label.kind] ?? 0) + 1;
      }
    }
    for (const run of answered) {
      if (run.label === undefined) continue;
      const counts = report[run.arm];
      const has = carries(run.events, value, axis);
      if (expects(run.label, value, axis)) {
        counts.answeredRuns += 1;
        if (has) counts.hitRuns += 1;
        else {
          counts.missRuns += 1;
          if (!counts.postsWithMisses.includes(run.postNumber)) counts.postsWithMisses.push(run.postNumber);
        }
      } else if (has) {
        if (forbids(run.label, value, axis)) counts.forbiddenRuns += 1;
        else counts.unlabelledRuns += 1;
      }
    }
    return report;
  });

  const watched: WatchedValueReport[] = WATCHED_TAXONOMY_VALUES.map(({ value, axis }) => {
    const report: WatchedValueReport = { value, posts: [], A: emptyWatched(), B: emptyWatched() };
    const qualifies = (label: TaxonomyLabel | undefined): label is TaxonomyLabel =>
      label !== undefined && expects(label, value, axis) && !NEW_TAXONOMY_VALUES.some((n) => expects(label, n.value, n.axis));
    for (const id of postIds) if (qualifies(labelOf(id))) report.posts.push(numberOf.get(id)!);
    for (const run of answered) {
      if (!qualifies(run.label)) continue;
      const counts = report[run.arm];
      counts.answeredRuns += 1;
      if (!carries(run.events, value, axis)) {
        counts.lostRuns += 1;
        if (NEW_TAXONOMY_VALUES.some((n) => carries(run.events, n.value, n.axis))) counts.lostToNewValueRuns += 1;
        if (!counts.postsWithLosses.includes(run.postNumber)) counts.postsWithLosses.push(run.postNumber);
      }
    }
    return report;
  });

  const withoutLabels = postIds.filter((id) => labelOf(id) === undefined).map((id) => numberOf.get(id)!);
  for (const report of [...newValues, ...watched]) {
    for (const arm of TAXONOMY_ARMS) {
      const counts = report[arm];
      if ('postsWithMisses' in counts) counts.postsWithMisses.sort((a, b) => a - b);
      else counts.postsWithLosses.sort((a, b) => a - b);
    }
  }
  for (const arm of TAXONOMY_ARMS) unreadable[arm].posts.sort((a, b) => a - b);
  const unmatchedLabelEntries = Object.keys(labels).flatMap((id, i) => (numberOf.has(id) ? [] : [i + 1]));
  return { postsInSet: postIds.length, postsLabelled: postIds.length - withoutLabels.length, postsWithoutLabels: withoutLabels, unmatchedLabelEntries, unreadable, newValues, watched };
}

/** The report as plain text lines: counts and `#n` only. */
export function formatTaxonomyReport(report: TaxonomyReport): string[] {
  const list = (numbers: number[]): string => (numbers.length === 0 ? 'none' : numbers.map((n) => `#${n}`).join(', '));
  const lines = [
    '# Taxonomy figures of the gate run (reported, not gated)',
    '',
    `Posts in the set: ${report.postsInSet}; labelled: ${report.postsLabelled}; without labels (not scored): ${list(report.postsWithoutLabels)}.`,
    `Label entries that match no post of the set: ${report.unmatchedLabelEntries.length === 0 ? 'none' : `${report.unmatchedLabelEntries.length} (entries ${report.unmatchedLabelEntries.join(', ')} of the labels file)`}.`,
    ...TAXONOMY_ARMS.map((arm) => `Arm ${arm}: unreadable answered runs (counted nowhere below): ${report.unreadable[arm].runs} (posts ${list(report.unreadable[arm].posts)}).`),
    '',
    '## New values on the labelled posts',
  ];
  for (const v of report.newValues) {
    const kinds = Object.entries(v.kindCounts).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${k} ${n}`).join(', ');
    lines.push('', `### ${v.value}`, `Labelled posts: ${v.labelledPosts.length} (${list(v.labelledPosts)})${kinds === '' ? '' : `; kinds: ${kinds}`}.`);
    for (const arm of TAXONOMY_ARMS) {
      const c = v[arm];
      lines.push(
        `- Arm ${arm}: runs ${c.answeredRuns}, carry it ${c.hitRuns}, misses ${c.missRuns} (posts ${list(c.postsWithMisses)}); on posts that forbid it ${c.forbiddenRuns}; on other posts ${c.unlabelledRuns}.`,
      );
    }
  }
  lines.push('', '## False moves away from the existing values (posts labelled with the value and with no new value)');
  for (const w of report.watched) {
    lines.push('', `### ${w.value}`, `Posts: ${w.posts.length} (${list(w.posts)}).`);
    for (const arm of TAXONOMY_ARMS) {
      const c = w[arm];
      lines.push(`- Arm ${arm}: runs ${c.answeredRuns}, lost it ${c.lostRuns} (of which to a new value ${c.lostToNewValueRuns}; posts ${list(c.postsWithLosses)}).`);
    }
  }
  lines.push('');
  return lines;
}
