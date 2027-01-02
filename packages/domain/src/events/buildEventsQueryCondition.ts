import { QueryCondition } from '../query/queryDsl.js';
import { isValidIanaTimezone } from '../users/validateTimezone.js';
import { compileFilterNodeToQueryCondition } from '../ai-event-filters/compile-filter-node.js';
import { scopeFilterCondition } from './scope-filter-condition.js';
import type { FilterNode } from '../ai-event-filters/filter-node.js';
export type NearbyFilterInput =
  | { locationPreferenceId: string; radiusKm: number }
  | { latitude: number; longitude: number; radiusKm: number };
export enum DateAnchor { TODAY = 'TODAY', THIS_WEEK = 'THIS_WEEK', THIS_MONTH = 'THIS_MONTH' }
export enum DateOffsetUnit { DAY = 'DAY', WEEK = 'WEEK', MONTH = 'MONTH' }
export enum DayOfWeek { MON = 'MON', TUE = 'TUE', WED = 'WED', THU = 'THU', FRI = 'FRI', SAT = 'SAT', SUN = 'SUN' }
export enum TemporalFilter { TODAY = 'TODAY', UPCOMING = 'UPCOMING', NEXT_7_DAYS = 'NEXT_7_DAYS' }
/**
 * Story 11.22 (AC 12): the temporal vocabulary the AI filter may use. `NEXT_7_DAYS` is a manual
 * time-dropdown choice only; the AI prompt, its response schema, the node schema and the Gemini
 * transform are pinned to this pair (same order as before the enum grew) so the model never sees it.
 */
export const AI_TEMPORAL_FILTER_VALUES = [TemporalFilter.TODAY, TemporalFilter.UPCOMING] as const;
/**
 * DW-077: the single, shared bound table for `offsetAmount` (every caller) and `spanAmount`
 * (Story 9.1b) -- keyed by the respective `offsetUnit`/`spanUnit`. Never re-declared elsewhere;
 * `filter-node-schema.ts`'s `dateRangeFilterSchema` imports this exact table rather than
 * hardcoding its own copy of these numbers.
 */
export const DATE_OFFSET_AMOUNT_BOUNDS: Record<'DAY' | 'WEEK' | 'MONTH', number> = { DAY: 90, WEEK: 52, MONTH: 24 };
/**
 * DW-075: the named, documented replacement for the inline magic `+ 90` days previously used when
 * `dayOfWeek` is set without `dateRange` (lookahead window for "which weekday do you mean"). Same
 * numeric value as before -- this only makes the behavior explicit and testable.
 */
export const DAY_OF_WEEK_ONLY_LOOKAHEAD_DAYS = 90;

/**
 * Epic 9 review (P17): a `dateRange` + `dayOfWeek` pair compiles to one `EXISTS` term per matching
 * date, so a long window with many weekdays used to reach 700+ terms in a single (publicly
 * reachable) query. Above this many dates the pair is refused -- 150 still allows "every weekday for
 * the next six months" (about 130) while excluding the multi-year windows the bounds table permits.
 */
export const MAX_WEEKDAY_DATE_TERMS = 150;

const ANCHOR_WINDOW_DAYS_UPPER: Record<string, number> = { TODAY: 1, THIS_WEEK: 7, THIS_MONTH: 31 };
const UNIT_DAYS_UPPER: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 31 };

/**
 * Upper-bound estimate of how many date terms `dateRange` + `weekdayCount` weekdays expand to,
 * computed from the leaf values alone (no clock), so it can run at validation time. Never lower
 * than the real count; with no `dateRange` the weekday-only lookahead window applies.
 */
export function estimateWeekdayDateTerms(
  dateRange: Pick<DateRangeFilter, 'anchor' | 'spanAmount' | 'spanUnit'> | null | undefined,
  weekdayCount: number
): number {
  let windowDays = DAY_OF_WEEK_ONLY_LOOKAHEAD_DAYS;
  if (dateRange) {
    windowDays = ANCHOR_WINDOW_DAYS_UPPER[dateRange.anchor as string] ?? 31;
    if (dateRange.spanAmount != null && dateRange.spanUnit != null) {
      windowDays += dateRange.spanAmount * (UNIT_DAYS_UPPER[dateRange.spanUnit as string] ?? 31);
    }
  }
  return Math.ceil(windowDays / 7) * weekdayCount;
}
/**
 * DW-076: the named, documented replacement for the inline magic `'1970-01-01'` literal used to
 * force zero results when no date in the resolved window matches the requested weekday(s). A
 * from/to pair of this sentinel date reliably produces zero `scheduleDateRange` overlap matches
 * for any real event (every event lives well after 1970), which is why it's reused as an
 * "always-false" trick rather than introducing a new, dedicated "always-false" DSL terminal here
 * (see Story 9.1b Dev Notes decision 5 -- that would require extending `DSLOperator`, which is
 * explicitly Story 9.2/9.3's territory).
 */
export const NO_MATCHING_WEEKDAY_SENTINEL_DATE = '1970-01-01';
export interface DateRangeFilter {
  anchor: DateAnchor | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH';
  offsetAmount: number;
  offsetUnit: DateOffsetUnit | 'DAY' | 'WEEK' | 'MONTH';
  /**
   * Additive-only span widening (AC1) -- omitting this leaves resolution byte-identical to
   * before. Nullable (not just optional) per Story 9.3's GraphQL exposure: the generated
   * `DateRangeFilterInput.spanAmount`/`spanUnit` (both optional, non-`!` GraphQL fields) type as
   * `| null`, not just `| undefined`, so this domain type must tolerate the same shape for a
   * GraphQL-sourced caller to type-check without a lossy cast.
   */
  spanAmount?: number | null;
  spanUnit?: DateOffsetUnit | 'DAY' | 'WEEK' | 'MONTH' | null;
}
export interface LocationFilter {
  coordinates?: { lat: number; lng: number } | null;
  radiusMeters?: number | null;
  adminArea?: string | null;
}
export interface EventFilterInput {
  accountId?: string | null;
  types?: string[] | null;
  categories?: string[] | null;
  keyword?: string | null;
  dateRange?: DateRangeFilter | null;
  // Story 9.3: the array branch's element type is widened to the same enum-or-literal union as
  // the singular branch (not bare `DayOfWeek[]`) so a GraphQL-codegen-sourced caller's own
  // generated `DayOfWeek` enum (a distinct nominal type from this one, despite identical string
  // values -- TypeScript string enums are never structurally interchangeable) can still assign
  // its `DayOfWeek[]` array here without a cast, exactly as the singular branch already tolerated.
  dayOfWeek?: (DayOfWeek | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN')[] | DayOfWeek | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN' | null;
  location?: LocationFilter | null;
  venueType?: string | null;
  isFree?: boolean | null;
  temporalFilter?: TemporalFilter | 'TODAY' | 'UPCOMING' | 'NEXT_7_DAYS' | null;
}
export interface BuildEventsQueryConditionInput {
  search?: string; types?: string[]; categories?: string[]; nearby?: NearbyFilterInput;
  filter?: EventFilterInput; currentDate?: Date;
  temporalFilter?: TemporalFilter | 'TODAY' | 'UPCOMING' | 'NEXT_7_DAYS' | null;
  /**
   * DW-074 / Story 11.22: optional IANA timezone of the viewer. It resolves "today" (date
   * boundaries) and the `notEnded` wall-clock `now` (`resolveZonedNowISO`), so both come from the
   * same zone and cannot disagree.
   */
  timezone?: string | null;
  /**
   * Story 9.4a (AC2) -- an alternative, expression-shaped source for the same concern as
   * `filter`. When supplied, short-circuits everything else (`filter`/`search`/`types`/
   * `categories`/`nearby`/`temporalFilter` are all ignored in the same call), mirroring
   * `buildFeedQueryCondition`/`buildAccountEventsQueryCondition`'s own expression-branch shape.
   */
  expression?: FilterNode;
}
const fmt = (d: Date) => d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
/**
 * DW-074: computes the zoned Y-M-D "today" as seen in `timezone`, degrading gracefully to the
 * instant's own UTC calendar date (via `fmt`) when `timezone` is absent, invalid, or `Intl` throws
 * -- matching `project-context.md`'s established Intl-degradation convention. Used for
 * date-boundary computation (the resolved `dateRange`/`dayOfWeek` window, and `buildTemporalCondition`'s
 * `today`/`tomorrow`); the `notEnded` clock comes from `resolveZonedNowISO` in the same zone.
 */
export function resolveTodayISO(instant: Date, timezone?: string | null): string {
  if (timezone && isValidIanaTimezone(timezone)) {
    try {
      // en-CA formats as YYYY-MM-DD, matching `fmt`'s own output shape.
      return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
    } catch {
      return fmt(instant);
    }
  }
  return fmt(instant);
}
/**
 * Story 11.22 (AC 16, Q2 option A): the viewer's wall-clock instant in `timezone`, as
 * `YYYY-MM-DDTHH:mm:ss` with no offset -- the shape the `notEnded` condition compares against a
 * schedule's local end date + end time. `hourCycle: 'h23'` makes midnight `00`, never `24`.
 * Degrades to the instant's UTC ISO string when the zone is absent, invalid or `Intl` throws, as
 * `resolveTodayISO` does (`notEnded` strips the trailing `Z`).
 */
export function resolveZonedNowISO(instant: Date, timezone?: string | null): string {
  if (timezone && isValidIanaTimezone(timezone)) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(instant);
      const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}:${v.second}`;
    } catch {
      return instant.toISOString();
    }
  }
  return instant.toISOString();
}
function checkOffsetAmountBound(amount: number, unit: 'DAY' | 'WEEK' | 'MONTH', label: string): void {
  const bound = DATE_OFFSET_AMOUNT_BOUNDS[unit];
  if (Math.abs(amount) > bound) {
    throw new Error(`${label} (${amount} ${unit}) exceeds the allowed bound of ±${bound} ${unit}(s) (see DATE_OFFSET_AMOUNT_BOUNDS).`);
  }
}
function applySpanWidening(e: Date, spanAmount: number, spanUnit: 'DAY' | 'WEEK' | 'MONTH'): Date {
  if (spanUnit === 'WEEK') {
    const widened = new Date(e);
    widened.setUTCDate(widened.getUTCDate() + spanAmount * 7);
    return widened;
  }
  if (spanUnit === 'MONTH') {
    // Extends `to` through the end of the `spanAmount`-th calendar month, counting `e`'s own
    // month as month 1 (AC1's "rest of this month" worked example: spanAmount=1 -> end of e's
    // own month; spanAmount=2 -> end of the next month). Date.UTC normalizes month overflow
    // (e.g. December + N) into the correct following year automatically.
    return new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + spanAmount, 0));
  }
  const widened = new Date(e);
  widened.setUTCDate(widened.getUTCDate() + spanAmount);
  return widened;
}
export function resolveDateRangeFilter(
  anchor: 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | DateAnchor,
  offsetAmount: number,
  offsetUnit: 'DAY' | 'WEEK' | 'MONTH' | DateOffsetUnit,
  currentDate: Date,
  span?: { spanAmount?: number | null; spanUnit?: DateOffsetUnit | 'DAY' | 'WEEK' | 'MONTH' | null }
): { from: string; to: string } {
  checkOffsetAmountBound(offsetAmount, offsetUnit as 'DAY' | 'WEEK' | 'MONTH', 'offsetAmount');
  const hasSpan = span?.spanAmount != null && span?.spanUnit != null;
  if (hasSpan) {
    const spanAmount = span!.spanAmount as number;
    const spanUnit = span!.spanUnit as 'DAY' | 'WEEK' | 'MONTH';
    if (!Number.isInteger(spanAmount) || spanAmount < 1) {
      throw new Error(`spanAmount (${spanAmount}) must be a positive integer >= 1.`);
    }
    checkOffsetAmountBound(spanAmount, spanUnit, 'spanAmount');
  }
  const base = new Date(Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth(), currentDate.getUTCDate()));
  let s = new Date(base), e = new Date(base);
  // Compared against the plain string literal only (not also DateOffsetUnit.MONTH/DateAnchor.TODAY etc below):
  // since this string enum's members' values equal their literal names, TS narrows the enum-member
  // comparison as unreachable ("no overlap", TS2367) once the literal comparison has already run.
  const isMonthUnit = offsetUnit === 'MONTH';
  const isWeekUnit = offsetUnit === 'WEEK';
  const shiftDays = (a: Date, b: Date, days: number) => { a.setUTCDate(a.getUTCDate() + days); b.setUTCDate(b.getUTCDate() + days); };
  const applyDayOrWeekOffset = (a: Date, b: Date) => {
    if (isWeekUnit) shiftDays(a, b, offsetAmount * 7);
    else shiftDays(a, b, offsetAmount);
  };
  if (anchor === 'TODAY') {
    if (isMonthUnit) { s.setUTCMonth(s.getUTCMonth() + offsetAmount); e.setUTCMonth(e.getUTCMonth() + offsetAmount); }
    else applyDayOrWeekOffset(s, e);
  } else if (anchor === 'THIS_WEEK') {
    const day = base.getUTCDay();
    s.setUTCDate(s.getUTCDate() + (day === 0 ? -6 : 1 - day));
    // The end is derived from the (already Monday-aligned) start, never from `e`, which still holds
    // the current day's month: that gave 37-day windows when the week crossed a month boundary.
    if (isMonthUnit) s.setUTCMonth(s.getUTCMonth() + offsetAmount);
    else s.setUTCDate(s.getUTCDate() + (isWeekUnit ? offsetAmount * 7 : offsetAmount));
    e = new Date(s);
    e.setUTCDate(e.getUTCDate() + 6);
  } else if (isMonthUnit) {
    // Day-1/day-0-of-next-month anchors avoid setUTCMonth's day-of-month overflow
    // (e.g. Aug 31 shifted a month would normalize into October, not September).
    s = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offsetAmount, 1));
    e = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0));
  } else {
    s = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1));
    e = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0));
    applyDayOrWeekOffset(s, e);
  }
  if (hasSpan) {
    e = applySpanWidening(e, span!.spanAmount as number, span!.spanUnit as 'DAY' | 'WEEK' | 'MONTH');
  }
  return { from: fmt(s), to: fmt(e) };
}
/**
 * AD-19 Rule 1: returns every date in `[fromStr, toStr]` whose weekday matches ANY member of
 * `dow` (a union over the array, not just one weekday). Exported/generalized from the original
 * module-local single-weekday helper so `packages/ui`'s day-of-week occurrence-narrowing (AC4)
 * can share this exact matching logic instead of a second reimplementation.
 */
export function getDays(fromStr: string, toStr: string, dow: DayOfWeek[]): string[] {
  const map: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  const targets = new Set(dow.map((d) => map[d]));
  const end = new Date(toStr + 'T00:00:00Z');
  const res: string[] = [], cur = new Date(fromStr + 'T00:00:00Z');
  while (cur <= end) {
    if (targets.has(cur.getUTCDay())) res.push(fmt(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return res;
}
/**
 * Story 16.4 (G3-5): the one `notEnded` leaf (the viewer's wall clock and day in `timezone`),
 * shared by `buildTemporalCondition` (`TODAY`, `NEXT_7_DAYS`) and the Scout builder.
 */
export function buildNotEndedCondition(now: Date, timezone?: string | null): QueryCondition {
  return {
    field: 'scheduleEndedBoundary',
    operator: 'notEnded',
    value: { now: resolveZonedNowISO(now, timezone), today: resolveTodayISO(now, timezone) },
  };
}
/**
 * AD-20 Rules 2-3: translates the temporal filter's committed value into a `QueryCondition`.
 * `UPCOMING` reuses the existing, unmodified `scheduleDateRange`/`overlaps` mechanism (zero new
 * SQL). `TODAY` ANDs that same `overlaps` condition with exactly one new `scheduleEndedBoundary`/
 * `notEnded` condition, whose literal `now` is `resolveZonedNowISO(now, timezone)` (the viewer's
 * wall clock; the UTC ISO string without a zone) -- never a live SQL `NOW()` -- so both sides of
 * the DSL/SQL boundary agree on a single resolved instant. `NEXT_7_DAYS` (Story 11.22) is seven
 * calendar days, today included: `overlaps {today, today + 6}` plus the same `notEnded` as `TODAY`.
 * Shared by both the `filter`/AI-filter branch and the top-level-param branch below so the
 * translation logic itself is never duplicated (Dev Notes).
 */
function buildTemporalCondition(
  temporalFilter: TemporalFilter | string | null | undefined,
  now: Date,
  timezone?: string | null
): QueryCondition | undefined {
  if (!temporalFilter) return undefined;
  const todayISO = resolveTodayISO(now, timezone);
  if (temporalFilter === 'UPCOMING') {
    const todayDate = new Date(todayISO + 'T00:00:00Z');
    const tomorrow = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate() + 1));
    const tomorrowISO = fmt(tomorrow);
    return { field: 'scheduleDateRange', operator: 'overlaps', value: { from: tomorrowISO, to: null } };
  }
  if (temporalFilter === 'TODAY') {
    return {
      operator: 'and',
      conditions: [
        { field: 'scheduleDateRange', operator: 'overlaps', value: { from: todayISO, to: todayISO } },
        buildNotEndedCondition(now, timezone),
      ],
    };
  }
  if (temporalFilter === 'NEXT_7_DAYS') {
    const todayDate = new Date(todayISO + 'T00:00:00Z');
    const lastDayISO = fmt(new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate() + 6)));
    return {
      operator: 'and',
      conditions: [
        { field: 'scheduleDateRange', operator: 'overlaps', value: { from: todayISO, to: lastDayISO } },
        buildNotEndedCondition(now, timezone),
      ],
    };
  }
  return undefined;
}

/**
 * DW-074: wraps the two-line "what is 'today' for this request" computation (`resolveTodayISO` +
 * the zoned midnight `Date`) so there is exactly one implementation of it -- both the legacy flat
 * `buildEventsQueryCondition` below and Story 9.2's new `compileFilterNodeToQueryCondition`
 * compiler call this one helper, rather than each inlining their own copy that could silently
 * drift apart.
 */
export function resolveZonedToday(now: Date, timezone?: string | null): { zonedTodayISO: string; zonedCurrentDate: Date } {
  const zonedTodayISO = resolveTodayISO(now, timezone);
  const zonedCurrentDate = new Date(zonedTodayISO + 'T00:00:00Z');
  return { zonedTodayISO, zonedCurrentDate };
}

export { buildTemporalCondition };

/** Task 1 leaf builder -- the `filter.accountId` block, verbatim guard. */
export function buildAccountIdCondition(accountId: string | null | undefined): QueryCondition | undefined {
  if (accountId) return { field: 'socialMediaAccountProfileId', operator: 'eq', value: accountId };
  return undefined;
}

/** Task 1 leaf builder -- the `filter.types` block, verbatim guard. */
export function buildTypesCondition(types: string[] | null | undefined): QueryCondition | undefined {
  if (types && types.length > 0) return { field: 'types', operator: 'in', value: types };
  return undefined;
}

/** Task 1 leaf builder -- the `filter.categories` block, verbatim guard. */
export function buildCategoriesCondition(categories: string[] | null | undefined): QueryCondition | undefined {
  if (categories && categories.length > 0) return { field: 'categories', operator: 'in', value: categories };
  return undefined;
}

/** Task 1 leaf builder -- the `filter.keyword` block (hashtag `#`-prefix branch + the 3-way
 * `eventName`/`performers`/`location` OR-contains branch), verbatim. */
export function buildKeywordCondition(keyword: string | null | undefined): QueryCondition | undefined {
  if (!keyword) return undefined;
  const trimmed = keyword.trim();
  if (trimmed.startsWith('#')) {
    const tag = trimmed.slice(1).trim().toLowerCase();
    if (tag) return { field: 'hashtags', operator: 'in', value: [tag] };
    return undefined;
  } else if (trimmed) {
    return {
      operator: 'or',
      conditions: [
        { field: 'eventName', operator: 'contains', value: trimmed },
        { field: 'performers', operator: 'contains', value: trimmed },
        { field: 'location', operator: 'contains', value: trimmed }
      ]
    };
  }
  return undefined;
}

/** Task 1 leaf builder -- the combined `if (filter.dateRange || filter.dayOfWeek) {...}` block,
 * verbatim, including the `DAY_OF_WEEK_ONLY_LOOKAHEAD_DAYS` fallback window and the
 * `NO_MATCHING_WEEKDAY_SENTINEL_DATE`/single-date/multi-date-OR branches of the `getDays` result. */
export function buildDateRangeAndDayOfWeekCondition(
  dateRange: DateRangeFilter | null | undefined,
  dayOfWeek: DayOfWeek[] | DayOfWeek | string | null | undefined,
  zonedCurrentDate: Date,
  zonedTodayISO: string
): QueryCondition | undefined {
  if (!dateRange && !dayOfWeek) return undefined;
  const r = dateRange
    ? resolveDateRangeFilter(
        dateRange.anchor,
        dateRange.offsetAmount,
        dateRange.offsetUnit,
        zonedCurrentDate,
        { spanAmount: dateRange.spanAmount, spanUnit: dateRange.spanUnit }
      )
    : {
        from: zonedTodayISO,
        to: fmt(new Date(Date.UTC(
          zonedCurrentDate.getUTCFullYear(),
          zonedCurrentDate.getUTCMonth(),
          zonedCurrentDate.getUTCDate() + DAY_OF_WEEK_ONLY_LOOKAHEAD_DAYS
        )))
      };
  if (dayOfWeek) {
    const dowArray = Array.isArray(dayOfWeek) ? dayOfWeek : [dayOfWeek as DayOfWeek];
    const dates = getDays(r.from, r.to, dowArray);
    if (dates.length > MAX_WEEKDAY_DATE_TERMS) {
      throw new Error(
        `The date range and weekdays select ${dates.length} dates, more than the supported ${MAX_WEEKDAY_DATE_TERMS}; shorten the range or pick fewer weekdays.`
      );
    }
    if (dates.length === 0) {
      return { field: 'scheduleDateRange', operator: 'overlaps', value: { from: NO_MATCHING_WEEKDAY_SENTINEL_DATE, to: NO_MATCHING_WEEKDAY_SENTINEL_DATE } };
    } else if (dates.length === 1) {
      return { field: 'scheduleDateRange', operator: 'overlaps', value: { from: dates[0], to: dates[0] } };
    } else {
      return {
        operator: 'or',
        conditions: dates.map(d => ({ field: 'scheduleDateRange', operator: 'overlaps', value: { from: d, to: d } }))
      };
    }
  }
  return { field: 'scheduleDateRange', operator: 'overlaps', value: { from: r.from, to: r.to } };
}

/** Task 1 leaf builder -- the `filter.location` block, verbatim, including the existing
 * "cannot specify both" guard (see AC3; do not remove or relax it). */
export function buildLocationCondition(location: LocationFilter | null | undefined): QueryCondition | undefined {
  if (!location) return undefined;
  const { coordinates, radiusMeters, adminArea } = location;
  if ((coordinates || radiusMeters !== undefined) && adminArea) throw new Error('Cannot specify both coordinates and adminArea in location filter');
  if (adminArea) {
    return { field: 'adminArea', operator: 'eq', value: adminArea };
  } else if (coordinates) {
    return {
      field: 'scheduleCoordinates',
      operator: 'withinRadius',
      value: { latitude: coordinates.lat, longitude: coordinates.lng, radiusKm: (radiusMeters ?? 10000) / 1000 }
    };
  }
  return undefined;
}

/** Task 1 leaf builder -- the `filter.venueType` block, verbatim guard. */
export function buildVenueTypeCondition(venueType: string | null | undefined): QueryCondition | undefined {
  if (venueType) return { field: 'venueType', operator: 'eq', value: venueType };
  return undefined;
}

/** Task 1 leaf builder -- the `filter.isFree` block. Preserves the existing `isFree !== undefined`
 * guard exactly (not also `!== null` -- a literal `null` still produces an `eq`/`value: null`
 * condition; do not "fix" this while extracting it, see Task 1 notes). */
export function buildIsFreeCondition(isFree: boolean | null | undefined): QueryCondition | undefined {
  if (isFree !== undefined) return { field: 'isFree', operator: 'eq', value: isFree };
  return undefined;
}

/** The free-text search box: `#tag` is a hashtag match, anything else matches the event name,
 * performers or location. Shared by the plain-search path and the expression path. */
export function buildSearchCondition(search: string | null | undefined): QueryCondition | undefined {
  const trimmed = (search ?? '').trim();
  if (trimmed.startsWith('#')) {
    const tag = trimmed.slice(1).trim().toLowerCase();
    if (tag) return { field: 'hashtags', operator: 'in', value: [tag] };
    return undefined;
  }
  if (trimmed) {
    return {
      operator: 'or',
      conditions: [
        { field: 'eventName', operator: 'contains', value: trimmed },
        { field: 'performers', operator: 'contains', value: trimmed },
        { field: 'location', operator: 'contains', value: trimmed }
      ]
    };
  }
  return undefined;
}

export function buildEventsQueryCondition({
  search, types, categories, nearby, filter, currentDate, temporalFilter, timezone, expression
}: BuildEventsQueryConditionInput): QueryCondition | undefined {
  // Story 9.4a (AC2, Dev Notes decision 2): `expression` replaces `filter`/`types`/`categories`/
  // `nearby` -- while an AI filter is shown, FilterHub hides those controls. Epic 9 review (P13,
  // D2): the two controls that stay live beside it -- the search box and the Today/Upcoming toggle
  // -- are ANDed onto the compiled expression instead of being silently ignored.
  if (expression) {
    const compiled = compileFilterNodeToQueryCondition(expression, { currentDate, timezone });
    const manualConditions: QueryCondition[] = [];
    const searchCondition = buildSearchCondition(search);
    if (searchCondition) manualConditions.push(searchCondition);
    const manualTemporalCondition = buildTemporalCondition(temporalFilter, currentDate ?? new Date(), timezone);
    if (manualTemporalCondition) manualConditions.push(manualTemporalCondition);
    if (manualConditions.length === 0) return compiled;
    return scopeFilterCondition(manualConditions, compiled);
  }
  const conditions: QueryCondition[] = [];
  const now = currentDate ?? new Date();
  // DW-074: zoned "today" is used for every date-boundary computation below (the resolved
  // dateRange/dayOfWeek window, buildTemporalCondition's today/tomorrow); the notEnded `now` is
  // the same zone's wall clock (resolveZonedNowISO, Story 11.22).
  const { zonedTodayISO, zonedCurrentDate } = resolveZonedToday(now, timezone);
  if (filter) {
    const accountIdCondition = buildAccountIdCondition(filter.accountId);
    if (accountIdCondition) conditions.push(accountIdCondition);
    const typesCondition = buildTypesCondition(filter.types);
    if (typesCondition) conditions.push(typesCondition);
    const categoriesCondition = buildCategoriesCondition(filter.categories);
    if (categoriesCondition) conditions.push(categoriesCondition);
    const keywordCondition = buildKeywordCondition(filter.keyword);
    if (keywordCondition) conditions.push(keywordCondition);
    // Story 9.3: see the EventFilterInput.dayOfWeek widening note above -- the runtime value is
    // always a plain DayOfWeek-valued string/array regardless of which nominal enum produced it.
    const dateRangeAndDayOfWeekCondition = buildDateRangeAndDayOfWeekCondition(
      filter.dateRange, filter.dayOfWeek as DayOfWeek[] | DayOfWeek | string | null | undefined, zonedCurrentDate, zonedTodayISO
    );
    if (dateRangeAndDayOfWeekCondition) conditions.push(dateRangeAndDayOfWeekCondition);
    const locationCondition = buildLocationCondition(filter.location);
    if (locationCondition) conditions.push(locationCondition);
    const venueTypeCondition = buildVenueTypeCondition(filter.venueType);
    if (venueTypeCondition) conditions.push(venueTypeCondition);
    const isFreeCondition = buildIsFreeCondition(filter.isFree);
    if (isFreeCondition) conditions.push(isFreeCondition);
    const filterTemporalCondition = buildTemporalCondition(filter.temporalFilter, now, timezone);
    if (filterTemporalCondition) conditions.push(filterTemporalCondition);
  } else {
    const searchCondition = buildSearchCondition(search);
    if (searchCondition) conditions.push(searchCondition);
    if (types && types.length > 0) conditions.push({ field: 'types', operator: 'in', value: types });
    if (categories && categories.length > 0) conditions.push({ field: 'categories', operator: 'in', value: categories });
    if (nearby) conditions.push({ field: 'scheduleCoordinates', operator: 'withinRadius', value: nearby });
    const topLevelTemporalCondition = buildTemporalCondition(temporalFilter, now, timezone);
    if (topLevelTemporalCondition) conditions.push(topLevelTemporalCondition);
  }
  if (conditions.length === 0) return undefined;
  return { operator: 'and', conditions };
}
