import { PAIRING_MIN_NAME_SIMILARITY, nameSimilarity } from './pair-post-events.js';

/**
 * Story 11.15 (Q2): pairs the schedules a re-read returned with the stored schedule rows of the same event, so the stored row's empty
 * `performers` can be filled. Pure, no database. Same date is required; several rows on one date are told apart by title. An unclear case
 * is skipped and counted, never guessed: a speaker on the wrong day is worse than no speaker.
 */

export interface StoredScheduleRef {
  id: string;
  title: string | null;
  /** `YYYY-MM-DD`. */
  eventStartDate: string | null;
}

export interface ExtractedScheduleRef {
  /** Position in the caller's own list, echoed back. */
  index: number;
  title: string | null;
  eventStartDate: string | null;
}

export interface SchedulePair {
  rowId: string;
  scheduleIndex: number;
}

export interface ScheduleMatchResult {
  /** One-to-one pairs, sorted by row id. */
  pairs: SchedulePair[];
  /** Extracted schedules that could have paired with several rows, or competed for one row. */
  ambiguous: number;
  /** Extracted schedules with no start date or no stored row on their date. */
  unmatched: number;
}

/** When several rows share a date, the best title must beat the second best by at least this much. */
export const SCHEDULE_PAIRING_MIN_MARGIN = 0.1;

export function matchExtractedSchedulesToRows(
  storedRows: readonly StoredScheduleRef[],
  extracted: readonly ExtractedScheduleRef[],
): ScheduleMatchResult {
  const rowsByDate = new Map<string, StoredScheduleRef[]>();
  for (const row of storedRows) {
    if (!row.eventStartDate) continue;
    const list = rowsByDate.get(row.eventStartDate) ?? [];
    list.push(row);
    rowsByDate.set(row.eventStartDate, list);
  }
  const countByDate = new Map<string, number>();
  for (const item of extracted) {
    if (item.eventStartDate) countByDate.set(item.eventStartDate, (countByDate.get(item.eventStartDate) ?? 0) + 1);
  }

  let unmatched = 0;
  const wanted: Array<{ scheduleIndex: number; rowId: string }> = [];
  const ambiguousIndexes = new Set<number>();
  for (const item of extracted) {
    const rows = item.eventStartDate ? rowsByDate.get(item.eventStartDate) : undefined;
    if (!item.eventStartDate || !rows) {
      unmatched += 1;
      continue;
    }
    if (rows.length === 1 && countByDate.get(item.eventStartDate) === 1) {
      wanted.push({ scheduleIndex: item.index, rowId: rows[0].id });
      continue;
    }
    const scored = rows
      .map((row) => ({ row, score: nameSimilarity(item.title ?? '', row.title ?? '') }))
      .sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id));
    const best = scored[0];
    const second = scored[1];
    if (best.score < PAIRING_MIN_NAME_SIMILARITY || (second && best.score - second.score < SCHEDULE_PAIRING_MIN_MARGIN)) {
      ambiguousIndexes.add(item.index);
      continue;
    }
    wanted.push({ scheduleIndex: item.index, rowId: best.row.id });
  }

  // One extracted schedule fills at most one row and a row is filled by at most one schedule.
  const claims = new Map<string, number[]>();
  for (const { rowId, scheduleIndex } of wanted) claims.set(rowId, [...(claims.get(rowId) ?? []), scheduleIndex]);
  const pairs: SchedulePair[] = [];
  for (const [rowId, indexes] of claims) {
    if (indexes.length === 1) pairs.push({ rowId, scheduleIndex: indexes[0] });
    else for (const index of indexes) ambiguousIndexes.add(index);
  }
  pairs.sort((a, b) => a.rowId.localeCompare(b.rowId));
  return { pairs, ambiguous: ambiguousIndexes.size, unmatched };
}
