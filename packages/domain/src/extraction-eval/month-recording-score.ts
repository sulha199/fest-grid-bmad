/*
 * Story 11.34 (AC 9, 10): the month-only figures of an owner-run replay gate, computed afterwards from the gate's recording.
 * The Story 11.2 gate does not score precision (its labels carry none) and is not edited; the recording keeps every arm's raw answer text,
 * so the gated figure ("no item labelled with an exact day comes back as `month` in a majority of runs") and the reported figures are
 * counted here. The gated figure and the "month-only returned as month" figure count `datePrecision` as the MODEL returned it (raw answer,
 * owner decision 2026-12-25: the code's rescue of a row must not hide a model that mislabels days); the figure after the code is reported beside it. Pure: no file, no network; the script in apps/backend/scripts reads the files. Counts only: a post is its number `#n`
 * (the gate's own numbering over the frozen set's sorted post ids), an item is its position in the post's label list; never an id,
 * caption, URL or event name.
 *
 * It runs `applyMonthPrecision` (the production domain function) over each answered run's parsed events, so the after-code figure and the
 * drop and keep counts are what the code would have stored. Items are matched to model events with the eval's own matcher (`matchEvents`) over the
 * model's RAW events (before the code moved a `month` row to the first of its month, which would break a name-plus-date pairing); the after-code row is
 * read at the same index. A figure is per EVENT: an event with a day row and a `month` row (a registration window) counts as `month` for its item.
 * A labelled item that matched no model event in a run is counted apart (`unmatchedRuns`), so a 0 on the gated line can be told from "nothing matched".
 */
import { applyMonthPrecision, type MonthPrecisionCounts } from '../events/apply-month-precision.js';
import type { GeminiEventPayload, GeminiSchedulePayload } from '../events/types.js';
import { matchEvents } from './match-events.js';

export type MonthArm = 'A' | 'B';
export const MONTH_ARMS: readonly MonthArm[] = ['A', 'B'];

export const MONTH_ITEM_KINDS = ['exact-day', 'month-only', 'recurring-daily-weekly', 'other'] as const;
export type MonthItemKind = (typeof MONTH_ITEM_KINDS)[number];

/** One labelled item of a post, as the owner writes it in the private `month-labels.json`. */
export interface MonthLabelItem {
  /** The event's name as the eval's matcher compares it (private; never printed). */
  name: string;
  kind: MonthItemKind;
  /** Optional `YYYY-MM-DD`, helps the matcher pair two items of one name (private; never printed). */
  startDate?: string;
}

/** Keyed by post id; a prototype-free map (a post id such as `constructor` is an ordinary key). */
export type MonthLabels = Record<string, MonthLabelItem[]>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates the labels file; names the source and the position, never quotes a value. */
export function parseMonthLabels(raw: unknown, source: string): MonthLabels {
  if (!isObject(raw)) throw new Error(`${source}: month labels must be a JSON object keyed by post id`);
  const out = Object.create(null) as MonthLabels;
  const problems: string[] = [];
  Object.entries(raw).forEach(([postId, list], i) => {
    if (!Array.isArray(list)) {
      problems.push(`entry ${i + 1} must be a list of items`);
      return;
    }
    const items: MonthLabelItem[] = [];
    list.forEach((item: unknown, j) => {
      if (!isObject(item) || typeof item.name !== 'string' || item.name.trim() === '' || !MONTH_ITEM_KINDS.includes(item.kind as MonthItemKind)) {
        problems.push(`entry ${i + 1}, item ${j + 1} needs a name and a kind of ${MONTH_ITEM_KINDS.join(', ')}`);
      } else if (item.startDate !== undefined && typeof item.startDate !== 'string') {
        problems.push(`entry ${i + 1}, item ${j + 1}: startDate must be a string`);
      } else {
        items.push({ name: item.name, kind: item.kind as MonthItemKind, ...(item.startDate === undefined ? {} : { startDate: item.startDate }) });
      }
    });
    out[postId] = items;
  });
  if (problems.length > 0) throw new Error(`${source}: invalid month labels: ${problems.join('; ')}`);
  return out;
}

/** One recorded main-call cell as this scorer needs it. */
export interface MonthCell {
  postId: string;
  arm: MonthArm;
  runIndex: number;
  outcome: string;
  text?: string;
}

export interface MonthAnswer {
  events: GeminiEventPayload[];
  /** Entries of the top-level `skippedItems`. */
  skippedItems: number;
  /** The model's own `moreItemsLikely` (the signal that makes the cursor chain continue on a multi-slide post). */
  moreItemsLikely: boolean;
}

/** The events of a recorded answer, read tolerantly (this scorer is not the validator): null when the text is not an event answer. */
export function readMonthAnswer(text: string | undefined): MonthAnswer | null {
  if (text === undefined) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.events)) return null;
  const events = parsed.events.filter(isObject).map((event): GeminiEventPayload => {
    const schedules = Array.isArray(event.schedules)
      ? event.schedules.filter((s): s is Record<string, unknown> => isObject(s) && typeof s.eventStartDate === 'string').map((s) => s as unknown as GeminiSchedulePayload)
      : [];
    return { eventName: typeof event.eventName === 'string' ? event.eventName : '', types: [], categories: [], confidenceScore: 0, schedules };
  });
  return {
    events,
    skippedItems: Array.isArray(parsed.skippedItems) ? parsed.skippedItems.length : 0,
    moreItemsLikely: parsed.moreItemsLikely === true,
  };
}

export interface ExactDayItemFigure {
  /** Position of the item in the post's label list, 1-based. */
  item: number;
  /** Answered runs of the post. */
  answeredRuns: number;
  /** Runs where the matched event marks its row as `month` (the datePrecision field) as the MODEL returned it (raw answer, before `applyMonthPrecision`): THE GATED FIGURE (owner decision 2026-12-25). */
  monthRuns: number;
  /** monthRuns / answeredRuns (0 when no run). */
  share: number;
  /** More than half of the answered runs (raw answer). */
  majority: boolean;
  /** Reported, not gated: runs where the matched event still carries a `month` row after `applyMonthPrecision` (the code removes the precision on weekdays, a later-month end or an invalid start). */
  monthRunsAfterCode: number;
  /** Answered runs where no model event matched this item (a 0 `monthRuns` with all runs unmatched says nothing about the model). */
  unmatchedRuns: number;
}

export interface MonthArmPostFigures {
  /** The post number `#n`. */
  post: number;
  answeredRuns: number;
  exactDay: ExactDayItemFigure[];
  /** Month-only items x answered runs, and how many of those pairs came back as `month`. */
  monthOnlyPairs: number;
  /** Pairs returned as `month` by the model (raw answer). */
  monthOnlyAsMonth: number;
  /** Pairs that still carry a `month` row after `applyMonthPrecision`. */
  monthOnlyAsMonthAfterCode: number;
  /** Items labelled recurring-daily-weekly x answered runs, and how many pairs still came back as an event. */
  recurringPairs: number;
  recurringStillEvents: number;
  skippedItems: number;
  counts: MonthPrecisionCounts;
}

export interface MonthArmReport {
  posts: MonthArmPostFigures[];
  /** Answered runs whose text is not a readable event answer: counted in no figure. */
  unreadableRuns: number;
  unreadablePosts: number[];
  /** Labelled posts with no scored run in this arm. */
  postsWithoutRuns: number[];
  exactDayItems: number;
  /** Items the model returned as `month` in a majority of runs (raw answer): THE GATED FIGURE (arm B). */
  exactDayMajorityItems: number;
  exactDayPairs: number;
  /** Item-runs the model returned as `month` (raw answer). */
  exactDayAsMonth: number;
  /** Reported, not gated: the same item-runs counted after `applyMonthPrecision`. */
  exactDayAsMonthAfterCode: number;
  /** Exact-day item-runs with no matched model event (of `exactDayPairs`). */
  exactDayUnmatched: number;
  monthOnlyPairs: number;
  monthOnlyAsMonth: number;
  monthOnlyAsMonthAfterCode: number;
  /** Month-only item-runs with no matched model event (of `monthOnlyPairs`). */
  monthOnlyUnmatched: number;
  recurringPairs: number;
  recurringStillEvents: number;
  skippedItems: number;
  counts: MonthPrecisionCounts;
}

export interface MonthReport {
  postsInSet: number;
  postsLabelled: number;
  /** Post numbers of the set that are absent from the labels file (not scored). */
  postsWithoutLabels: number[];
  /** Positions (1-based, file order) of label entries whose post id is not in the set. Positions only: never an id. */
  unmatchedLabelEntries: number[];
  /** Month-only labelled items on posts that take the stepped path (the model says more items likely in a majority of runs), and all of them. */
  steppedMonthOnlyItems: number;
  monthOnlyItems: number;
  steppedPosts: number[];
  A: MonthArmReport;
  B: MonthArmReport;
}

const zeroCounts = (): MonthPrecisionCounts => ({ monthRows: 0, monthTimeDropped: 0, monthSpanKeptAsDay: 0, monthWeekdaysKeptAsDay: 0, monthDateInvalid: 0 });
const addCounts = (into: MonthPrecisionCounts, from: MonthPrecisionCounts): void => {
  for (const key of Object.keys(into) as (keyof MonthPrecisionCounts)[]) into[key] += from[key];
};
const emptyArm = (): MonthArmReport => ({
  posts: [], unreadableRuns: 0, unreadablePosts: [], postsWithoutRuns: [], exactDayItems: 0, exactDayMajorityItems: 0, exactDayPairs: 0, exactDayAsMonth: 0, exactDayAsMonthAfterCode: 0, exactDayUnmatched: 0,
  monthOnlyPairs: 0, monthOnlyAsMonth: 0, monthOnlyAsMonthAfterCode: 0, monthOnlyUnmatched: 0, recurringPairs: 0, recurringStillEvents: 0, skippedItems: 0, counts: zeroCounts(),
});

/**
 * Counts the month figures of one recording. `setPostIds` is the frozen gate set: posts are numbered `#1..#n` over it, sorted, as the gate
 * numbers them. Only `answered` cells with a readable events list count as runs.
 */
export function scoreMonth(cells: readonly MonthCell[], labels: MonthLabels, setPostIds: readonly string[]): MonthReport {
  const postIds = [...setPostIds].sort();
  const numberOf = new Map(postIds.map((id, i) => [id, i + 1]));
  const labelsOf = (id: string): MonthLabelItem[] | undefined => (Object.hasOwn(labels, id) ? labels[id] : undefined);
  const report: MonthReport = {
    postsInSet: postIds.length,
    postsLabelled: 0,
    postsWithoutLabels: [],
    unmatchedLabelEntries: Object.keys(labels).flatMap((id, i) => (numberOf.has(id) ? [] : [i + 1])),
    steppedMonthOnlyItems: 0,
    monthOnlyItems: 0,
    steppedPosts: [],
    A: emptyArm(),
    B: emptyArm(),
  };

  // The answered, readable runs per post and arm.
  const runs = new Map<string, MonthAnswer[]>();
  for (const cell of cells) {
    const postNumber = numberOf.get(cell.postId);
    if (postNumber === undefined) throw new Error('the recording holds a post that is not in the frozen set');
    if (cell.outcome !== 'answered') continue;
    const answer = readMonthAnswer(cell.text);
    if (answer === null) {
      const arm = report[cell.arm];
      arm.unreadableRuns += 1;
      if (!arm.unreadablePosts.includes(postNumber)) arm.unreadablePosts.push(postNumber);
      continue;
    }
    const key = `${cell.arm}|${cell.postId}`;
    runs.set(key, [...(runs.get(key) ?? []), answer]);
  }

  for (const id of postIds) {
    const number = numberOf.get(id)!;
    const items = labelsOf(id);
    if (items === undefined) {
      report.postsWithoutLabels.push(number);
      continue;
    }
    report.postsLabelled += 1;
    const labelled = items.map((item) => ({ eventName: item.name, schedules: item.startDate === undefined ? [] : [{ eventStartDate: item.startDate }] }));
    const monthOnlyCount = items.filter((item) => item.kind === 'month-only').length;
    report.monthOnlyItems += monthOnlyCount;

    for (const arm of MONTH_ARMS) {
      const answers = runs.get(`${arm}|${id}`) ?? [];
      const armReport = report[arm];
      if (answers.length === 0) {
        armReport.postsWithoutRuns.push(number);
        continue;
      }
      const figures: MonthArmPostFigures = {
        post: number, answeredRuns: answers.length, exactDay: [], monthOnlyPairs: 0, monthOnlyAsMonth: 0, monthOnlyAsMonthAfterCode: 0, recurringPairs: 0, recurringStillEvents: 0, skippedItems: 0, counts: zeroCounts(),
      };
      const monthRunsByItem = items.map(() => 0);
      const monthRunsAfterCodeByItem = items.map(() => 0);
      const unmatchedByItem = items.map(() => 0);
      let monthOnlyUnmatched = 0;
      for (const answer of answers) {
        const applied = applyMonthPrecision(answer.events);
        addCounts(figures.counts, applied.counts);
        figures.skippedItems += answer.skippedItems;
        // Matched on the RAW events: the code moves a `month` row to the 1st of its month, which would break a name-plus-date pairing.
        const matching = matchEvents(labelled, answer.events);
        const matchedModel = new Map(matching.matches.map((m) => [m.labelled, m.model]));
        items.forEach((item, index) => {
          const model = matchedModel.get(index);
          // `applyMonthPrecision` keeps the order and the number of events, so the matched index also names the after-code event.
          if (model === undefined) {
            unmatchedByItem[index] += 1;
            if (item.kind === 'month-only') monthOnlyUnmatched += 1;
          }
          const asMonthRaw = model !== undefined && answer.events[model].schedules.some((s) => s.datePrecision === 'month');
          const asMonthAfterCode = model !== undefined && applied.events[model].schedules.some((s) => s.datePrecision === 'month');
          if (item.kind === 'exact-day') {
            if (asMonthRaw) monthRunsByItem[index] += 1;
            if (asMonthAfterCode) monthRunsAfterCodeByItem[index] += 1;
          }
          if (item.kind === 'month-only') {
            figures.monthOnlyPairs += 1;
            if (asMonthRaw) figures.monthOnlyAsMonth += 1;
            if (asMonthAfterCode) figures.monthOnlyAsMonthAfterCode += 1;
          }
          if (item.kind === 'recurring-daily-weekly') {
            figures.recurringPairs += 1;
            if (model !== undefined) figures.recurringStillEvents += 1;
          }
        });
      }
      items.forEach((item, index) => {
        if (item.kind !== 'exact-day') return;
        const monthRuns = monthRunsByItem[index];
        figures.exactDay.push({
          item: index + 1,
          answeredRuns: answers.length,
          monthRuns,
          share: monthRuns / answers.length,
          majority: monthRuns * 2 > answers.length,
          monthRunsAfterCode: monthRunsAfterCodeByItem[index],
          unmatchedRuns: unmatchedByItem[index],
        });
      });
      armReport.posts.push(figures);
      armReport.exactDayItems += figures.exactDay.length;
      armReport.exactDayMajorityItems += figures.exactDay.filter((f) => f.majority).length;
      armReport.exactDayPairs += figures.exactDay.length * answers.length;
      armReport.exactDayAsMonth += figures.exactDay.reduce((sum, f) => sum + f.monthRuns, 0);
      armReport.exactDayAsMonthAfterCode += figures.exactDay.reduce((sum, f) => sum + f.monthRunsAfterCode, 0);
      armReport.exactDayUnmatched += figures.exactDay.reduce((sum, f) => sum + f.unmatchedRuns, 0);
      armReport.monthOnlyUnmatched += monthOnlyUnmatched;
      armReport.monthOnlyPairs += figures.monthOnlyPairs;
      armReport.monthOnlyAsMonth += figures.monthOnlyAsMonth;
      armReport.monthOnlyAsMonthAfterCode += figures.monthOnlyAsMonthAfterCode;
      armReport.recurringPairs += figures.recurringPairs;
      armReport.recurringStillEvents += figures.recurringStillEvents;
      armReport.skippedItems += figures.skippedItems;
      addCounts(armReport.counts, figures.counts);
    }

    // The stepped path: the model says more items are likely in a majority of the answered runs (both arms pooled).
    const all = [...(runs.get(`A|${id}`) ?? []), ...(runs.get(`B|${id}`) ?? [])];
    if (all.length > 0 && all.filter((a) => a.moreItemsLikely).length * 2 > all.length) {
      report.steppedPosts.push(number);
      report.steppedMonthOnlyItems += monthOnlyCount;
    }
  }
  for (const arm of MONTH_ARMS) {
    report[arm].unreadablePosts.sort((a, b) => a - b);
  }
  return report;
}

const pct = (part: number, whole: number): string => (whole === 0 ? 'n/a' : `${Math.round((part / whole) * 100)}%`);
const list = (numbers: number[]): string => (numbers.length === 0 ? 'none' : numbers.map((n) => `#${n}`).join(', '));

/** The report as plain text lines: counts and `#n` only. */
export function formatMonthReport(report: MonthReport): string[] {
  const lines = [
    '# Month-only figures of the gate run',
    '',
    `Posts in the set: ${report.postsInSet}; labelled: ${report.postsLabelled}; without labels (not scored): ${list(report.postsWithoutLabels)}.`,
    `Label entries that match no post of the set: ${report.unmatchedLabelEntries.length === 0 ? 'none' : `${report.unmatchedLabelEntries.length} (entries ${report.unmatchedLabelEntries.join(', ')} of the labels file)`}.`,
  ];
  for (const arm of MONTH_ARMS) {
    const a = report[arm];
    lines.push(
      `Arm ${arm}: unreadable answered runs (counted nowhere below): ${a.unreadableRuns} (posts ${list(a.unreadablePosts)}); labelled posts with no scored run: ${list(a.postsWithoutRuns)}.`
    );
  }
  lines.push('', '## Gated: an item labelled with an exact day returned as `month` by the model, as it answered (arm B is the candidate)');
  for (const arm of MONTH_ARMS) {
    const a = report[arm];
    lines.push('', `### Arm ${arm}`);
    for (const post of a.posts) {
      for (const f of post.exactDay) lines.push(`- #${post.post} item ${f.item}: returned as month in ${f.monthRuns} of ${f.answeredRuns} runs (${pct(f.monthRuns, f.answeredRuns)})${f.majority ? ' MAJORITY' : ''}; reported, after the code: ${f.monthRunsAfterCode}; no event matched in ${f.unmatchedRuns} run(s)`);
    }
    // An item that matched nothing in most runs has no `month` figure to speak of: without this line a 0 below would read as a pass.
    const notMatched = a.posts.flatMap((post) => post.exactDay.filter((f) => f.unmatchedRuns * 2 > f.answeredRuns).map((f) => `#${post.post} item ${f.item}`));
    const armPrefix = arm === 'B' ? '' : 'ARM A, FOR COMPARISON: ';
    lines.push(
      `Pooled: ${a.exactDayItems} exact-day item(s); item-runs returned as month ${a.exactDayAsMonth} of ${a.exactDayPairs} (${pct(a.exactDayAsMonth, a.exactDayPairs)}); reported, still month after the code: ${a.exactDayAsMonthAfterCode}.`,
      `Exact-day item-runs with NO matched model event (not counted above; a 0 on the gated line with many here means the names or the labels file do not pair): ${a.exactDayUnmatched} of ${a.exactDayPairs}.`,
      `${armPrefix}EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: ${a.exactDayMajorityItems} item(s)`,
      `${armPrefix}EXACT-DAY ITEM NOT MATCHED IN A MAJORITY OF RUNS: ${notMatched.length} item(s)${notMatched.length === 0 ? '' : ` (${notMatched.join(', ')})`}`
    );
  }
  lines.push('', '## Reported, not gated');
  for (const arm of MONTH_ARMS) {
    const a = report[arm];
    lines.push(
      '',
      `### Arm ${arm}`,
      `- Month-only items returned as month by the model: ${a.monthOnlyAsMonth} of ${a.monthOnlyPairs} item-runs (${pct(a.monthOnlyAsMonth, a.monthOnlyPairs)}); still month after the code: ${a.monthOnlyAsMonthAfterCode}; with no matched model event: ${a.monthOnlyUnmatched}.`,
      `- Items moved to skippedItems: ${a.skippedItems} entries over all answered runs.`,
      `- Month rows normalised ${a.counts.monthRows}; times dropped ${a.counts.monthTimeDropped}; spans kept as a day range ${a.counts.monthSpanKeptAsDay}; weekday patterns kept as day rows ${a.counts.monthWeekdaysKeptAsDay}; invalid dates kept as day rows ${a.counts.monthDateInvalid}.`,
      `- Daily or weekly items that still come back as events (target 0): ${a.recurringStillEvents} of ${a.recurringPairs} item-runs.`
    );
    for (const post of a.posts) {
      lines.push(
        `  - #${post.post}: runs ${post.answeredRuns}; month-only as month ${post.monthOnlyAsMonth} of ${post.monthOnlyPairs} (after the code ${post.monthOnlyAsMonthAfterCode}); skippedItems ${post.skippedItems}; recurring as events ${post.recurringStillEvents} of ${post.recurringPairs}`
      );
    }
  }
  lines.push(
    '',
    `Month-only items on the stepped path (posts where the model says more items are likely in a majority of runs: ${list(report.steppedPosts)}): ${report.steppedMonthOnlyItems} of ${report.monthOnlyItems} (${report.steppedPosts.length === 0 ? '0' : pct(report.steppedMonthOnlyItems, report.monthOnlyItems)}).`,
    ''
  );
  return lines;
}
