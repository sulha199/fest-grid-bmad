/**
 * Story 15.3 (Task W1): groups the items of the viewed-history page by the viewer's local day.
 *
 * Pure: no React, no database. Labels ("Hari ini", "Minggu ini", a formatted date) are the caller's, from the locale files.
 *
 * The week rule (decided here, recorded in the story's Dev Notes): "this week" is the six local days before today, so with
 * today the group is "today", the six days before it are "this week" and anything older is one group per local date.
 * A rolling week, not a Monday-start one, so on a Monday "this week" does not suddenly hold nothing.
 */

export type HistoryDayGroupKind = 'today' | 'thisWeek' | 'date';

export interface HistoryDayGroup<T> {
  /** Stable key: `today`, `thisWeek` or the local date `YYYY-MM-DD`. */
  key: string;
  kind: HistoryDayGroupKind;
  /** The local date `YYYY-MM-DD` of a `date` group; `null` for `today` and `thisWeek`. */
  date: string | null;
  items: T[];
}

export interface HistoryItemWithViewTime {
  /** ISO 8601 UTC time of the last opening (`Event.lastViewedAt`). */
  lastViewedAt?: string | null;
}

/** Whole local days a viewer's calendar counts between `earlier` and `later` (both `YYYY-MM-DD`). */
function dayDifference(later: string, earlier: string): number {
  const toUtcDay = (value: string): number => {
    const [y, m, d] = value.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86_400_000;
  };
  return toUtcDay(later) - toUtcDay(earlier);
}

function makeLocalDayFormatter(timeZone: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone });
  } catch {
    // An unknown zone name falls back to UTC rather than breaking the page.
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
}

function localDayWith(formatter: Intl.DateTimeFormat, instant: Date): string | null {
  if (Number.isNaN(instant.getTime())) return null;
  const parts = formatter.formatToParts(instant);
  const fields = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

/** `YYYY-MM-DD` of `instant` in the zone, or `null` for an invalid instant. */
export function localDayOf(instant: Date, timeZone: string): string | null {
  return localDayWith(makeLocalDayFormatter(timeZone), instant);
}

/**
 * `items` are in the order the server returned them (latest view first). The result keeps that order: a group is closed when the
 * next item falls in another bucket, so a (never expected) out-of-order list yields repeated buckets rather than a reordering.
 * An item whose `lastViewedAt` is missing or not a valid time is left out (the server sets it on every history item).
 */
export function groupHistoryByDay<T extends HistoryItemWithViewTime>(
  items: readonly T[],
  now: Date,
  timeZone: string,
): HistoryDayGroup<T>[] {
  // One formatter for the whole call: building one per item cost hundreds of constructions per page of a long history.
  const formatter = makeLocalDayFormatter(timeZone);
  const today = localDayWith(formatter, now);
  if (today === null) return [];

  const groups: HistoryDayGroup<T>[] = [];
  for (const item of items) {
    if (!item.lastViewedAt) continue;
    const day = localDayWith(formatter, new Date(item.lastViewedAt));
    if (day === null) continue;

    const age = dayDifference(today, day);
    let kind: HistoryDayGroupKind;
    let key: string;
    let date: string | null = null;
    if (age <= 0) {
      // A view dated after the viewer's today (clock skew between device and server) counts as today.
      kind = 'today';
      key = 'today';
    } else if (age <= 6) {
      kind = 'thisWeek';
      key = 'thisWeek';
    } else {
      kind = 'date';
      key = day;
      date = day;
    }

    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push(item);
    } else {
      groups.push({ key, kind, date, items: [item] });
    }
  }
  return groups;
}
