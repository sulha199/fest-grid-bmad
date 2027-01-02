#!/usr/bin/env tsx
/**
 * Story 11.36 (`CC-261223-j4n`, Section 7 of the month-only event dates change proposal): the READ-ONLY measurement of whole-month ranges stored
 * as ordinary days, of first-of-month days a model may have invented for calendar items, and of the name quality of roundup- and
 * curator-sourced events; two blind-labelled samples; and the decision of the name rule. Three modes, run by the owner from the owner's
 * machine, one step at a time (never by a pipeline session, never on a GitHub runner):
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts sample --seed <integer> --out <directory>
 *   (the owner labels both labels files, without opening the counts file)
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts counts
 *   npx tsx scripts/measure-month-dates.ts decide --events-labels <file> --pairs-labels <file> --counts-file <file>
 *
 * `counts` and `decide` print counts only. `sample` writes three files (two labels files and a counts file) into a directory outside the
 * repository or under a folder named `private/`, and prints the sha256 of each. The script reads `DATABASE_URL` from the environment only,
 * runs in a `REPEATABLE READ, READ ONLY` transaction, refuses a role that cannot bypass row level security, and holds no write statement.
 *
 * Precision (owner decision 2026-12-25, replaces Meaning 9 of the story): `schedules.date_precision` is read. D1 counts only whole-month
 * rows stored as `day`; rows already marked `month` are counted apart. D6 is printed twice: month-only look-alikes alone, and the
 * look-alikes together with the events already marked `month`.
 *
 * D1 and D2 are separate functions that do not depend on the name-rule code, so the "day precision only" fallback would be a deletion.
 * This module imports no database connection at load: the entry point wires the real one (`openProductionConnection`).
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { eventMatchCandidates, eventMerges, eventPosts, events, posts, schedules } from '@festgrid/database';
import { activeOnly, buildActiveEventCondition } from '@festgrid/graphql-select';
import { hasVenueMatch, isWholeMonthRange, normalizeEventNameForMatch, normalizeMonthSchedule, venueTextsSamePlace } from '@festgrid/domain/events';
import { SCHEDULE_STAGES, type DatePrecision } from '@festgrid/shared-types';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { describeUnexpectedFailure } from '../src/lib/events/dedup-review-failure.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, NO_POST, RefusalError, UsageError, isAllowedOutputDirectory, pickPostUrl, seededRandom } from './measure-core-name-dedup.js';

export { EXIT_FAILED, EXIT_OK, EXIT_REFUSED };

const CHUNK = 500;
export const EVENT_SAMPLE_TOTAL = 30;
export const EVENT_SAMPLE_PER_STRATUM = 10;
export const PAIR_SAMPLE_TOTAL = 20;
export const PAIR_SAMPLE_PER_CASE = 10;
/** Fewest decidable labels (without UNSURE) the name rule needs; below it the proposal's default R2 stands. */
export const MIN_DECIDABLE_LABELS = 10;
/** AD-63 note threshold: 1% of active events. */
export const AD63_THRESHOLD_PERCENT = 1;

export const SOURCE_KINDS = ['roundup', 'curator', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const RULES = ['R1', 'R2', 'R3', 'R4'] as const;
export type Rule = (typeof RULES)[number];
/** The simpler rule wins a tie. */
export const TIE_ORDER: readonly Rule[] = ['R2', 'R1', 'R4', 'R3'];
export const STRATA = ['0-1', '2', '3+'] as const;
export type Stratum = (typeof STRATA)[number];
export const TOKEN_BUCKETS = ['0', '1', '2', '3+'] as const;
export type TokenBucket = (typeof TOKEN_BUCKETS)[number];
const KNOWN_STATUSES = ['pending', 'accepted', 'rejected', 'expired'] as const;

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Row types and small pure helpers                                                                                                      */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface MonthSchedule {
  start: string;
  end: string | null;
  precision: DatePrecision;
  startTime: string | null;
  stage: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface MonthEventRow {
  id: string;
  name: string;
  core: string | null;
  createdAt: Date;
  sourceKind: SourceKind;
  active: boolean;
  primaryPostId: string | null;
  postIds: string[];
  schedules: MonthSchedule[];
}

function isBlank(value: string | null | undefined): boolean {
  return value == null || value.trim() === '';
}

function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

function percentOf(part: number, whole: number): string {
  return whole === 0 ? 'n/a' : `${(Math.round((part * 1000) / whole) / 10).toFixed(1)}%`;
}

/** Meaning 3: `roundup` = the primary post is a roundup; `curator` = a stub that is not a roundup; `other` = the rest. */
export function sourceKindOf(groupingReason: string | null | undefined, detailLevel: string | null | undefined): SourceKind {
  if (groupingReason === 'roundup') return 'roundup';
  return detailLevel === 'stub' ? 'curator' : 'other';
}

function isListSource(kind: SourceKind): boolean {
  return kind === 'roundup' || kind === 'curator';
}

/** The name key of an event: the normalised core name, else the normalised raw name. */
export function nameKey(row: Pick<MonthEventRow, 'name' | 'core'>): string {
  return normalizeEventNameForMatch(isBlank(row.core) ? row.name : row.core!.trim());
}

export function tokensOf(key: string): string[] {
  return key.split(/\s+/).filter((token) => token.length > 0);
}

export function tokenBucket(count: number): TokenBucket {
  return count >= 3 ? '3+' : (String(count) as TokenBucket);
}

export function strataOf(count: number): Stratum {
  return count <= 1 ? '0-1' : count === 2 ? '2' : '3+';
}

export function passesNameRule(rule: Rule, tokens: number, ownLocation: boolean): boolean {
  switch (rule) {
    case 'R1':
      return tokens >= 2;
    case 'R2':
      return tokens >= 2 || ownLocation;
    case 'R3':
      return tokens >= 3 || ownLocation;
    case 'R4':
      return tokens >= 2 && ownLocation;
  }
}

export function hasOwnLocation(row: Pick<MonthEventRow, 'schedules'>): boolean {
  return row.schedules.some((s) => !isBlank(s.location));
}

export function isGeocoded(row: Pick<MonthEventRow, 'schedules'>): boolean {
  return row.schedules.some((s) => s.latitude != null && s.longitude != null);
}

/** `single`: the first to the last day of one month; `multi`: the first day of a month to the last day of a later month. */
export function classifyMonthRange(start: string, end: string | null): 'single' | 'multi' | null {
  if (end === null) return null;
  if (isWholeMonthRange(start, end)) return 'single';
  if (dayOfMonth(start) === 1 && end.slice(0, 7) > start.slice(0, 7) && normalizeMonthSchedule(end).endDate === end) return 'multi';
  return null;
}

/** A D2 row: a roundup- or curator-sourced schedule with no time and no end after the start. */
export function isInventedDayCandidate(row: Pick<MonthEventRow, 'sourceKind'>, s: MonthSchedule): boolean {
  return isListSource(row.sourceKind) && s.startTime === null && (s.end === null || s.end === s.start);
}

interface Counter {
  rows: number;
  ids: Set<string>;
}

function bump(map: Map<string, Counter>, key: string, id: string): void {
  const entry = map.get(key) ?? { rows: 0, ids: new Set<string>() };
  entry.rows += 1;
  entry.ids.add(id);
  map.set(key, entry);
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* D1: whole-month rows stored as day                                                                                                    */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface CountRow {
  key: string;
  rows: number;
  events: number;
}

export interface WholeMonthCounts {
  /** Whole-month ranges stored as `day`. */
  single: CountRow[];
  multi: CountRow[];
  /** Rows already marked `month`, of any range. */
  marked: CountRow[];
}

const D1_KEYS = [
  'total',
  'state=active',
  'state=past',
  ...SOURCE_KINDS.map((k) => `source=${k}`),
  ...SCHEDULE_STAGES.map((s) => `stage=${s}`),
  'start time=with',
  'start time=without',
];

export function countWholeMonthRows(rows: readonly MonthEventRow[]): WholeMonthCounts {
  const tables = { single: new Map<string, Counter>(), multi: new Map<string, Counter>() };
  for (const key of D1_KEYS) for (const table of Object.values(tables)) table.set(key, { rows: 0, ids: new Set() });
  const marked = new Map<string, Counter>(['total', 'state=active', 'state=past'].map((key) => [key, { rows: 0, ids: new Set() }]));
  for (const row of rows) {
    for (const s of row.schedules) {
      if (s.precision === 'month') {
        for (const key of ['total', `state=${row.active ? 'active' : 'past'}`]) bump(marked, key, row.id);
        continue;
      }
      const cls = classifyMonthRange(s.start, s.end);
      if (!cls) continue;
      const table = tables[cls];
      for (const key of ['total', `state=${row.active ? 'active' : 'past'}`, `source=${row.sourceKind}`, `stage=${s.stage}`, `start time=${s.startTime === null ? 'without' : 'with'}`]) {
        bump(table, key, row.id);
      }
    }
  }
  const out = (table: Map<string, Counter>): CountRow[] => [...table.entries()].map(([key, c]) => ({ key, rows: c.rows, events: c.ids.size }));
  return { single: out(tables.single), multi: out(tables.multi), marked: out(marked) };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* D2: invented first days                                                                                                               */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface FirstDayExcess {
  /** Index 1 to 31; index 0 is unused. */
  byDay: number[];
  mean: number;
  excess: number;
  /** Day 1 candidates by stage (a deadline row on the 1st may be a real date; the split lets the owner judge it). */
  day1ByStage: Array<[string, number]>;
}

export function countFirstDayExcess(rows: readonly MonthEventRow[], activeBaseOnly: boolean): FirstDayExcess {
  const byDay = new Array<number>(32).fill(0);
  const stages = new Map<string, number>(SCHEDULE_STAGES.map((stage) => [stage, 0]));
  for (const row of rows) {
    if (activeBaseOnly && !row.active) continue;
    for (const s of row.schedules) {
      if (!isInventedDayCandidate(row, s)) continue;
      byDay[dayOfMonth(s.start)] += 1;
      if (dayOfMonth(s.start) === 1) stages.set(s.stage, (stages.get(s.stage) ?? 0) + 1);
    }
  }
  let sum = 0;
  for (let day = 2; day <= 28; day += 1) sum += byDay[day];
  const mean = sum / 27;
  return { byDay, mean, excess: byDay[1] - mean, day1ByStage: [...stages.entries()] };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* D3: name quality                                                                                                                      */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface NameQualityCell {
  kind: SourceKind;
  tokens: TokenBucket;
  ownLocation: boolean;
  geocoded: boolean;
  n: number;
}

export interface NameQuality {
  events: Array<{ kind: SourceKind; n: number }>;
  cells: NameQualityCell[];
  drops: Array<{ kind: SourceKind; rule: Rule; n: number }>;
}

export function countNameQuality(rows: readonly MonthEventRow[], activeBaseOnly: boolean): NameQuality {
  const kinds: SourceKind[] = ['roundup', 'curator'];
  const cellMap = new Map<string, NameQualityCell>();
  const events = new Map<SourceKind, number>(kinds.map((k) => [k, 0]));
  const drops = new Map<string, number>();
  for (const kind of kinds) for (const rule of RULES) drops.set(`${kind}|${rule}`, 0);
  for (const row of rows) {
    if (!kinds.includes(row.sourceKind) || (activeBaseOnly && !row.active)) continue;
    const tokens = tokensOf(nameKey(row)).length;
    const own = hasOwnLocation(row);
    const geo = isGeocoded(row);
    events.set(row.sourceKind, events.get(row.sourceKind)! + 1);
    const key = `${row.sourceKind}|${tokenBucket(tokens)}|${own}|${geo}`;
    const cell = cellMap.get(key) ?? { kind: row.sourceKind, tokens: tokenBucket(tokens), ownLocation: own, geocoded: geo, n: 0 };
    cell.n += 1;
    cellMap.set(key, cell);
    for (const rule of RULES) if (!passesNameRule(rule, tokens, own)) drops.set(`${row.sourceKind}|${rule}`, drops.get(`${row.sourceKind}|${rule}`)! + 1);
  }
  const cells: NameQualityCell[] = [];
  for (const kind of kinds) for (const tokens of TOKEN_BUCKETS) for (const own of [false, true]) for (const geo of [false, true]) {
    cells.push(cellMap.get(`${kind}|${tokens}|${own}|${geo}`) ?? { kind, tokens, ownLocation: own, geocoded: geo, n: 0 });
  }
  return {
    events: kinds.map((kind) => ({ kind, n: events.get(kind)! })),
    cells,
    drops: kinds.flatMap((kind) => RULES.map((rule) => ({ kind, rule, n: drops.get(`${kind}|${rule}`)! }))),
  };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* D6: share                                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface ShareResult {
  activeEvents: number;
  d1ActiveEvents: number;
  d2ActiveExcess: number;
  numerator: number;
  sharePercent: number | null;
  above: boolean;
}

/** Owner decision (review round 1, 2026-12-25): a negative day-1 excess counts as 0, so the share never falls below the D1 term. */
export function countShare(activeEvents: number, d1ActiveEvents: number, d2ActiveExcess: number): ShareResult {
  const numerator = d1ActiveEvents + Math.max(0, d2ActiveExcess);
  return {
    activeEvents,
    d1ActiveEvents,
    d2ActiveExcess,
    numerator,
    sharePercent: activeEvents === 0 ? null : Math.round((numerator * 1000) / activeEvents) / 10,
    above: activeEvents > 0 && numerator * 100 > AD63_THRESHOLD_PERCENT * activeEvents,
  };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* D4 and D5: would-be month-placeholder pairs                                                                                           */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type NameRelation = 'EQUAL' | 'CONTAINMENT';

/** Meaning 5: EQUAL (same key, at least 2 tokens) or CONTAINMENT (the shorter, at least 2 tokens, is a contiguous run of the longer). */
export function nameRelationOf(keyA: string, keyB: string): NameRelation | null {
  const a = tokensOf(keyA);
  const b = tokensOf(keyB);
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 2) return null;
  if (short.length === long.length) return short.join(' ') === long.join(' ') ? 'EQUAL' : null;
  for (let i = 0; i + short.length <= long.length; i += 1) {
    if (short.every((token, j) => long[i + j] === token)) return 'CONTAINMENT';
  }
  return null;
}

export interface MonthProxy {
  row: MonthEventRow;
  month: string;
}

export function findMonthProxies(rows: readonly MonthEventRow[]): MonthProxy[] {
  const out = new Map<string, MonthProxy>();
  for (const row of rows) {
    for (const s of row.schedules) {
      const isD1 = classifyMonthRange(s.start, s.end) === 'single';
      if (isD1 || (isInventedDayCandidate(row, s) && dayOfMonth(s.start) === 1)) out.set(`${row.id}|${s.start.slice(0, 7)}`, { row, month: s.start.slice(0, 7) });
    }
  }
  return [...out.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([, proxy]) => proxy);
}

/** The dated side's qualifying months: a day inside the month that is not a whole-month row and not a roundup or curator day-1 row. */
function datedMonthsOf(row: MonthEventRow): Set<string> {
  const months = new Set<string>();
  for (const s of row.schedules) {
    if (isWholeMonthRange(s.start, s.end)) continue;
    if (isInventedDayCandidate(row, s) && dayOfMonth(s.start) === 1) continue;
    months.add(s.start.slice(0, 7));
  }
  return months;
}

function postsOf(row: MonthEventRow): Set<string> {
  const set = new Set(row.postIds);
  if (row.primaryPostId) set.add(row.primaryPostId);
  return set;
}

export function placeAnchorOf(a: MonthEventRow, b: MonthEventRow): boolean {
  if (hasVenueMatch(a.schedules, b.schedules)) return true;
  return a.schedules.some((sa) => b.schedules.some((sb) => venueTextsSamePlace(sa.location, sb.location)));
}

export interface MonthPair {
  a: MonthEventRow;
  b: MonthEventRow;
  month: string;
  case: 'D4' | 'D5';
  relation: NameRelation;
  anchor: boolean;
}

function createdBefore(x: MonthEventRow, y: MonthEventRow): boolean {
  const dx = x.createdAt.getTime();
  const dy = y.createdAt.getTime();
  return dx !== dy ? dx < dy : x.id < y.id;
}

export function buildMonthPairs(proxies: readonly MonthProxy[], rows: readonly MonthEventRow[]): MonthPair[] {
  const byMonth = new Map<string, MonthEventRow[]>();
  for (const row of rows) {
    for (const month of datedMonthsOf(row)) byMonth.set(month, [...(byMonth.get(month) ?? []), row]);
  }
  const out = new Map<string, MonthPair>();
  for (const { row: a, month } of proxies) {
    const aPosts = postsOf(a);
    const aKey = nameKey(a);
    for (const b of byMonth.get(month) ?? []) {
      if (b.id === a.id) continue;
      // one unordered pair is one pair: when both events are month proxies it is met from either side, and the first (lower proxy id) keeps it
      const key = pairLedgerKey(a.id, b.id);
      if (out.has(key)) continue;
      const bPosts = postsOf(b);
      if ([...bPosts].some((id) => aPosts.has(id))) continue;
      const relation = nameRelationOf(aKey, nameKey(b));
      if (!relation) continue;
      out.set(key, { a, b, month, case: createdBefore(a, b) ? 'D4' : 'D5', relation, anchor: placeAnchorOf(a, b) });
    }
  }
  return [...out.values()].sort((x, y) => (x.a.id !== y.a.id ? (x.a.id < y.a.id ? -1 : 1) : x.b.id < y.b.id ? -1 : x.b.id > y.b.id ? 1 : 0));
}

export interface LedgerEntry {
  suggestions: Array<{ status: string; createdAt: Date }>;
  merges: Array<{ undone: boolean }>;
}
export type Ledger = Map<string, LedgerEntry>;

export function pairLedgerKey(x: string, y: string): string {
  return x < y ? `${x}|${y}` : `${y}|${x}`;
}

/** The newest suggestion status in either direction, from the closed list, else `none`. */
export function suggestionOf(entry: LedgerEntry | undefined): string {
  const newest = [...(entry?.suggestions ?? [])].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
  if (!newest) return 'none';
  return (KNOWN_STATUSES as readonly string[]).includes(newest.status) ? newest.status : 'other';
}

export function mergeOf(entry: LedgerEntry | undefined): 'merged' | 'undone' | 'none' {
  const merges = entry?.merges ?? [];
  if (merges.some((m) => !m.undone)) return 'merged';
  return merges.length > 0 ? 'undone' : 'none';
}

export interface PairCounts {
  total: number;
  byCase: Array<[string, number]>;
  byCaseAnchor: Array<[string, number]>;
  byCaseRelation: Array<[string, number]>;
  bySuggestion: Array<[string, number]>;
  byMerge: Array<[string, number]>;
}

function tallyOf(items: readonly MonthPair[], keyOf: (p: MonthPair) => string, keys: string[]): Array<[string, number]> {
  const map = new Map<string, number>(keys.map((k) => [k, 0]));
  for (const p of items) map.set(keyOf(p), (map.get(keyOf(p)) ?? 0) + 1);
  return [...map.entries()];
}

export function countPairs(pairs: readonly MonthPair[], ledger: Ledger): PairCounts {
  const cases = ['D4', 'D5'];
  const ledgerOf = (p: MonthPair) => ledger.get(pairLedgerKey(p.a.id, p.b.id));
  return {
    total: pairs.length,
    byCase: tallyOf(pairs, (p) => p.case, cases),
    byCaseAnchor: tallyOf(pairs, (p) => `${p.case} anchor=${p.anchor ? 'yes' : 'no'}`, cases.flatMap((c) => [`${c} anchor=yes`, `${c} anchor=no`])),
    byCaseRelation: tallyOf(pairs, (p) => `${p.case} ${p.relation}`, cases.flatMap((c) => [`${c} EQUAL`, `${c} CONTAINMENT`])),
    bySuggestion: tallyOf(pairs, (p) => `suggestion ${suggestionOf(ledgerOf(p))}`, ['none', ...KNOWN_STATUSES].map((s) => `suggestion ${s}`)),
    byMerge: tallyOf(pairs, (p) => `merge ${mergeOf(ledgerOf(p))}`, ['merged', 'undone', 'none'].map((s) => `merge ${s}`)),
  };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* The printed measurement (counts only)                                                                                                 */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface Measurement {
  liveEvents: number;
  activeEvents: number;
  d1: WholeMonthCounts;
  d2All: FirstDayExcess;
  d2Active: FirstDayExcess;
  d3Active: NameQuality;
  d3All: NameQuality;
  proxies: number;
  pairs: PairCounts;
  /** Month-only look-alikes only (D1 rows stored as day plus the D2 excess). */
  d6: ShareResult;
  /** The same, with the active events already marked `month` added; each event is counted once in the first term. */
  d6WithMarked: ShareResult;
}

export function measure(rows: readonly MonthEventRow[], ledger: Ledger, pairs: readonly MonthPair[], proxies: number): Measurement {
  const d1 = countWholeMonthRows(rows);
  const d2All = countFirstDayExcess(rows, false);
  const d2Active = countFirstDayExcess(rows, true);
  const activeEvents = rows.filter((r) => r.active).length;
  const d1ActiveEvents = d1.single.find((r) => r.key === 'state=active')!.events;
  const lookAlikeOrMarked = rows.filter((r) => r.active && r.schedules.some((s) => s.precision === 'month' || classifyMonthRange(s.start, s.end) === 'single')).length;
  return {
    liveEvents: rows.length,
    activeEvents,
    d1,
    d2All,
    d2Active,
    d3Active: countNameQuality(rows, true),
    d3All: countNameQuality(rows, false),
    proxies,
    pairs: countPairs(pairs, ledger),
    d6: countShare(activeEvents, d1ActiveEvents, d2Active.excess),
    d6WithMarked: countShare(activeEvents, lookAlikeOrMarked, d2Active.excess),
  };
}

function oneDecimal(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function formatCountRows(title: string, rows: CountRow[]): string[] {
  return [title, ...rows.map((r) => `  ${r.key}: rows ${r.rows}, events ${r.events}`)];
}

function formatExcess(title: string, d: FirstDayExcess): string[] {
  const days: string[] = [];
  for (let day = 1; day <= 31; day += 1) days.push(`${day}:${d.byDay[day]}`);
  return [
    title,
    `  by day of month: ${days.join(' ')}`,
    `  day 1: ${d.byDay[1]}; mean of days 2 to 28: ${oneDecimal(d.mean)}; excess on day 1: ${oneDecimal(d.excess)} (a lower bound: a model may also invent other days)`,
    `  day 1 rows by stage: ${d.day1ByStage.map(([stage, n]) => `${stage} ${n}`).join(', ')}`,
  ];
}

function formatQuality(title: string, q: NameQuality): string[] {
  const lines = [title];
  for (const e of q.events) lines.push(`  ${e.kind}: ${e.n} events`);
  lines.push('  events by source, token count of the name, own location text, geocoded:');
  for (const c of q.cells) lines.push(`    ${c.kind} tokens=${c.tokens} own location=${c.ownLocation ? 'yes' : 'no'} geocoded=${c.geocoded ? 'yes' : 'no'}: ${c.n}`);
  lines.push('  events each rule would drop:');
  for (const d of q.drops) lines.push(`    ${d.kind} ${d.rule}: ${d.n}`);
  return lines;
}

function formatShare(title: string, firstTerm: string, d: ShareResult): string {
  const share = d.sharePercent === null ? 'n/a' : `${d.sharePercent.toFixed(1)}%`;
  const clamped = d.d2ActiveExcess < 0 ? '; a negative day 1 excess is counted as 0' : '';
  return `${title}: ${share} (distinct active events with ${firstTerm} ${d.d1ActiveEvents} + day 1 excess on the active base ${oneDecimal(d.d2ActiveExcess)}, over ${d.activeEvents} active events; an event counted by both terms makes it slightly high${clamped})`;
}

export function formatMeasurement(m: Measurement): string[] {
  const verdict = (d: ShareResult) => (d.above ? 'above' : 'not above');
  const p = m.pairs;
  const block = (title: string, rows: Array<[string, number]>) => [title, ...rows.map(([key, n]) => `  ${key}: ${n}`)];
  return [
    `live events (not deleted, not merged): ${m.liveEvents}; active events: ${m.activeEvents}`,
    'D1 whole-month rows stored as day (first to last day of one month), rows and distinct events',
    ...formatCountRows('  single month', m.d1.single),
    ...formatCountRows('  multi month (first day of a month to the last day of a later month)', m.d1.multi),
    ...formatCountRows('  rows already marked month (not counted above)', m.d1.marked),
    ...formatExcess('D2 invented first days, roundup- and curator-sourced, no time, no end after the start: all not deleted', m.d2All),
    ...formatExcess('D2 invented first days: active base', m.d2Active),
    ...formatQuality('D3 name quality of roundup- and curator-sourced events: active base', m.d3Active),
    ...formatQuality('D3 name quality: all not deleted base', m.d3All),
    `D4 and D5 month proxies (events with a whole-month row or a day-1 roundup or curator row, per month): ${m.proxies}`,
    `D4 (dated event created later) and D5 (dated event created earlier) strong-name pairs: ${p.total}`,
    ...block('  by case', p.byCase),
    ...block('  by case and place anchor', p.byCaseAnchor),
    ...block('  by case and name relation', p.byCaseRelation),
    ...block('  by existing suggestion status (newest, either direction)', p.bySuggestion),
    ...block('  by existing merge (not undone, or only undone)', p.byMerge),
    formatShare('D6 share of month-only look-alikes among active events', 'a whole-month row stored as day', m.d6),
    formatShare('D6 with the events already marked month added', 'a whole-month row stored as day or a row marked month', m.d6WithMarked),
    `AD-63 note threshold: ${AD63_THRESHOLD_PERCENT}%: look-alikes only ${verdict(m.d6)}; with marked month events ${verdict(m.d6WithMarked)}`,
  ];
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Samples                                                                                                                               */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface EventCandidate {
  row: MonthEventRow;
  tokens: number;
  stratum: Stratum;
  ownLocation: boolean;
  geocoded: boolean;
}

export function eventCandidates(rows: readonly MonthEventRow[]): EventCandidate[] {
  return rows
    .filter((r) => r.active && isListSource(r.sourceKind))
    .sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    .map((row) => {
      const tokens = tokensOf(nameKey(row)).length;
      return { row, tokens, stratum: strataOf(tokens), ownLocation: hasOwnLocation(row), geocoded: isGeocoded(row) };
    });
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function drawEventSample(candidates: readonly EventCandidate[], seed: number): EventCandidate[] {
  const random = seededRandom(seed);
  const sorted = [...candidates].sort((x, y) => (x.row.id < y.row.id ? -1 : x.row.id > y.row.id ? 1 : 0));
  if (sorted.length < EVENT_SAMPLE_TOTAL) return shuffled(sorted, random);
  const lists = STRATA.map((s) => shuffled(sorted.filter((c) => c.stratum === s), random));
  const take = lists.map((l) => Math.min(l.length, EVENT_SAMPLE_PER_STRATUM));
  let deficit = EVENT_SAMPLE_TOTAL - take.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lists.length && deficit > 0; i += 1) {
    const extra = Math.min(deficit, lists[i].length - take[i]);
    take[i] += extra;
    deficit -= extra;
  }
  return shuffled(lists.flatMap((l, i) => l.slice(0, take[i])), random);
}

export function drawPairSample(pairs: readonly MonthPair[], seed: number): MonthPair[] {
  const random = seededRandom(seed);
  const sorted = [...pairs].sort((x, y) => (x.a.id !== y.a.id ? (x.a.id < y.a.id ? -1 : 1) : x.b.id < y.b.id ? -1 : x.b.id > y.b.id ? 1 : 0));
  if (sorted.length < PAIR_SAMPLE_TOTAL) return shuffled(sorted, random);
  const d4 = shuffled(sorted.filter((p) => p.case === 'D4'), random);
  const d5 = shuffled(sorted.filter((p) => p.case === 'D5'), random);
  let take4 = Math.min(d4.length, PAIR_SAMPLE_PER_CASE);
  let take5 = Math.min(d5.length, PAIR_SAMPLE_PER_CASE);
  if (take4 < PAIR_SAMPLE_PER_CASE) take5 = Math.min(d5.length, PAIR_SAMPLE_TOTAL - take4);
  else if (take5 < PAIR_SAMPLE_PER_CASE) take4 = Math.min(d4.length, PAIR_SAMPLE_TOTAL - take5);
  return shuffled([...d4.slice(0, take4), ...d5.slice(0, take5)], random);
}

export const EVENTS_LABELS_FILE = 'month-dates-events-labels.tsv';
export const PAIRS_LABELS_FILE = 'month-dates-pairs-labels.tsv';
export const COUNTS_FILE = 'month-dates-sample-counts.tsv';
export const EVENTS_LABELS_HEADER = ['index', 'post_url', 'event_name', 'label'] as const;
export const PAIRS_LABELS_HEADER = ['index', 'a_post_url', 'a_event_name', 'b_post_url', 'b_event_name', 'label'] as const;
export const EVENTS_COUNTS_HEADER = ['index', 'event_id', 'source_kind', 'tokens', 'own_location', 'geocoded', 'stratum'] as const;
export const PAIRS_COUNTS_HEADER = ['index', 'a_event_id', 'b_event_id', 'case', 'name_relation', 'place_anchor', 'suggestion', 'merge'] as const;
export const EVENT_LABEL_VALUES = ['EVENT', 'NOT AN EVENT', 'UNSURE'] as const;
export type EventLabel = (typeof EVENT_LABEL_VALUES)[number];
export const PAIR_LABEL_VALUES = ['SAME', 'DIFFERENT', 'UNSURE'] as const;
export type PairLabel = (typeof PAIR_LABEL_VALUES)[number];

const LINE_BREAKS = new RegExp('[\t\r\n\u0085\u2028\u2029]', 'g');

/** One TSV cell: tabs and line breaks become a space, and a text a spreadsheet would run as a formula gets a leading apostrophe. */
function cell(value: string | number | boolean): string {
  const text = String(value).replace(LINE_BREAKS, ' ');
  return typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function yesNo(value: boolean): string {
  return value ? 'yes' : 'no';
}

export interface SampleFiles {
  eventsLabels: string;
  pairsLabels: string;
  counts: string;
}

export function buildSampleFiles(
  eventSample: readonly EventCandidate[],
  pairSample: readonly MonthPair[],
  urls: ReadonlyMap<string, string>,
  ledger: Ledger,
  meta: { seed: number; generated: Date; /** Candidates per stratum (the sample frame), for the weighted view of `decide`. */ strata?: Record<Stratum, number> }
): SampleFiles {
  const urlOf = (row: MonthEventRow) => urls.get(row.id) ?? NO_POST;
  const line = (cells: ReadonlyArray<string | number | boolean>) => cells.map(cell).join('\t');
  const eventsLabels = [EVENTS_LABELS_HEADER.join('\t')];
  const pairsLabels = [PAIRS_LABELS_HEADER.join('\t')];
  const counts = [`# seed=${meta.seed} events=${eventSample.length} pairs=${pairSample.length} generated=${meta.generated.toISOString()}${meta.strata ? ` strata=${STRATA.map((s) => meta.strata![s]).join(',')}` : ''}`, '# events', EVENTS_COUNTS_HEADER.join('\t')];
  eventSample.forEach((c, i) => {
    eventsLabels.push(line([i + 1, urlOf(c.row), c.row.name, '']));
    counts.push(line([i + 1, c.row.id, c.row.sourceKind, c.tokens, yesNo(c.ownLocation), yesNo(c.geocoded), c.stratum]));
  });
  counts.push('# pairs', PAIRS_COUNTS_HEADER.join('\t'));
  pairSample.forEach((p, i) => {
    const entry = ledger.get(pairLedgerKey(p.a.id, p.b.id));
    pairsLabels.push(line([i + 1, urlOf(p.a), p.a.name, urlOf(p.b), p.b.name, '']));
    counts.push(line([i + 1, p.a.id, p.b.id, p.case, p.relation, yesNo(p.anchor), suggestionOf(entry), mergeOf(entry)]));
  });
  return { eventsLabels: `${eventsLabels.join('\n')}\n`, pairsLabels: `${pairsLabels.join('\n')}\n`, counts: `${counts.join('\n')}\n` };
}

export interface FileShas {
  eventsLabelsSha: string;
  pairsLabelsSha: string;
  countsSha: string;
}

/** The output rules of the sample step; `runSample` calls it before the long production read, `writeSampleFiles` again before writing. Returns the three target paths. */
export function checkSampleOutput(directory: string, repoRoot: string): Array<[string, 'events' | 'pairs' | 'counts']> {
  if (!isAllowedOutputDirectory(directory, repoRoot)) {
    throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
  }
  if (fs.existsSync(directory) && !fs.statSync(directory).isDirectory()) throw new RefusalError('Refused: --out is not a directory.');
  const targets: Array<[string, 'events' | 'pairs' | 'counts']> = [
    [path.join(directory, EVENTS_LABELS_FILE), 'events'],
    [path.join(directory, PAIRS_LABELS_FILE), 'pairs'],
    [path.join(directory, COUNTS_FILE), 'counts'],
  ];
  if (targets.some(([file]) => fs.existsSync(file))) throw new RefusalError('Refused: a sample file already exists in --out; files are never overwritten.');
  return targets;
}

export function writeSampleFiles(directory: string, files: SampleFiles, repoRoot: string, writeFile: typeof fs.writeFileSync = fs.writeFileSync): FileShas {
  const checked = checkSampleOutput(directory, repoRoot);
  const textOf = { events: files.eventsLabels, pairs: files.pairsLabels, counts: files.counts };
  const targets: Array<[string, string]> = checked.map(([file, kind]) => [file, textOf[kind]]);
  fs.mkdirSync(directory, { recursive: true });
  const written: string[] = [];
  try {
    for (const [file, text] of targets) {
      writeFile(file, text, { flag: 'wx' });
      written.push(file);
    }
  } catch (error) {
    // never leave an orphan file: a rerun would be refused until it is deleted by hand
    for (const file of written) fs.rmSync(file, { force: true });
    throw error;
  }
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  return { eventsLabelsSha: sha(files.eventsLabels), pairsLabelsSha: sha(files.pairsLabels), countsSha: sha(files.counts) };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Parsers (strict; errors name the index only, never a URL)                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

function linesOf(text: string): string[] {
  return text.replace(/^﻿/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
}

function normalizeLabel(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s_-]+/g, ' ');
}

function parseIndex(raw: string | undefined): number {
  if (!/^\d+$/.test(raw ?? '') || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1) throw new RefusalError('Refused: a row has no valid index.');
  return Number(raw);
}

function parseLabels<T extends string>(text: string, header: readonly string[], values: readonly T[], what: string): Map<number, T> {
  const lines = linesOf(text);
  if (lines.length === 0 || lines[0].split('\t').map((c) => c.trim()).join('\t') !== header.join('\t')) throw new RefusalError(`Refused: the ${what} labels file header is not the expected one.`);
  const out = new Map<number, T>();
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    const index = parseIndex(cells[0]);
    if (out.has(index)) throw new RefusalError(`Refused: the index ${index} appears twice in the ${what} labels file.`);
    if (cells.length !== header.length) throw new RefusalError(`Refused: the ${what} labels row ${index} does not have the expected columns.`);
    const label = normalizeLabel(cells[header.length - 1]);
    if (label === '') throw new RefusalError(`Refused: the label of ${what} row ${index} is blank.`);
    if (!(values as readonly string[]).includes(label)) throw new RefusalError(`Refused: the label of ${what} row ${index} is not one of ${values.join(', ')}.`);
    out.set(index, label as T);
  }
  return out;
}

export function parseEventLabels(text: string): Map<number, EventLabel> {
  return parseLabels(text, EVENTS_LABELS_HEADER, EVENT_LABEL_VALUES, 'events');
}

export function parsePairLabels(text: string): Map<number, PairLabel> {
  return parseLabels(text, PAIRS_LABELS_HEADER, PAIR_LABEL_VALUES, 'pairs');
}

export interface CountsEventRow {
  index: number;
  sourceKind: SourceKind;
  tokens: number;
  ownLocation: boolean;
  geocoded: boolean;
  stratum: Stratum;
}

export interface CountsPairRow {
  index: number;
  case: 'D4' | 'D5';
  relation: NameRelation;
  anchor: boolean;
}

export interface CountsFile {
  seed: number;
  events: CountsEventRow[];
  pairs: CountsPairRow[];
  /** Candidates per stratum when the sample step recorded them. */
  strata?: Record<Stratum, number>;
}

function parseYesNo(value: string, index: number): boolean {
  if (value !== 'yes' && value !== 'no') throw new RefusalError(`Refused: the counts file row ${index} has a flag that is not yes or no.`);
  return value === 'yes';
}

export function parseCountsFile(text: string): CountsFile {
  const lines = linesOf(text);
  const meta = /^# seed=(\d+) events=(\d+) pairs=(\d+) generated=\S+(?: strata=(\d+),(\d+),(\d+))?$/.exec(lines[0] ?? '');
  if (!meta) throw new RefusalError('Refused: the counts file first line is not the expected one.');
  const eventsAt = lines.indexOf('# events');
  const pairsAt = lines.indexOf('# pairs');
  if (eventsAt !== 1 || pairsAt < 3 || lines[2] !== EVENTS_COUNTS_HEADER.join('\t') || lines[pairsAt + 1] !== PAIRS_COUNTS_HEADER.join('\t')) {
    throw new RefusalError('Refused: the counts file blocks or headers are not the expected ones.');
  }
  const seen = new Set<number>();
  const events: CountsEventRow[] = [];
  for (const row of lines.slice(3, pairsAt)) {
    const c = row.split('\t');
    const index = parseIndex(c[0]);
    if (c.length !== EVENTS_COUNTS_HEADER.length || !(SOURCE_KINDS as readonly string[]).includes(c[2]) || !/^\d+$/.test(c[3]) || !(STRATA as readonly string[]).includes(c[6])) {
      throw new RefusalError(`Refused: the counts file events row ${index} is malformed.`);
    }
    if (seen.has(index)) throw new RefusalError(`Refused: the index ${index} appears twice in the counts file events block.`);
    seen.add(index);
    events.push({ index, sourceKind: c[2] as SourceKind, tokens: Number(c[3]), ownLocation: parseYesNo(c[4], index), geocoded: parseYesNo(c[5], index), stratum: c[6] as Stratum });
  }
  const seenPairs = new Set<number>();
  const pairs: CountsPairRow[] = [];
  for (const row of lines.slice(pairsAt + 2)) {
    const c = row.split('\t');
    const index = parseIndex(c[0]);
    if (c.length !== PAIRS_COUNTS_HEADER.length || (c[3] !== 'D4' && c[3] !== 'D5') || (c[4] !== 'EQUAL' && c[4] !== 'CONTAINMENT')) {
      throw new RefusalError(`Refused: the counts file pairs row ${index} is malformed.`);
    }
    if (seenPairs.has(index)) throw new RefusalError(`Refused: the index ${index} appears twice in the counts file pairs block.`);
    seenPairs.add(index);
    pairs.push({ index, case: c[3], relation: c[4], anchor: parseYesNo(c[5], index) });
  }
  if (events.length !== Number(meta[2]) || pairs.length !== Number(meta[3])) throw new RefusalError('Refused: the counts file first line does not match its rows.');
  const strata = meta[4] === undefined ? {} : { strata: { '0-1': Number(meta[4]), '2': Number(meta[5]), '3+': Number(meta[6]) } as Record<Stratum, number> };
  return { seed: Number(meta[1]), events, pairs, ...strata };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Decision                                                                                                                              */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface LabelledEvent {
  label: EventLabel;
  sourceKind: SourceKind;
  tokens: number;
  ownLocation: boolean;
  stratum: Stratum;
}

export interface RuleRow {
  rule: Rule;
  notEventDropped: number;
  eventDropped: number;
  meetsLimit: boolean;
}

export interface NameRuleDecision {
  eventCount: number;
  notEventCount: number;
  unsureCount: number;
  n: number;
  table: RuleRow[];
  chosen: Rule | null;
  reason: 'few-labels' | 'most-dropped' | 'no-evidence' | 'no-rule-meets-limit';
}

/** The rule of Section 7 with integer tests: at most 1 in 10 labelled EVENT items dropped; the most NOT AN EVENT dropped wins. */
export function decideNameRule(labelled: readonly LabelledEvent[]): NameRuleDecision {
  const count = (label: EventLabel) => labelled.filter((l) => l.label === label).length;
  const eventCount = count('EVENT');
  const notEventCount = count('NOT AN EVENT');
  const decided = labelled.filter((l) => l.label !== 'UNSURE');
  const table: RuleRow[] = RULES.map((rule) => {
    const dropped = decided.filter((l) => !passesNameRule(rule, l.tokens, l.ownLocation));
    const eventDropped = dropped.filter((l) => l.label === 'EVENT').length;
    return { rule, notEventDropped: dropped.filter((l) => l.label === 'NOT AN EVENT').length, eventDropped, meetsLimit: eventDropped * 10 <= eventCount };
  });
  const base = { eventCount, notEventCount, unsureCount: count('UNSURE'), n: eventCount + notEventCount, table };
  if (base.n < MIN_DECIDABLE_LABELS) return { ...base, chosen: 'R2', reason: 'few-labels' };
  let chosen: Rule | null = null;
  let best = -1;
  for (const rule of TIE_ORDER) {
    const row = table.find((r) => r.rule === rule)!;
    if (row.meetsLimit && row.notEventDropped > best) {
      best = row.notEventDropped;
      chosen = rule;
    }
  }
  if (!chosen) return { ...base, chosen: null, reason: 'no-rule-meets-limit' };
  // no rule dropped a single NOT AN EVENT item: the tie order picked R2, the data did not
  return { ...base, chosen, reason: best === 0 ? 'no-evidence' : 'most-dropped' };
}

export interface WeightedRuleRow {
  rule: Rule;
  /** Estimated share (percent) of the whole sample frame the rule would drop, each stratum scaled to its population. */
  droppedPercent: number | null;
  /** Estimated share (percent) of EVENT items the rule would drop, same scaling. */
  eventLostPercent: number | null;
}

/** The population-weighted view (owner decision, review round 1): per stratum, labelled drops scaled by population over decided labels. Strata with no decided label are left out. */
export function weightedRuleView(labelled: readonly LabelledEvent[], strata: Record<Stratum, number>): { rows: WeightedRuleRow[]; covered: number; frame: number } {
  const parts = STRATA.map((stratum) => {
    const decided = labelled.filter((l) => l.stratum === stratum && l.label !== 'UNSURE');
    return { stratum, population: strata[stratum], decided };
  }).filter((p) => p.decided.length > 0 && p.population > 0);
  const covered = parts.reduce((sum, p) => sum + p.population, 0);
  const frame = STRATA.reduce((sum, s) => sum + strata[s], 0);
  const percent = (part: number, whole: number) => (whole === 0 ? null : Math.round((part * 1000) / whole) / 10);
  const rows = RULES.map((rule): WeightedRuleRow => {
    let dropped = 0;
    let eventDropped = 0;
    let eventTotal = 0;
    for (const p of parts) {
      const weight = p.population / p.decided.length;
      const lost = p.decided.filter((l) => !passesNameRule(rule, l.tokens, l.ownLocation));
      dropped += weight * lost.length;
      eventDropped += weight * lost.filter((l) => l.label === 'EVENT').length;
      eventTotal += weight * p.decided.filter((l) => l.label === 'EVENT').length;
    }
    return { rule, droppedPercent: percent(dropped, covered), eventLostPercent: percent(eventDropped, eventTotal) };
  });
  return { rows, covered, frame };
}

export interface LabelledPairRow {
  label: PairLabel;
  case: 'D4' | 'D5';
  anchor: boolean;
}

export function reportPairLabels(pairs: readonly LabelledPairRow[]): string[] {
  const lines = ['pair labels (prior evidence for Story 11.37, never a pass bar)'];
  for (const c of ['D4', 'D5'] as const) {
    for (const anchor of [true, false]) {
      const members = pairs.filter((p) => p.case === c && p.anchor === anchor);
      const n = (label: PairLabel) => members.filter((p) => p.label === label).length;
      lines.push(`  ${c} place anchor=${yesNo(anchor)}: SAME ${n('SAME')}, DIFFERENT ${n('DIFFERENT')}, UNSURE ${n('UNSURE')}`);
    }
  }
  lines.push(`  all: SAME ${pairs.filter((p) => p.label === 'SAME').length}, DIFFERENT ${pairs.filter((p) => p.label === 'DIFFERENT').length}, UNSURE ${pairs.filter((p) => p.label === 'UNSURE').length}`);
  return lines;
}

export function formatDecision(decision: NameRuleDecision, labelled: readonly LabelledEvent[], pairs: readonly LabelledPairRow[], strata?: Record<Stratum, number>): string[] {
  const lines = [`event labels: EVENT ${decision.eventCount}, NOT AN EVENT ${decision.notEventCount}, UNSURE ${decision.unsureCount}; n (without UNSURE) = ${decision.n}`];
  lines.push('event labels by stratum and by source kind (EVENT / NOT AN EVENT / UNSURE)');
  const triple = (list: readonly LabelledEvent[]) => `${list.filter((l) => l.label === 'EVENT').length} / ${list.filter((l) => l.label === 'NOT AN EVENT').length} / ${list.filter((l) => l.label === 'UNSURE').length}`;
  for (const s of STRATA) lines.push(`  stratum ${s}: ${triple(labelled.filter((l) => l.stratum === s))}`);
  for (const k of SOURCE_KINDS) lines.push(`  source ${k}: ${triple(labelled.filter((l) => l.sourceKind === k))}`);
  lines.push('rules (labelled NOT AN EVENT dropped, labelled EVENT dropped, EVENT drops at most 1 in 10):');
  for (const r of decision.table) lines.push(`  ${r.rule}: NOT AN EVENT dropped ${r.notEventDropped}, EVENT dropped ${r.eventDropped}, limit ${r.meetsLimit ? 'met' : 'NOT met'}`);
  lines.push('rules by stratum (NOT AN EVENT dropped / EVENT dropped, of the decided labels in that stratum; the choice below uses the totals above, not these):');
  for (const rule of RULES) {
    const cells = STRATA.map((s) => {
      const members = labelled.filter((l) => l.stratum === s && l.label !== 'UNSURE');
      const lost = members.filter((l) => !passesNameRule(rule, l.tokens, l.ownLocation));
      return `stratum ${s} ${lost.filter((l) => l.label === 'NOT AN EVENT').length} / ${lost.filter((l) => l.label === 'EVENT').length} of ${members.length}`;
    });
    lines.push(`  ${rule}: ${cells.join('; ')}`);
  }
  if (strata) {
    const view = weightedRuleView(labelled, strata);
    lines.push(`population-weighted view (frame ${view.frame} events, ${view.covered} in strata with a decided label; each stratum scaled to its population; indicative only):`);
    for (const r of view.rows) lines.push(`  ${r.rule}: drops ${r.droppedPercent === null ? 'n/a' : `${r.droppedPercent.toFixed(1)}%`} of the frame, loses ${r.eventLostPercent === null ? 'n/a' : `${r.eventLostPercent.toFixed(1)}%`} of EVENT items`);
  } else lines.push('population-weighted view: not available (the counts file has no stratum populations)');
  if (decision.reason === 'few-labels') lines.push(`NAME RULE: R2 (fewer than ${MIN_DECIDABLE_LABELS} labelled items without UNSURE, n = ${decision.n}: the proposal's default)`);
  else if (decision.reason === 'no-rule-meets-limit') lines.push('NO RULE MEETS THE LIMIT: R2 is the proposal\'s default, NOT chosen by the data; the owner decides.');
  else if (decision.reason === 'no-evidence') lines.push(`NAME RULE: ${decision.chosen} (no rule dropped a NOT AN EVENT item, so the data does not choose: the tie order picked it; the owner decides)`);
  else lines.push(`NAME RULE: ${decision.chosen} (meets the limit and drops the most NOT AN EVENT items; a tie goes to the simpler rule, order R2, R1, R4, R3)`);
  return [...lines, ...reportPairLabels(pairs)];
}

export function runDecide(command: { eventsLabels: string; pairsLabels: string; countsFile: string }, repoRoot: string): string[] {
  for (const file of [command.eventsLabels, command.pairsLabels, command.countsFile]) {
    if (!isAllowedOutputDirectory(path.dirname(path.resolve(file)), repoRoot)) throw new RefusalError('Refused: the files must be outside the repository or inside a folder named private/.');
  }
  const countsText = readInputFile(command.countsFile);
  const eventsText = readInputFile(command.eventsLabels);
  const pairsText = readInputFile(command.pairsLabels);
  const counts = parseCountsFile(countsText);
  const eventLabels = parseEventLabels(eventsText);
  const pairLabels = parsePairLabels(pairsText);
  const labelledEvents = counts.events.map((row): LabelledEvent => {
    const label = eventLabels.get(row.index);
    if (!label) throw new RefusalError(`Refused: the events row ${row.index} has no label.`);
    return { label, sourceKind: row.sourceKind, tokens: row.tokens, ownLocation: row.ownLocation, stratum: row.stratum };
  });
  for (const index of eventLabels.keys()) if (!counts.events.some((r) => r.index === index)) throw new RefusalError(`Refused: the events label index ${index} is not in the counts file.`);
  const labelledPairs = counts.pairs.map((row): LabelledPairRow => {
    const label = pairLabels.get(row.index);
    if (!label) throw new RefusalError(`Refused: the pairs row ${row.index} has no label.`);
    return { label, case: row.case, anchor: row.anchor };
  });
  for (const index of pairLabels.keys()) if (!counts.pairs.some((r) => r.index === index)) throw new RefusalError(`Refused: the pairs label index ${index} is not in the counts file.`);
  // the owner compares these with the values `sample` printed: a file edited or swapped after labelling shows here (owner decision, review round 1)
  const shas = [
    `${EVENTS_LABELS_FILE} read, sha256: ${sha256Of(eventsText)}`,
    `${PAIRS_LABELS_FILE} read, sha256: ${sha256Of(pairsText)}`,
    `${COUNTS_FILE} read, sha256: ${sha256Of(countsText)}`,
  ];
  return [...shas, ...formatDecision(decideNameRule(labelledEvents), labelledEvents, labelledPairs, counts.strata)];
}

function sha256Of(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** A missing or unreadable input is a refusal (exit 2), like every other bad input of `decide`. */
function readInputFile(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new RefusalError('Refused: an input file could not be read.');
  }
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Readers (read only)                                                                                                                   */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

function chunked<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Live events (not deleted, not merged) with their schedules and post links; `active` from the one active-event condition at `now`. */
export async function readLiveEvents(executor: DbExecutor, now: Date): Promise<MonthEventRow[]> {
  const live = and(activeOnly(events), isNull(events.mergedIntoEventId));
  const base = await executor
    .select({
      id: events.id,
      name: events.eventName,
      core: events.coreEventName,
      createdAt: events.createdAt,
      primaryPostId: events.postId,
      detailLevel: events.detailLevel,
      groupingReason: posts.groupingReason,
    })
    .from(events)
    .leftJoin(posts, eq(posts.id, events.postId))
    .where(live);
  const activeIds = new Set((await executor.select({ id: events.id }).from(events).where(buildActiveEventCondition(now.toISOString(), events))).map((r) => r.id));
  const scheduleRows = await executor
    .select({
      eventId: schedules.eventId,
      start: schedules.eventStartDate,
      end: schedules.eventEndDate,
      precision: schedules.datePrecision,
      startTime: schedules.eventStartTime,
      stage: schedules.stage,
      location: schedules.location,
      latitude: schedules.latitude,
      longitude: schedules.longitude,
    })
    .from(schedules)
    .innerJoin(events, eq(events.id, schedules.eventId))
    .where(live);
  const linkRows = await executor
    .select({ eventId: eventPosts.eventId, postId: eventPosts.postId })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(live);
  const scheduleBy = new Map<string, MonthSchedule[]>();
  for (const s of scheduleRows) {
    const list = scheduleBy.get(s.eventId) ?? [];
    list.push({ start: String(s.start), end: s.end === null ? null : String(s.end), precision: s.precision, startTime: s.startTime === null ? null : String(s.startTime), stage: String(s.stage), location: s.location, latitude: s.latitude, longitude: s.longitude });
    scheduleBy.set(s.eventId, list);
  }
  const postsBy = new Map<string, string[]>();
  for (const l of linkRows) postsBy.set(l.eventId, [...(postsBy.get(l.eventId) ?? []), l.postId]);
  return base.map((e) => ({
    id: e.id,
    name: e.name,
    core: e.core,
    createdAt: e.createdAt,
    sourceKind: sourceKindOf(e.groupingReason, e.detailLevel),
    active: activeIds.has(e.id),
    primaryPostId: e.primaryPostId,
    postIds: [...new Set(postsBy.get(e.id) ?? [])],
    schedules: scheduleBy.get(e.id) ?? [],
  }));
}

/** The suggestion and merge rows between the two events of each given pair, either direction. */
export async function readLedger(executor: DbExecutor, pairs: readonly MonthPair[]): Promise<Ledger> {
  const wanted = new Set(pairs.map((p) => pairLedgerKey(p.a.id, p.b.id)));
  const ledger: Ledger = new Map();
  const entryOf = (x: string, y: string): LedgerEntry | null => {
    const key = pairLedgerKey(x, y);
    if (!wanted.has(key)) return null;
    const entry = ledger.get(key) ?? { suggestions: [], merges: [] };
    ledger.set(key, entry);
    return entry;
  };
  const ids = [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))];
  const seenSuggestions = new Set<string>();
  const seenMerges = new Set<string>();
  for (const part of chunked(ids, CHUNK)) {
    const found = await executor
      .select({ id: eventMatchCandidates.id, eventId: eventMatchCandidates.eventId, candidateEventId: eventMatchCandidates.candidateEventId, status: eventMatchCandidates.status, createdAt: eventMatchCandidates.createdAt })
      .from(eventMatchCandidates)
      .where(or(inArray(eventMatchCandidates.eventId, part), inArray(eventMatchCandidates.candidateEventId, part)));
    for (const f of found) {
      if (seenSuggestions.has(f.id)) continue;
      seenSuggestions.add(f.id);
      entryOf(f.eventId, f.candidateEventId)?.suggestions.push({ status: String(f.status), createdAt: f.createdAt });
    }
    const merged = await executor
      .select({ id: eventMerges.id, winnerEventId: eventMerges.winnerEventId, loserEventId: eventMerges.loserEventId, undoneAt: eventMerges.undoneAt })
      .from(eventMerges)
      .where(or(inArray(eventMerges.winnerEventId, part), inArray(eventMerges.loserEventId, part)));
    for (const m of merged) {
      if (seenMerges.has(m.id)) continue;
      seenMerges.add(m.id);
      entryOf(m.winnerEventId, m.loserEventId)?.merges.push({ undone: m.undoneAt !== null });
    }
  }
  return ledger;
}

/** The post URL of each event: its primary post, else its oldest linked post, else `(no post)`. */
export async function readPostUrls(executor: DbExecutor, rows: readonly MonthEventRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(rows.map((r) => r.id))];
  const primaryIds = [...new Set(rows.flatMap((r) => (r.primaryPostId ? [r.primaryPostId] : [])))];
  const primaryUrls = new Map<string, string>();
  for (const part of chunked(primaryIds, CHUNK)) {
    for (const r of await executor.select({ id: posts.id, url: posts.postUrl }).from(posts).where(inArray(posts.id, part))) primaryUrls.set(r.id, r.url);
  }
  const linked: Array<{ eventId: string; url: string; publishedAt: Date }> = [];
  for (const part of chunked(ids, CHUNK)) {
    linked.push(
      ...(await executor
        .select({ eventId: eventPosts.eventId, url: posts.postUrl, publishedAt: posts.publishedAt })
        .from(eventPosts)
        .innerJoin(posts, eq(posts.id, eventPosts.postId))
        .where(inArray(eventPosts.eventId, part)))
    );
  }
  for (const row of rows) {
    const primaryUrl = row.primaryPostId ? primaryUrls.get(row.primaryPostId) : undefined;
    out.set(row.id, pickPostUrl(primaryUrl ? { url: primaryUrl } : null, linked.filter((l) => l.eventId === row.id)));
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Modes and the entry point                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type Command =
  | { mode: 'counts' }
  | { mode: 'sample'; seed: number; out: string }
  | { mode: 'decide'; eventsLabels: string; pairsLabels: string; countsFile: string };

export function parseArgs(argv: readonly string[]): Command {
  const [mode, ...rest] = argv;
  const allowed: Record<string, string[]> = { counts: [], sample: ['--seed', '--out'], decide: ['--events-labels', '--pairs-labels', '--counts-file'] };
  if (!mode || !Object.hasOwn(allowed, mode)) throw new UsageError('Usage: counts | sample --seed <integer> --out <directory> | decide --events-labels <file> --pairs-labels <file> --counts-file <file>');
  const flags = new Map<string, string>();
  if (rest.length % 2 !== 0) throw new UsageError(`Unknown, repeated or incomplete argument for ${mode}.`);
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i];
    const value = rest[i + 1];
    if (!allowed[mode].includes(flag) || value === undefined || flags.has(flag)) throw new UsageError(`Unknown, repeated or incomplete argument for ${mode}.`);
    flags.set(flag, value);
  }
  for (const flag of allowed[mode]) if (!flags.has(flag)) throw new UsageError(`Missing ${flag} for ${mode}.`);
  if (mode === 'counts') return { mode: 'counts' };
  if (mode === 'sample') {
    const seed = flags.get('--seed')!;
    if (!/^\d{1,10}$/.test(seed) || Number(seed) > 4294967295) throw new UsageError('--seed must be an integer from 0 to 4294967295.');
    return { mode: 'sample', seed: Number(seed), out: flags.get('--out')! };
  }
  return { mode: 'decide', eventsLabels: flags.get('--events-labels')!, pairsLabels: flags.get('--pairs-labels')!, countsFile: flags.get('--counts-file')! };
}

export interface RunIO {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
  repoRoot: string;
  /** Runs `work` in a read-only transaction that has already passed the RLS-bypass check. */
  readOnly<T>(url: string, work: (executor: DbExecutor) => Promise<T>): Promise<T>;
}

export async function runCounts(executor: DbExecutor, now: Date): Promise<string[]> {
  const rows = await readLiveEvents(executor, now);
  const proxies = findMonthProxies(rows);
  const pairs = buildMonthPairs(proxies, rows);
  const ledger = await readLedger(executor, pairs);
  return formatMeasurement(measure(rows, ledger, pairs, proxies.length));
}

export async function runSample(executor: DbExecutor, now: Date, command: { seed: number; out: string }, repoRoot: string): Promise<string[]> {
  checkSampleOutput(command.out, repoRoot); // before the long read: a used folder must not cost a whole run over the slow link
  const rows = await readLiveEvents(executor, now);
  const pairs = buildMonthPairs(findMonthProxies(rows), rows);
  const candidates = eventCandidates(rows);
  const eventSample = drawEventSample(candidates, command.seed);
  const pairSample = drawPairSample(pairs, command.seed);
  const ledger = await readLedger(executor, pairSample);
  const urls = await readPostUrls(executor, [...eventSample.map((c) => c.row), ...pairSample.flatMap((p) => [p.a, p.b])]);
  const strata = { '0-1': 0, '2': 0, '3+': 0 } as Record<Stratum, number>;
  for (const c of candidates) strata[c.stratum] += 1;
  const files = buildSampleFiles(eventSample, pairSample, urls, ledger, { seed: command.seed, generated: now, strata });
  const shas = writeSampleFiles(command.out, files, repoRoot);
  // only the seed, the sample sizes and the hashes: the candidate totals are counts, and no count is opened before the labels exist (AC 2)
  return [
    `seed: ${command.seed}`,
    `sampled events: ${eventSample.length}; sampled pairs: ${pairSample.length}`,
    `${EVENTS_LABELS_FILE} sha256: ${shas.eventsLabelsSha}`,
    `${PAIRS_LABELS_FILE} sha256: ${shas.pairsLabelsSha}`,
    `${COUNTS_FILE} sha256: ${shas.countsSha}`,
    'Label both labels files BEFORE opening the counts file or running counts; record the two labels sha256 values in the story first.',
  ];
}

export async function runMonthDates(io: RunIO): Promise<number> {
  let command: Command;
  try {
    command = parseArgs(io.argv);
    if (command.mode === 'sample' && !isAllowedOutputDirectory(command.out, io.repoRoot)) {
      throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
    }
    if (command.mode !== 'decide' && !io.env.DATABASE_URL?.trim()) throw new RefusalError('Refused: DATABASE_URL (a read-only URL with BYPASSRLS) is not set.');
  } catch (error) {
    io.error(error instanceof UsageError || error instanceof RefusalError ? error.message : 'Refused.');
    return EXIT_REFUSED;
  }
  try {
    const now = io.now();
    let lines: string[];
    if (command.mode === 'decide') lines = runDecide(command, io.repoRoot);
    else if (command.mode === 'counts') lines = await io.readOnly(io.env.DATABASE_URL!.trim(), (executor) => runCounts(executor, now));
    else {
      const sampleCommand = command;
      lines = await io.readOnly(io.env.DATABASE_URL!.trim(), (executor) => runSample(executor, now, sampleCommand, io.repoRoot));
    }
    for (const line of lines) io.log(line);
    return EXIT_OK;
  } catch (error) {
    if (error instanceof RefusalError) {
      io.error(error.message);
      return EXIT_REFUSED;
    }
    if (error instanceof DedupReviewRoleError) {
      io.error('Refused: the database role cannot bypass row level security, so every table would look empty. Use the backup_ro login.');
      return EXIT_REFUSED;
    }
    io.error(describeUnexpectedFailure(error, 'measure-month-dates'));
    return EXIT_FAILED;
  }
}

/** The real connection, opened only when the script is run: own client from `DATABASE_URL`, read-only transaction, RLS check first. */
async function openProductionConnection<T>(url: string, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  const { default: postgres } = await import('postgres');
  const { drizzle } = await import('drizzle-orm/postgres-js');
  const schema = await import('@festgrid/database');
  const { runInReadOnlyTransaction, assertRoleBypassesRls } = await import('../src/lib/events/dedup-review-export.js');
  const client = postgres(url, { max: 1, prepare: false, connect_timeout: 30 });
  try {
    return await runInReadOnlyTransaction(drizzle(client, { schema }) as never, async (executor) => {
      await assertRoleBypassesRls(executor);
      // a stalled link must fail with a message, not hold the snapshot and the connection until the OS gives up
      await executor.execute(sql`SET LOCAL statement_timeout = '30min'`);
      await executor.execute(sql`SET LOCAL idle_in_transaction_session_timeout = '30min'`);
      return work(executor);
    });
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  void runMonthDates({
    argv: process.argv.slice(2),
    env: process.env,
    now: () => new Date(),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    repoRoot: path.resolve(__dirname, '..', '..', '..'),
    readOnly: openProductionConnection,
  })
    // exitCode, not exit(): a piped stdout must drain first (the sha256 lines and counts are the whole result)
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error('measure-month-dates failed.');
      process.exitCode = EXIT_FAILED;
    });
}
