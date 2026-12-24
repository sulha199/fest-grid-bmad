#!/usr/bin/env tsx
/**
 * Story 11.32 (`CC-261223-ed3`, Section 7 of the sprint change proposal): the READ-ONLY measurement of the core event names and of the
 * registration and announcement events that sit beside a main event, a blind-labelled sample, and the route of the merge-or-link decision
 * (D2). Three modes, run by the owner from the owner's machine (never by a pipeline session, never on a GitHub runner):
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-core-name-dedup.ts counts [--include-ended]
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-core-name-dedup.ts sample --seed <integer> --out <directory> [--include-ended]
 *   npx tsx scripts/measure-core-name-dedup.ts route --labels <labels.tsv> --scores <scores.tsv>
 *
 * `counts` and `route` print counts only. `sample` writes two files (labels and scores) into a directory outside the repository or under a
 * folder named `private/`, and prints the sha256 of each. The script reads `DATABASE_URL` from the environment only, runs in a
 * `REPEATABLE READ, READ ONLY` transaction, refuses a role that cannot bypass row level security, and holds no write statement.
 *
 * This module imports no database connection at load: the entry point wires the real one (`openProductionConnection`).
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { eventMatchCandidates, eventMerges, eventPosts, events, posts, postAccountAssociations, schedules } from '@festgrid/database';
import { buildActiveEventCondition, activeOnly } from '@festgrid/graphql-select';
import {
  ACTIVITY_TYPES,
  DATE_WINDOW_DAYS,
  hasSharedEventLink,
  hasVenueMatch,
  minScheduleDayDifference,
  normalizeEventNameForMatch,
  readStoredEventLinks,
} from '@festgrid/domain/events';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { describeUnexpectedFailure } from '../src/lib/events/dedup-review-failure.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** The fill-rate period the proposal names ("events created since 2026-12-16"), as a UTC instant. */
export const FILL_RATE_SINCE = '2026-12-16T00:00:00.000Z';
export const FILL_RATE_RECENT_DAYS = 7;
/** The gate: the core is filled on at least this share (percent) of the events created in the last 7 days. */
export const FILL_RATE_GATE_PERCENT = 90;
/** "E2 above about 80%" of the non-blank cores of active events: the expected benefit on old events is low. */
export const E2_LOW_BENEFIT_PERCENT = 80;
export const MAIN_WINDOW_DAYS = 120;
export const NEAR_SIMILARITY_ABOVE = 0.5;
/** Tolerance of the date position and of the redundancy test: the matcher's own window (`DATE_WINDOW_DAYS`), imported, never copied. */
export const POSITION_TOLERANCE_DAYS = DATE_WINDOW_DAYS;
export const SAMPLE_TOTAL = 20;
export const SAMPLE_PER_TYPE = 10;
export const NOT_MATERIAL_BELOW = 5;
export const MIN_CLASS_LABELS = 5;
/** Fewest decidable labels (without UNSURE) a route needs (owner, 2026-12-24, review of Story 11.32). */
export const MIN_DECIDABLE_LABELS = 5;
/** Marker on the scores header of a TEST run (`--include-ended`): ended events are in the pair base, so the result is never the D2 route. */
export const SCOPE_SUFFIX = ' scope=ended-included';
export const TEST_RUN_NOTE = 'TEST RUN (--include-ended): ended registration and announcement events are in the pair base; M1 stays on the active base. This is not the D2 measurement and never gives a route.';
const CHUNK = 500;
const SIMILARITY_CHUNK = 1000;
const DAY_MS = 86_400_000;

export const PAIR_TYPES = ['REGISTRATION', 'ANNOUNCEMENT'] as const;
const OTHER_PAIR_TYPES = ['TECHNICAL_MEETING', 'AWARDING', 'SIDE_ACTIVITY', 'OTHER', 'RACE_PACK_COLLECTION'] as const;
const ACTIVITY_PAIR_TYPES: readonly string[] = [...PAIR_TYPES, ...OTHER_PAIR_TYPES];

export class UsageError extends Error {}
export class RefusalError extends Error {}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Row types                                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface MeasureSchedule {
  eventStartDate: string;
  eventEndDate: string | null;
  stage: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface MeasureEventRow {
  id: string;
  name: string;
  core: string | null;
  activityType: string | null;
  createdAt: Date;
  /** The stored value as read: a jsonb string holding the array (BUG-063) or the array itself. */
  links: unknown;
  primaryPostId: string | null;
  postIds: string[];
  accountIds: string[];
  schedules: MeasureSchedule[];
}

export interface LiveCoreRow {
  createdAt: Date;
  core: string | null;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Pure helpers                                                                                                                          */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

function isBlank(value: string | null | undefined): boolean {
  return value == null || value.trim() === '';
}

function foldName(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

function tokenCount(normalized: string): number {
  return normalized.split(/\s+/).filter((token) => token.length > 0).length;
}

/** `upper(trim(activity_type))`, or null for a null or blank value. */
export function canonicalActivityType(value: string | null | undefined): string | null {
  if (isBlank(value)) return null;
  return value!.trim().toUpperCase();
}

/** The text of one event the pair key and the similarity read: `COALESCE(NULLIF(trim(core), ''), event_name)`. */
export function coreOrName(row: Pick<MeasureEventRow, 'core' | 'name'>): string {
  return isBlank(row.core) ? row.name : row.core!.trim();
}

export function pairKey(row: Pick<MeasureEventRow, 'core' | 'name'>): string {
  return normalizeEventNameForMatch(coreOrName(row));
}

/**
 * How an `activity_type` value is counted and printed (AC 8). Only the eight closed values and the labels below are ever printed; a
 * variant's literal spelling is printed only when it is plain letters and underscores, any other value is `other (not printed)`.
 */
export function classifyActivityValue(value: string | null | undefined): string {
  if (value == null) return 'null';
  if (value.trim() === '') return 'blank';
  if ((ACTIVITY_TYPES as readonly string[]).includes(value)) return value;
  const canonical = value.trim().toUpperCase();
  if ((ACTIVITY_TYPES as readonly string[]).includes(canonical)) {
    return /^[A-Za-z_]{1,32}$/.test(value) ? `variant of ${canonical}: ${value}` : `variant of ${canonical}: (spelling not printed)`;
  }
  return 'other (not printed)';
}

function tally<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const item of items) out.set(keyOf(item), (out.get(keyOf(item)) ?? 0) + 1);
  return out;
}

function sortedEntries(map: Map<string, number>): Array<[string, number]> {
  return [...map.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* M1: core-name content                                                                                                                 */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface FillRate {
  total: number;
  blank: number;
}

export interface CoreContentMeasurement {
  active: number;
  blankCore: number;
  nonBlankCore: number;
  e1: number;
  e2: number;
  e2SharePercent: number | null;
  e2LowBenefit: boolean;
  coresUnderTwoTokens: number;
  /** Events created since 2026-12-16 / in the last 7 days, on the live base (not deleted, not merged) and on the active base. */
  sinceLive: FillRate;
  sinceActive: FillRate;
  recentLive: FillRate;
  recentActive: FillRate;
  gate: 'PASS' | 'FAIL' | 'NO DATA';
  gateActive: 'PASS' | 'FAIL' | 'NO DATA';
  activityActive: Array<[string, number]>;
  activityActiveRecent: Array<[string, number]>;
}

function fillRateOf(rows: readonly { core: string | null }[]): FillRate {
  return { total: rows.length, blank: rows.filter((row) => isBlank(row.core)).length };
}

export function gateOf(rate: FillRate): 'PASS' | 'FAIL' | 'NO DATA' {
  if (rate.total === 0) return 'NO DATA';
  return (rate.total - rate.blank) * 100 >= FILL_RATE_GATE_PERCENT * rate.total ? 'PASS' : 'FAIL';
}

export function measureCoreContent(activeRows: readonly MeasureEventRow[], liveRecentRows: readonly LiveCoreRow[], now: Date): CoreContentMeasurement {
  const since = Date.parse(FILL_RATE_SINCE);
  const recentSince = now.getTime() - FILL_RATE_RECENT_DAYS * DAY_MS;
  const nonBlank = activeRows.filter((row) => !isBlank(row.core));
  let e1 = 0;
  let e2 = 0;
  let underTwo = 0;
  for (const row of nonBlank) {
    if (foldName(row.core!) === foldName(row.name)) e1 += 1;
    const normalizedCore = normalizeEventNameForMatch(row.core!);
    if (normalizedCore === normalizeEventNameForMatch(row.name)) e2 += 1;
    if (tokenCount(normalizedCore) < 2) underTwo += 1;
  }
  const createdSince = (row: { createdAt: Date }, from: number) => row.createdAt.getTime() >= from;
  const activeRecent = activeRows.filter((row) => createdSince(row, recentSince));
  const recentLive = fillRateOf(liveRecentRows.filter((row) => createdSince(row, recentSince)));
  const recentActive = fillRateOf(activeRecent);
  return {
    active: activeRows.length,
    blankCore: activeRows.length - nonBlank.length,
    nonBlankCore: nonBlank.length,
    e1,
    e2,
    e2SharePercent: nonBlank.length === 0 ? null : Math.round((e2 * 1000) / nonBlank.length) / 10,
    e2LowBenefit: nonBlank.length > 0 && e2 * 100 > E2_LOW_BENEFIT_PERCENT * nonBlank.length,
    coresUnderTwoTokens: underTwo,
    sinceLive: fillRateOf(liveRecentRows.filter((row) => createdSince(row, since))),
    sinceActive: fillRateOf(activeRows.filter((row) => createdSince(row, since))),
    recentLive,
    recentActive,
    gate: gateOf(recentLive),
    gateActive: gateOf(recentActive),
    activityActive: sortedEntries(tally(activeRows, (row) => classifyActivityValue(row.activityType))),
    activityActiveRecent: sortedEntries(tally(activeRecent, (row) => classifyActivityValue(row.activityType))),
  };
}

function percent(part: number, whole: number): string {
  return whole === 0 ? 'n/a' : `${(Math.round((part * 1000) / whole) / 10).toFixed(1)}%`;
}

function fillLine(label: string, rate: FillRate): string {
  return `  ${label}: ${rate.total} events, blank core ${rate.blank}, filled ${percent(rate.total - rate.blank, rate.total)}`;
}

export function formatCoreContent(m: CoreContentMeasurement): string[] {
  const lines = [
    'M1 core-name content',
    `  active events: ${m.active}`,
    `  active events with a null or blank core: ${m.blankCore}`,
    `  non-blank cores: ${m.nonBlankCore}`,
    `  core equal to the raw name, E1 (lower case, trim, whitespace collapsed): ${m.e1}`,
    `  core equal to the raw name, E2 (after normalizeEventNameForMatch on both): ${m.e2}`,
    `  non-blank cores with fewer than 2 tokens after normalizeEventNameForMatch: ${m.coresUnderTwoTokens}`,
    'M1 events created since 2026-12-16 and in the last 7 days',
    fillLine('since 2026-12-16, live events', m.sinceLive),
    fillLine('since 2026-12-16, active events', m.sinceActive),
    fillLine('last 7 days, live events', m.recentLive),
    fillLine('last 7 days, active events', m.recentActive),
    `fill-rate gate (core filled on at least ${FILL_RATE_GATE_PERCENT}% of events created in the last 7 days): ${m.gate} (live events); active-events base: ${m.gateActive}`,
    `E2 share of active events with a core: ${m.e2SharePercent === null ? 'n/a' : `${m.e2SharePercent.toFixed(1)}%`}${m.e2LowBenefit ? '; expected benefit on old events is low' : ''}`,
    'M1 activity_type over active events',
    ...m.activityActive.map(([key, n]) => `  ${key}: ${n}`),
    'M1 activity_type over active events created in the last 7 days',
    ...m.activityActiveRecent.map(([key, n]) => `  ${key}: ${n}`),
  ];
  return lines;
}

export interface LedgerCounts {
  /** `event_match_candidates` rows by window, status and resolved_via (null as `none`). */
  suggestions: Array<{ windowDays: number; status: string; resolvedVia: string; n: number }>;
  /** `event_merges` rows created in the window and not undone. */
  merges: Array<{ windowDays: number; n: number }>;
  /** Item 8: events of each type merged away (loser side) and not undone, all time, once per event. */
  mergedAway: Array<{ type: string; n: number }>;
}

export function formatLedger(ledger: LedgerCounts): string[] {
  const lines = ['M1 ground-truth volume (rows created in the window)'];
  for (const windowDays of [30, 90]) {
    const rows = ledger.suggestions.filter((row) => row.windowDays === windowDays);
    lines.push(`  event_match_candidates, last ${windowDays} days: ${rows.reduce((sum, row) => sum + row.n, 0)}`);
    for (const row of rows) lines.push(`    status=${row.status} resolved_via=${row.resolvedVia}: ${row.n}`);
    lines.push(`  event_merges not undone, last ${windowDays} days: ${ledger.merges.find((row) => row.windowDays === windowDays)?.n ?? 0}`);
  }
  lines.push('M1 already-merged registration and announcement events (merged into another event, merge not undone, all time, counted once per event)');
  for (const type of PAIR_TYPES) lines.push(`  ${type}: ${ledger.mergedAway.find((row) => row.type === type)?.n ?? 0}`);
  return lines;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* M2: pairs                                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type PairClass = 'EXACT' | 'NEAR';
export type AccountRelation = 'SAME_ACCOUNT' | 'SHARED_LINK' | 'BOTH' | 'NEITHER';
export type PostRelation = 'SAME_POST' | 'DIFFERENT_POSTS';
export type GapBucket = '0-2' | '3-14' | '15-90' | 'over-90';
export type Position = 'BEFORE' | 'OVERLAP' | 'AFTER';
export type Place = 'VENUE_MATCH' | 'DIFFERENT' | 'UNKNOWN';
export type Redundant = 'YES' | 'NO';

export interface MeasuredPair {
  a: MeasureEventRow;
  m: MeasureEventRow;
  cls: PairClass;
  aType: string;
  account: AccountRelation;
  post: PostRelation;
  gap: GapBucket;
  position: Position;
  place: Place;
  redundant: Redundant;
}

export function gapBucketOf(days: number): GapBucket {
  if (days <= 2) return '0-2';
  if (days <= 14) return '3-14';
  if (days <= 90) return '15-90';
  return 'over-90';
}

function spanOf(rows: readonly MeasureSchedule[]): { start: number; end: number } {
  let start = Infinity;
  let end = -Infinity;
  for (const s of rows) {
    start = Math.min(start, dayNumber(s.eventStartDate));
    end = Math.max(end, dayNumber(s.eventEndDate ?? s.eventStartDate));
  }
  return { start, end };
}

export function positionOf(a: readonly MeasureSchedule[], m: readonly MeasureSchedule[]): Position {
  const spanA = spanOf(a);
  const spanM = spanOf(m);
  if (spanM.start - spanA.end > POSITION_TOLERANCE_DAYS) return 'BEFORE';
  if (spanA.start - spanM.end > POSITION_TOLERANCE_DAYS) return 'AFTER';
  return 'OVERLAP';
}

function hasPlaceData(rows: readonly MeasureSchedule[]): boolean {
  return rows.some((s) => !isBlank(s.location) || (s.latitude != null && s.longitude != null));
}

export function placeOf(a: readonly MeasureSchedule[], m: readonly MeasureSchedule[]): Place {
  if (hasVenueMatch([...a], [...m])) return 'VENUE_MATCH';
  return hasPlaceData(a) && hasPlaceData(m) ? 'DIFFERENT' : 'UNKNOWN';
}

export function redundantOf(aType: string, a: readonly MeasureSchedule[], m: readonly MeasureSchedule[]): Redundant {
  const stage = aType === 'REGISTRATION' ? 'registration' : aType === 'ANNOUNCEMENT' ? 'announcement' : null;
  if (!stage) return 'NO';
  const spanA = spanOf(a);
  return m.some((s) => {
    if (s.stage !== stage) return false;
    const start = dayNumber(s.eventStartDate);
    const end = dayNumber(s.eventEndDate ?? s.eventStartDate);
    return start >= spanA.start - POSITION_TOLERANCE_DAYS && end <= spanA.end + POSITION_TOLERANCE_DAYS;
  })
    ? 'YES'
    : 'NO';
}

export function accountRelationOf(a: MeasureEventRow, m: MeasureEventRow): AccountRelation {
  const mAccounts = new Set(m.accountIds);
  const sameAccount = a.accountIds.some((id) => mAccounts.has(id));
  const sharedLink = hasSharedEventLink(readStoredEventLinks(a.links), readStoredEventLinks(m.links));
  if (sameAccount && sharedLink) return 'BOTH';
  if (sameAccount) return 'SAME_ACCOUNT';
  return sharedLink ? 'SHARED_LINK' : 'NEITHER';
}

export function postRelationOf(a: MeasureEventRow, m: MeasureEventRow): PostRelation {
  const mPosts = new Set(m.postIds);
  return a.postIds.some((id) => mPosts.has(id)) ? 'SAME_POST' : 'DIFFERENT_POSTS';
}

export interface CandidatePair {
  a: MeasureEventRow;
  m: MeasureEventRow;
  exact: boolean;
}

export function candidateKey(a: MeasureEventRow, m: MeasureEventRow): string {
  return `${a.id}|${m.id}`;
}

function withinMainWindow(a: MeasureEventRow, m: MeasureEventRow): boolean {
  return a.schedules.some((sa) => m.schedules.some((sm) => Math.abs(dayNumber(sa.eventStartDate) - dayNumber(sm.eventStartDate)) <= MAIN_WINDOW_DAYS));
}

/** Every (A, M) pair inside the 120-day window with its EXACT flag; the NEAR test needs the database similarity, so it comes later. */
export function findCandidatePairs(activityRows: readonly MeasureEventRow[], mainRows: readonly MeasureEventRow[]): CandidatePair[] {
  const out: CandidatePair[] = [];
  const mainKeys = mainRows.map((m) => pairKey(m));
  for (const a of activityRows) {
    if (a.schedules.length === 0 || !ACTIVITY_PAIR_TYPES.includes(canonicalActivityType(a.activityType) ?? '')) continue;
    const keyA = pairKey(a);
    const exactEligible = tokenCount(keyA) >= 2;
    mainRows.forEach((m, i) => {
      if (m.id === a.id || m.schedules.length === 0 || !withinMainWindow(a, m)) return;
      out.push({ a, m, exact: exactEligible && keyA === mainKeys[i] });
    });
  }
  return out;
}

export function buildPairs(
  activityRows: readonly MeasureEventRow[],
  mainRows: readonly MeasureEventRow[],
  similarityOf: (a: MeasureEventRow, m: MeasureEventRow) => number
): MeasuredPair[] {
  const out: MeasuredPair[] = [];
  for (const { a, m, exact } of findCandidatePairs(activityRows, mainRows)) {
    const cls: PairClass | null = exact ? 'EXACT' : similarityOf(a, m) > NEAR_SIMILARITY_ABOVE ? 'NEAR' : null;
    if (!cls) continue;
    const aType = canonicalActivityType(a.activityType)!;
    out.push({
      a,
      m,
      cls,
      aType,
      account: accountRelationOf(a, m),
      post: postRelationOf(a, m),
      gap: gapBucketOf(minScheduleDayDifference(a.schedules, m.schedules)),
      position: positionOf(a.schedules, m.schedules),
      place: placeOf(a.schedules, m.schedules),
      redundant: redundantOf(aType, a.schedules, m.schedules),
    });
  }
  return out.sort(comparePairs);
}

function comparePairs(x: { a: { id: string }; m: { id: string } }, y: { a: { id: string }; m: { id: string } }): number {
  if (x.a.id !== y.a.id) return x.a.id < y.a.id ? -1 : 1;
  return x.m.id < y.m.id ? -1 : x.m.id > y.m.id ? 1 : 0;
}

export function isEligible(pair: MeasuredPair): boolean {
  return pair.cls === 'EXACT' && (PAIR_TYPES as readonly string[]).includes(pair.aType) && pair.account !== 'NEITHER' && pair.post === 'DIFFERENT_POSTS';
}

export interface PairCounts {
  byKey: Array<[string, number]>;
  byGap: Array<[string, number]>;
  byPlace: Array<[string, number]>;
  byRedundant: Array<[string, number]>;
  otherTypes: Array<[string, number]>;
  eligible: number;
  samePostExact: number;
  eligibleAEventsWithMany: number;
}

export function countPairs(pairs: readonly MeasuredPair[]): PairCounts {
  const main = pairs.filter((p) => (PAIR_TYPES as readonly string[]).includes(p.aType));
  const eligible = pairs.filter(isEligible);
  const perA = tally(eligible, (p) => p.a.id);
  return {
    byKey: sortedEntries(tally(main, (p) => `${p.cls} ${p.aType} ${p.account} ${p.post} ${p.position}`)),
    byGap: sortedEntries(tally(main, (p) => `${p.cls} ${p.gap}`)),
    byPlace: sortedEntries(tally(main, (p) => `${p.cls} ${p.place}`)),
    byRedundant: sortedEntries(tally(main, (p) => `${p.cls} ${p.redundant}`)),
    otherTypes: sortedEntries(tally(pairs.filter((p) => !(PAIR_TYPES as readonly string[]).includes(p.aType)), (p) => `${p.aType} ${p.cls}`)),
    eligible: eligible.length,
    samePostExact: main.filter((p) => p.cls === 'EXACT' && p.post === 'SAME_POST').length,
    eligibleAEventsWithMany: [...perA.values()].filter((n) => n > 1).length,
  };
}

export function formatPairCounts(counts: PairCounts, activeByType: ReadonlyMap<string, number>): string[] {
  const block = (title: string, rows: Array<[string, number]>) => [title, ...rows.map(([key, n]) => `  ${key}: ${n}`)];
  return [
    'M2 registration and announcement pairs (EXACT and NEAR)',
    ...block('  by class, A type, account, post and date position', counts.byKey),
    ...block('  by class and gap bucket (days)', counts.byGap),
    ...block('  by class and place', counts.byPlace),
    ...block('  by class and redundant', counts.byRedundant),
    `eligible pairs (EXACT, account not NEITHER, DIFFERENT_POSTS): ${counts.eligible}`,
    `EXACT pairs on the SAME_POST (an extraction issue, not labelled): ${counts.samePostExact}`,
    `A events with more than one eligible pair: ${counts.eligibleAEventsWithMany}`,
    'M2 other activity types (counts only, no decision; RACE_PACK_COLLECTION is for reference, Story 11.10 handles it)',
    ...OTHER_PAIR_TYPES.map(
      (type) =>
        `  ${type}: active events ${activeByType.get(type) ?? 0}, EXACT pairs ${counts.otherTypes.find(([k]) => k === `${type} EXACT`)?.[1] ?? 0}, NEAR pairs ${counts.otherTypes.find(([k]) => k === `${type} NEAR`)?.[1] ?? 0}`
    ),
  ];
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Sample                                                                                                                                */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

/** A small seeded generator (mulberry32), so the same data and seed give the same sample. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function drawSample(eligible: readonly MeasuredPair[], seed: number): MeasuredPair[] {
  const random = seededRandom(seed);
  const sorted = [...eligible].sort(comparePairs);
  if (sorted.length < SAMPLE_TOTAL) return shuffled(sorted, random);
  const registration = shuffled(sorted.filter((p) => p.aType === 'REGISTRATION'), random);
  const announcement = shuffled(sorted.filter((p) => p.aType === 'ANNOUNCEMENT'), random);
  let takeRegistration = Math.min(registration.length, SAMPLE_PER_TYPE);
  let takeAnnouncement = Math.min(announcement.length, SAMPLE_PER_TYPE);
  if (takeRegistration < SAMPLE_PER_TYPE) takeAnnouncement = Math.min(announcement.length, SAMPLE_TOTAL - takeRegistration);
  else if (takeAnnouncement < SAMPLE_PER_TYPE) takeRegistration = Math.min(registration.length, SAMPLE_TOTAL - takeAnnouncement);
  return shuffled([...registration.slice(0, takeRegistration), ...announcement.slice(0, takeAnnouncement)], random);
}

export const LABELS_FILE = 'core-name-d2-labels.tsv';
export const SCORES_FILE = 'core-name-d2-scores.tsv';
/** A TEST run (`--include-ended`) writes its own names, so its labels are not mistaken for the ones of the real sample. */
export const TEST_LABELS_FILE = 'core-name-d2-test-labels.tsv';
export const TEST_SCORES_FILE = 'core-name-d2-test-scores.tsv';
export const LABELS_HEADER = ['index', 'a_post_url', 'a_event_name', 'm_post_url', 'm_event_name', 'label'] as const;
export const SCORES_HEADER = ['index', 'a_event_id', 'm_event_id', 'a_type', 'class', 'account', 'post', 'gap_bucket', 'a_position', 'place', 'redundant', 'matcher_row'] as const;
export const NO_POST = '(no post)';
export const LABEL_VALUES = ['SAME', 'ACTIVITY', 'UNRELATED', 'UNSURE'] as const;
export type Label = (typeof LABEL_VALUES)[number];

function cell(value: string): string {
  return value.replace(/[\t\r\n]/g, ' ');
}

export interface SamplePost {
  url: Map<string, string>;
  matcher: Map<string, string>;
}

export function buildSampleFiles(sample: readonly MeasuredPair[], info: SamplePost, meta: { seed: number; eligible: number; generated: Date; includeEnded?: boolean }): { labels: string; scores: string } {
  const urlOf = (row: MeasureEventRow) => info.url.get(row.id) ?? NO_POST;
  const labels = [LABELS_HEADER.join('\t')];
  const scores = [`# seed=${meta.seed} eligible=${meta.eligible} sampled=${sample.length} generated=${meta.generated.toISOString()}${meta.includeEnded ? SCOPE_SUFFIX : ''}`, SCORES_HEADER.join('\t')];
  sample.forEach((pair, i) => {
    const index = i + 1;
    labels.push([index, urlOf(pair.a), pair.a.name, urlOf(pair.m), pair.m.name, ''].map((v) => cell(String(v))).join('\t'));
    scores.push(
      [index, pair.a.id, pair.m.id, pair.aType, pair.cls, pair.account, pair.post, pair.gap, pair.position, pair.place, pair.redundant, info.matcher.get(candidateKey(pair.a, pair.m)) ?? 'none']
        .map((v) => cell(String(v)))
        .join('\t')
    );
  });
  return { labels: `${labels.join('\n')}\n`, scores: `${scores.join('\n')}\n` };
}

/** The post URL of an event: its primary post, else its oldest linked post by `published_at`, else `(no post)`. */
export function pickPostUrl(primary: { url: string } | null, linked: ReadonlyArray<{ url: string; publishedAt: Date }>): string {
  if (primary) return primary.url;
  const oldest = [...linked].sort((x, y) => x.publishedAt.getTime() - y.publishedAt.getTime())[0];
  return oldest ? oldest.url : NO_POST;
}

function nearestExistingRealpath(target: string): string {
  let current = path.resolve(target);
  const tail: string[] = [];
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    tail.unshift(path.basename(current));
    current = parent;
  }
  const real = fs.existsSync(current) ? fs.realpathSync(current) : current;
  return path.join(real, ...tail);
}

/** A private directory is outside the repository, or inside it under a path segment named `private` (gitignored). */
export function isAllowedOutputDirectory(directory: string, repoRoot: string): boolean {
  const target = nearestExistingRealpath(directory);
  const root = nearestExistingRealpath(repoRoot);
  const relative = path.relative(root, target);
  if (relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))) {
    return relative.split(path.sep).includes('private');
  }
  return true;
}

export function writeSampleFiles(directory: string, files: { labels: string; scores: string }, repoRoot: string, includeEnded = false): { labelsSha: string; scoresSha: string } {
  if (!isAllowedOutputDirectory(directory, repoRoot)) {
    throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
  }
  const labelsPath = path.join(directory, includeEnded ? TEST_LABELS_FILE : LABELS_FILE);
  const scoresPath = path.join(directory, includeEnded ? TEST_SCORES_FILE : SCORES_FILE);
  if (fs.existsSync(labelsPath) || fs.existsSync(scoresPath)) {
    throw new RefusalError('Refused: a sample file already exists in --out; files are never overwritten.');
  }
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(labelsPath, files.labels, { flag: 'wx' });
  try {
    fs.writeFileSync(scoresPath, files.scores, { flag: 'wx' });
  } catch (error) {
    // never leave an orphan labels file: a rerun would be refused until it is deleted by hand
    fs.rmSync(labelsPath, { force: true });
    throw error;
  }
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  return { labelsSha: sha(files.labels), scoresSha: sha(files.scores) };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Route                                                                                                                                 */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface ScoreRow {
  index: number;
  aType: string;
  cls: string;
  account: string;
  post: string;
  gap: string;
  position: string;
  place: string;
  redundant: string;
  matcherRow: string;
}

export interface ScoresFile {
  seed: number;
  eligible: number;
  sampled: number;
  /** True for a TEST run (`--include-ended`): the route mode refuses to give a route for it. */
  includeEnded: boolean;
  rows: ScoreRow[];
}

export function parseLabelsFile(text: string): Map<number, Label> {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0 || lines[0].split('\t').map((c) => c.trim()).join('\t') !== LABELS_HEADER.join('\t')) throw new RefusalError('Refused: the labels file header is not the expected one.');
  const out = new Map<number, Label>();
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    const index = Number(cells[0]);
    if (!/^\d+$/.test(cells[0] ?? '') || !Number.isSafeInteger(index) || index < 1) throw new RefusalError('Refused: a labels row has no valid index.');
    if (out.has(index)) throw new RefusalError(`Refused: the index ${index} appears twice in the labels file.`);
    if (cells.length < 5 || cells.length > 6) throw new RefusalError(`Refused: the labels row ${index} does not have the expected columns.`);
    const label = (cells[5] ?? '').trim().toUpperCase();
    if (label === '') throw new RefusalError(`Refused: the label of row ${index} is blank.`);
    if (!(LABEL_VALUES as readonly string[]).includes(label)) throw new RefusalError(`Refused: the label of row ${index} is not SAME, ACTIVITY, UNRELATED or UNSURE.`);
    out.set(index, label as Label);
  }
  return out;
}

export function parseScoresFile(text: string): ScoresFile {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  const meta = /^# seed=(\d+) eligible=(\d+) sampled=(\d+) generated=\S+( scope=ended-included)?$/.exec(lines[0] ?? '');
  if (!meta) throw new RefusalError('Refused: the scores file first line is not the expected one.');
  if (lines[1] !== SCORES_HEADER.join('\t')) throw new RefusalError('Refused: the scores file header is not the expected one.');
  const rows: ScoreRow[] = [];
  const seen = new Set<number>();
  for (const line of lines.slice(2)) {
    const c = line.split('\t');
    const index = Number(c[0]);
    if (c.length !== SCORES_HEADER.length || !/^\d+$/.test(c[0]) || index < 1) throw new RefusalError('Refused: a scores row is malformed.');
    if (seen.has(index)) throw new RefusalError(`Refused: the index ${index} appears twice in the scores file.`);
    seen.add(index);
    rows.push({ index, aType: c[3], cls: c[4], account: c[5], post: c[6], gap: c[7], position: c[8], place: c[9], redundant: c[10], matcherRow: c[11] });
  }
  if (rows.length !== Number(meta[3])) throw new RefusalError('Refused: the scores file row count does not match its first line.');
  const eligibleCount = Number(meta[2]);
  const sampledCount = Number(meta[3]);
  if (sampledCount > eligibleCount || sampledCount !== Math.min(eligibleCount, SAMPLE_TOTAL)) {
    throw new RefusalError('Refused: the scores file first line is inconsistent (sampled does not follow from eligible).');
  }
  return { seed: Number(meta[1]), eligible: Number(meta[2]), sampled: Number(meta[3]), includeEnded: meta[4] !== undefined, rows };
}

export interface LabelledPair {
  index: number;
  label: Label;
  position: string;
  place: string;
  redundant: string;
}

export function joinLabels(labels: Map<number, Label>, scores: ScoresFile): LabelledPair[] {
  const known = new Set(scores.rows.map((row) => row.index));
  for (const index of labels.keys()) if (!known.has(index)) throw new RefusalError(`Refused: the label index ${index} is not in the scores file.`);
  return scores.rows.map((row) => {
    const label = labels.get(row.index);
    if (!label) throw new RefusalError(`Refused: the scores row ${row.index} has no label.`);
    return { index: row.index, label, position: row.position, place: row.place, redundant: row.redundant };
  });
}

export type Route = 'NOT MATERIAL' | 'NO ROUTE' | 'LEAVE SEPARATE' | 'MERGE' | 'LINK' | 'BOTH' | 'NO SEPARATING COLUMN';

export interface ClassCounts {
  column: 'a_position' | 'place' | 'redundant';
  value: string;
  n: number;
  same: number;
  activity: number;
  unrelated: number;
  route: 'MERGE' | 'LINK';
}

export interface RouteDecision {
  route: Route;
  n: number;
  counts: Record<Label, number>;
  /** For BOTH and NO SEPARATING COLUMN: every class of every column, with the route the class would take. */
  table: ClassCounts[];
  splitColumn: ClassCounts['column'] | null;
}

const SPLIT_COLUMNS: ReadonlyArray<{ column: ClassCounts['column']; of: (p: LabelledPair) => string }> = [
  { column: 'a_position', of: (p) => p.position },
  { column: 'place', of: (p) => p.place },
  { column: 'redundant', of: (p) => p.redundant },
];

/** The rule of Section 7, in its order, with integer percentage tests. `eligible` is the production count from the scores header. */
export function decideD2Route(labelled: readonly LabelledPair[], eligible: number): RouteDecision {
  const counts: Record<Label, number> = { SAME: 0, ACTIVITY: 0, UNRELATED: 0, UNSURE: 0 };
  for (const p of labelled) counts[p.label] += 1;
  const n = labelled.length - counts.UNSURE;
  const done = (route: Route, table: ClassCounts[] = [], splitColumn: ClassCounts['column'] | null = null): RouteDecision => ({ route, n, counts, table, splitColumn });
  if (eligible < NOT_MATERIAL_BELOW) return done('NOT MATERIAL');
  if (n < MIN_DECIDABLE_LABELS) return done('NO ROUTE');
  if (counts.UNRELATED * 100 >= 30 * n) return done('LEAVE SEPARATE');
  if (counts.SAME * 100 >= 80 * n && counts.UNRELATED === 0) return done('MERGE');
  if (counts.ACTIVITY * 100 >= 50 * n) return done('LINK');
  const table: ClassCounts[] = [];
  let splitColumn: ClassCounts['column'] | null = null;
  for (const { column, of } of SPLIT_COLUMNS) {
    const decided = labelled.filter((p) => p.label !== 'UNSURE');
    const values = [...new Set(decided.map(of))].sort();
    const rows: ClassCounts[] = values.map((value) => {
      const members = decided.filter((p) => of(p) === value);
      const same = members.filter((p) => p.label === 'SAME').length;
      const unrelated = members.filter((p) => p.label === 'UNRELATED').length;
      const qualifies = members.length >= MIN_CLASS_LABELS && same * 100 >= 80 * members.length && unrelated === 0;
      return { column, value, n: members.length, same, activity: members.filter((p) => p.label === 'ACTIVITY').length, unrelated, route: qualifies ? 'MERGE' : 'LINK' };
    });
    table.push(...rows);
    if (splitColumn === null && rows.some((r) => r.route === 'MERGE')) splitColumn = column;
  }
  return done(splitColumn ? 'BOTH' : 'NO SEPARATING COLUMN', table, splitColumn);
}

/** The Section 7 table rows, verbatim (a test compares each cell with the proposal file). */
export const ROUTE_DOCUMENT_CHANGES: Record<'MERGE' | 'LINK' | 'BOTH' | 'LEAVE SEPARATE' | 'NOT MATERIAL', { ad30: string; ad63: string; prd: string; followUp: string }> = {
  MERGE: {
    ad30: 'Rule 7 rule B gate (c): `REGISTRATION` and `ANNOUNCEMENT` against null or `NONE` become compatible, still capped at `mid` (a moderator merges); the BUG-063 deadline-post note is confirmed and generalised. Rule 9: a merge whose loser has `activity_type` `REGISTRATION` or `ANNOUNCEMENT` restages each copied schedule whose stage is `event` or `other` to `registration` or `announcement` (never over a moderator-set stage; the Story 11.10 `preparation` precedent).',
    ad63: 'Rule 2 and Q1: a `REGISTRATION` or `ANNOUNCEMENT` event with a same-account main event is dedup material (merged), not an ACTIVITY member; Rule 6 and Story 13.2 drop the two types from the hiding list (left: `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`).',
    prd: '3.20 "Kinds" and "Types that can be hidden" lose the two types; 3.7 rule 4 ("registration windows are schedules of the event, never separate events") already says this and stands.',
    followUp: 'One small Full story for the Rule 9 restage, before any such merge is accepted; the gate (c) change in Story 11.31 (its AC 5). Optional later: an 11.10-style additive path for these types (not in stage 1).',
  },
  LINK: {
    ad30: 'Rule 7: a `REGISTRATION` or `ANNOUNCEMENT` event and its main event are not duplicates; rule B never lifts them; the BUG-063 shared-link path still queues them at `mid`, a moderator rejects with a new decision clue code (activity of the main event; a code change in `dedup-decision-clues.ts`), and the AI floor refuses pairs whose activity types differ (AD-45 Rule 3 clause). The deadline-post note is narrowed: a deadline that is a schedule of the main post stays one event; a separate registration *event* is linked.',
    ad63: "Q1's recommendation is confirmed for these types (activity type other than `NONE`: the ACTIVITY group of the main event); Rule 6 unchanged.",
    prd: '3.7 rule 4 gains: "a registration or announcement post that is stored as its own event is linked to its main event as an activity (Section 3.20), not merged"; 3.20 unchanged.',
    followUp: 'One small story: the clue code and the floor clause.',
  },
  BOTH: {
    ad30: 'As MERGE for the merge class and as LINK for the rest; the class boundary is written with the observable column in Rule 7 and Rule 9.',
    ad63: 'Rule 2 and Rule 6 name the class boundary.',
    prd: '3.7 rule 4 and 3.20 name the boundary.',
    followUp: 'Both follow-ups, limited to their class.',
  },
  'LEAVE SEPARATE': { ad30: 'No change.', ad63: 'Rule 3 note on the ACTIVITY window.', prd: 'None.', followUp: 'None.' },
  'NOT MATERIAL': { ad30: 'No change.', ad63: 'Counts in Status; Q1 recommendation stands.', prd: 'None.', followUp: 'None.' },
};

export function formatRoute(decision: RouteDecision, eligible: number): string[] {
  const lines = [
    `eligible pairs on production (scores header): ${eligible}`,
    `labels: SAME ${decision.counts.SAME}, ACTIVITY ${decision.counts.ACTIVITY}, UNRELATED ${decision.counts.UNRELATED}, UNSURE ${decision.counts.UNSURE}; n (without UNSURE) = ${decision.n}`,
  ];
  if (decision.route === 'NO ROUTE') return [...lines, `NO ROUTE: no decidable labels (fewer than ${MIN_DECIDABLE_LABELS} labels without UNSURE; floor ${MIN_DECIDABLE_LABELS})`];
  lines.push(`ROUTE: ${decision.route}${decision.splitColumn ? ` (split by ${decision.splitColumn}; classes that qualify take MERGE, every other class takes LINK)` : ''}`);
  if (decision.table.length > 0) {
    lines.push('classes (column, value, labelled n, SAME, ACTIVITY, UNRELATED, route the class takes):');
    for (const r of decision.table) lines.push(`  ${r.column} ${r.value}: n=${r.n} SAME=${r.same} ACTIVITY=${r.activity} UNRELATED=${r.unrelated} -> ${r.route}`);
  }
  if (decision.route === 'NO SEPARATING COLUMN') return [...lines, 'No column separates: nothing changes; the owner decides with the table above.'];
  const docs = ROUTE_DOCUMENT_CHANGES[decision.route];
  return [...lines, 'document changes this route requires (Section 7 table; this script edits no document):', `  AD-30: ${docs.ad30}`, `  AD-63: ${docs.ad63}`, `  PRD: ${docs.prd}`, `  Follow-up: ${docs.followUp}`];
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Readers (read only)                                                                                                                   */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

function chunked<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type BaseEvent = Pick<MeasureEventRow, 'id' | 'name' | 'core' | 'activityType' | 'createdAt' | 'links' | 'primaryPostId'>;

const baseColumns = {
  id: events.id,
  name: events.eventName,
  core: events.coreEventName,
  activityType: events.activityType,
  createdAt: events.createdAt,
  links: events.links,
  primaryPostId: events.postId,
};

export async function readActiveEvents(executor: DbExecutor, now: Date): Promise<BaseEvent[]> {
  return executor.select(baseColumns).from(events).where(buildActiveEventCondition(now.toISOString(), events));
}

/** TEST ONLY (`--include-ended`): live registration and announcement events, ended ones included (not deleted, not merged). */
export async function readLiveActivityEvents(executor: DbExecutor): Promise<BaseEvent[]> {
  return executor
    .select(baseColumns)
    .from(events)
    .where(and(activeOnly(events), isNull(events.mergedIntoEventId), sql`upper(trim(${events.activityType})) IN ('REGISTRATION', 'ANNOUNCEMENT')`));
}

/** Live events (not deleted, not merged) created since the earlier of the two fill-rate periods. */
export async function readLiveRecentCores(executor: DbExecutor, now: Date): Promise<LiveCoreRow[]> {
  const from = new Date(Math.min(Date.parse(FILL_RATE_SINCE), now.getTime() - FILL_RATE_RECENT_DAYS * DAY_MS));
  return executor
    .select({ createdAt: events.createdAt, core: events.coreEventName })
    .from(events)
    .where(and(activeOnly(events), isNull(events.mergedIntoEventId), sql`${events.createdAt} >= ${from.toISOString()}`));
}

export async function readLedger(executor: DbExecutor, now: Date): Promise<LedgerCounts> {
  const out: LedgerCounts = { suggestions: [], merges: [], mergedAway: [] };
  for (const windowDays of [30, 90]) {
    const from = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
    const rows = await executor
      .select({ status: eventMatchCandidates.status, resolvedVia: eventMatchCandidates.resolvedVia, n: sql<number>`count(*)::int` })
      .from(eventMatchCandidates)
      .where(sql`${eventMatchCandidates.createdAt} >= ${from}`)
      .groupBy(eventMatchCandidates.status, eventMatchCandidates.resolvedVia);
    for (const row of rows) out.suggestions.push({ windowDays, status: String(row.status), resolvedVia: row.resolvedVia ?? 'none', n: Number(row.n) });
    const [merged] = await executor
      .select({ n: sql<number>`count(*)::int` })
      .from(eventMerges)
      .where(and(isNull(eventMerges.undoneAt), sql`${eventMerges.createdAt} >= ${from}`));
    out.merges.push({ windowDays, n: Number(merged?.n ?? 0) });
  }
  const typeExpr = sql<string>`upper(trim(${events.activityType}))`;
  const away = await executor
    .select({ type: typeExpr, n: sql<number>`count(distinct ${eventMerges.loserEventId})::int` })
    .from(eventMerges)
    .innerJoin(events, eq(events.id, eventMerges.loserEventId))
    .where(and(isNull(eventMerges.undoneAt), sql`upper(trim(${events.activityType})) IN ('REGISTRATION', 'ANNOUNCEMENT')`))
    .groupBy(typeExpr);
  out.mergedAway = away.map((row) => ({ type: String(row.type), n: Number(row.n) }));
  return out;
}

async function readMainEvents(executor: DbExecutor, activity: readonly BaseEvent[]): Promise<BaseEvent[]> {
  if (activity.length === 0) return [];
  const starts: string[] = [];
  for (const ids of chunked(activity.map((row) => row.id), CHUNK)) {
    const rows = await executor.select({ start: schedules.eventStartDate }).from(schedules).where(inArray(schedules.eventId, ids));
    starts.push(...rows.map((row) => String(row.start)));
  }
  if (starts.length === 0) return [];
  const days = [...new Set(starts)];
  const dayList = sql.join(days.map((day) => sql`${day}`), sql`, `);
  return executor
    .select(baseColumns)
    .from(events)
    .where(
      and(
        activeOnly(events),
        isNull(events.mergedIntoEventId),
        sql`(${events.activityType} IS NULL OR trim(${events.activityType}) = '' OR upper(trim(${events.activityType})) = 'NONE')`,
        sql`EXISTS (SELECT 1 FROM ${schedules} WHERE ${schedules.eventId} = ${events.id} AND EXISTS (SELECT 1 FROM unnest(ARRAY[${dayList}]::date[]) AS d(day) WHERE ${schedules.eventStartDate} BETWEEN d.day - ${MAIN_WINDOW_DAYS}::int AND d.day + ${MAIN_WINDOW_DAYS}::int))`
      )
    );
}

/** Fills schedules, linked posts and accounts for the given events (one query per table over the ids, in chunks). */
export async function hydrateEvents(executor: DbExecutor, base: readonly BaseEvent[]): Promise<MeasureEventRow[]> {
  const ids = base.map((row) => row.id);
  const scheduleBy = new Map<string, MeasureSchedule[]>();
  const postsBy = new Map<string, string[]>();
  const accountsBy = new Map<string, Set<string>>();
  for (const part of chunked(ids, CHUNK)) {
    const sched = await executor
      .select({
        eventId: schedules.eventId,
        eventStartDate: schedules.eventStartDate,
        eventEndDate: schedules.eventEndDate,
        stage: schedules.stage,
        location: schedules.location,
        latitude: schedules.latitude,
        longitude: schedules.longitude,
      })
      .from(schedules)
      .where(inArray(schedules.eventId, part));
    for (const s of sched) {
      const list = scheduleBy.get(s.eventId) ?? [];
      list.push({
        eventStartDate: String(s.eventStartDate),
        eventEndDate: s.eventEndDate === null ? null : String(s.eventEndDate),
        stage: s.stage,
        location: s.location,
        latitude: s.latitude,
        longitude: s.longitude,
      });
      scheduleBy.set(s.eventId, list);
    }
    const linked = await executor.select({ eventId: eventPosts.eventId, postId: eventPosts.postId }).from(eventPosts).where(inArray(eventPosts.eventId, part));
    for (const row of linked) postsBy.set(row.eventId, [...(postsBy.get(row.eventId) ?? []), row.postId]);
    // The (event, account) pairs in one bulk read; the meaning of `buildEventAccountMatchCondition` (any role on any post linked to the event).
    const accounts = await executor
      .select({ eventId: eventPosts.eventId, accountId: postAccountAssociations.accountId })
      .from(eventPosts)
      .innerJoin(postAccountAssociations, eq(postAccountAssociations.postId, eventPosts.postId))
      .where(inArray(eventPosts.eventId, part));
    for (const row of accounts) {
      const set = accountsBy.get(row.eventId) ?? new Set<string>();
      set.add(row.accountId);
      accountsBy.set(row.eventId, set);
    }
  }
  return base.map((row) => ({
    ...row,
    schedules: scheduleBy.get(row.id) ?? [],
    postIds: [...new Set(postsBy.get(row.id) ?? [])],
    accountIds: [...(accountsBy.get(row.id) ?? [])],
  }));
}

/** The database `similarity()` over the NEAR candidates (the same database function `findMatchingEvent` uses, applied as AC 1 specifies to the core-else-name text, where the matcher itself reads `events.eventName`), in chunks; keyed by `candidateKey`. */
export async function readSimilarities(executor: DbExecutor, candidates: readonly CandidatePair[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const part of chunked(candidates, SIMILARITY_CHUNK)) {
    const left = sql.join(part.map((c) => sql`${coreOrName(c.a)}`), sql`, `);
    const right = sql.join(part.map((c) => sql`${coreOrName(c.m)}`), sql`, `);
    const rows = (await executor.execute(
      sql`SELECT t.n AS n, similarity(t.a, t.m) AS s FROM unnest(ARRAY[${left}]::text[], ARRAY[${right}]::text[]) WITH ORDINALITY AS t(a, m, n)`
    )) as unknown as Array<{ n: number | string; s: number | string }>;
    for (const row of rows) {
      const c = part[Number(row.n) - 1];
      out.set(candidateKey(c.a, c.m), Number(row.s));
    }
  }
  return out;
}

export interface PairingRun {
  pairs: MeasuredPair[];
}

export async function loadPairing(executor: DbExecutor, now: Date, includeEnded = false): Promise<PairingRun> {
  const active = await readActiveEvents(executor, now);
  // TEST run: ended registration and announcement events are added to the active ones, so the other types' totals stay as in a normal run
  const activeIds = new Set(active.map((row) => row.id));
  const ended = includeEnded ? (await readLiveActivityEvents(executor)).filter((row) => !activeIds.has(row.id)) : [];
  const activity = [...active, ...ended].filter((row) => ACTIVITY_PAIR_TYPES.includes(canonicalActivityType(row.activityType) ?? ''));
  const main = await readMainEvents(executor, activity);
  const hydrated = await hydrateEvents(executor, [...activity, ...main]);
  const byId = new Map(hydrated.map((row) => [row.id, row]));
  const activityRows = activity.map((row) => byId.get(row.id)!);
  const mainRows = main.map((row) => byId.get(row.id)!);
  const near = findCandidatePairs(activityRows, mainRows).filter((c) => !c.exact);
  const sims = await readSimilarities(executor, near);
  return { pairs: buildPairs(activityRows, mainRows, (a, m) => sims.get(candidateKey(a, m)) ?? 0) };
}

export async function readSampleInfo(executor: DbExecutor, sample: readonly MeasuredPair[]): Promise<SamplePost> {
  const rows = sample.flatMap((p) => [p.a, p.m]);
  const ids = [...new Set(rows.map((r) => r.id))];
  const url = new Map<string, string>();
  const primaryIds = [...new Set(rows.flatMap((r) => (r.primaryPostId ? [r.primaryPostId] : [])))];
  const primaryUrls = new Map<string, string>();
  if (primaryIds.length > 0) {
    for (const row of await executor.select({ id: posts.id, url: posts.postUrl }).from(posts).where(inArray(posts.id, primaryIds))) primaryUrls.set(row.id, row.url);
  }
  const linked =
    ids.length === 0
      ? []
      : await executor
          .select({ eventId: eventPosts.eventId, url: posts.postUrl, publishedAt: posts.publishedAt })
          .from(eventPosts)
          .innerJoin(posts, eq(posts.id, eventPosts.postId))
          .where(inArray(eventPosts.eventId, ids));
  for (const row of rows) {
    const primaryUrl = row.primaryPostId ? primaryUrls.get(row.primaryPostId) : undefined;
    url.set(row.id, pickPostUrl(primaryUrl ? { url: primaryUrl } : null, linked.filter((l) => l.eventId === row.id)));
  }
  const matcher = new Map<string, string>();
  if (ids.length > 0) {
    const found = await executor
      .select({ eventId: eventMatchCandidates.eventId, candidateEventId: eventMatchCandidates.candidateEventId, status: eventMatchCandidates.status, createdAt: eventMatchCandidates.createdAt })
      .from(eventMatchCandidates)
      .where(and(inArray(eventMatchCandidates.eventId, ids), inArray(eventMatchCandidates.candidateEventId, ids)));
    for (const pair of sample) {
      const rowsOfPair = found
        .filter((f) => (f.eventId === pair.a.id && f.candidateEventId === pair.m.id) || (f.eventId === pair.m.id && f.candidateEventId === pair.a.id))
        .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
      if (rowsOfPair[0]) matcher.set(candidateKey(pair.a, pair.m), String(rowsOfPair[0].status));
    }
  }
  return { url, matcher };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Modes and the entry point                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type Command =
  | { mode: 'counts'; includeEnded: boolean }
  | { mode: 'sample'; seed: number; out: string; includeEnded: boolean }
  | { mode: 'route'; labels: string; scores: string };

export function parseArgs(argv: readonly string[]): Command {
  const [mode, ...allRest] = argv;
  let rest = allRest;
  const flags = new Map<string, string>();
  // `--include-ended` is a switch without a value (counts and sample only): a TEST run, never the real route
  const includeEnded = rest.includes('--include-ended');
  if (includeEnded) {
    if (mode !== 'counts' && mode !== 'sample') throw new UsageError('--include-ended is only for counts and sample.');
    if (rest.filter((arg) => arg === '--include-ended').length > 1) throw new UsageError('Unknown, repeated or incomplete argument for ' + mode + '.');
    rest = rest.filter((arg) => arg !== '--include-ended');
  }
  const allowed: Record<string, string[]> = { counts: [], sample: ['--seed', '--out'], route: ['--labels', '--scores'] };
  if (!mode || !Object.hasOwn(allowed, mode)) throw new UsageError('Usage: counts [--include-ended] | sample --seed <integer> --out <directory> [--include-ended] | route --labels <file> --scores <file>');
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i];
    const value = rest[i + 1];
    if (!allowed[mode].includes(flag) || value === undefined || flags.has(flag)) throw new UsageError(`Unknown, repeated or incomplete argument for ${mode}.`);
    flags.set(flag, value);
  }
  for (const flag of allowed[mode]) if (!flags.has(flag)) throw new UsageError(`Missing ${flag} for ${mode}.`);
  if (mode === 'counts') return { mode: 'counts', includeEnded };
  if (mode === 'sample') {
    const seed = flags.get('--seed')!;
    if (!/^\d{1,10}$/.test(seed) || Number(seed) > 4294967295) throw new UsageError('--seed must be an integer from 0 to 4294967295.');
    return { mode: 'sample', seed: Number(seed), out: flags.get('--out')!, includeEnded };
  }
  return { mode: 'route', labels: flags.get('--labels')!, scores: flags.get('--scores')! };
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

export async function runCounts(executor: DbExecutor, now: Date, includeEnded = false): Promise<string[]> {
  const [activeBase, liveRecent, ledger] = await Promise.all([readActiveEvents(executor, now), readLiveRecentCores(executor, now), readLedger(executor, now)]);
  const core = measureCoreContent(
    activeBase.map((row) => ({ ...row, postIds: [], accountIds: [], schedules: [] })),
    liveRecent,
    now
  );
  const pairing = await loadPairing(executor, now, includeEnded);
  // keyed by the canonical (trim, upper-case) type, as the pair totals beside it are, so spelling variants are included
  const activeByType = new Map<string, number>();
  for (const [key, n] of core.activityActive) {
    const type = /^variant of ([A-Z_]+):/.exec(key)?.[1] ?? key;
    activeByType.set(type, (activeByType.get(type) ?? 0) + n);
  }
  const lines = [...formatCoreContent(core), ...formatLedger(ledger), ...formatPairCounts(countPairs(pairing.pairs), activeByType)];
  return includeEnded ? [TEST_RUN_NOTE, ...lines] : lines;
}

export async function runSample(executor: DbExecutor, now: Date, command: { seed: number; out: string; includeEnded?: boolean }, repoRoot: string): Promise<string[]> {
  const pairing = await loadPairing(executor, now, command.includeEnded === true);
  const eligible = pairing.pairs.filter(isEligible);
  const sample = drawSample(eligible, command.seed);
  const info = await readSampleInfo(executor, sample);
  const files = buildSampleFiles(sample, info, { seed: command.seed, eligible: eligible.length, generated: now, includeEnded: command.includeEnded === true });
  const { labelsSha, scoresSha } = writeSampleFiles(command.out, files, repoRoot, command.includeEnded === true);
  return [...(command.includeEnded ? [TEST_RUN_NOTE] : []), `seed: ${command.seed}`, `eligible pairs: ${eligible.length}, sampled: ${sample.length}`, `${command.includeEnded ? TEST_LABELS_FILE : LABELS_FILE} sha256: ${labelsSha}`, `${command.includeEnded ? TEST_SCORES_FILE : SCORES_FILE} sha256: ${scoresSha}`, 'Label the labels file BEFORE opening the scores file; record the labels sha256 in the story first.'];
}

export function runRoute(command: { labels: string; scores: string }, repoRoot: string): string[] {
  for (const file of [command.labels, command.scores]) {
    if (!isAllowedOutputDirectory(path.dirname(path.resolve(file)), repoRoot)) throw new RefusalError('Refused: the files must be outside the repository or inside a folder named private/.');
  }
  const scores = parseScoresFile(fs.readFileSync(command.scores, 'utf8'));
  const labelled = joinLabels(parseLabelsFile(fs.readFileSync(command.labels, 'utf8')), scores);
  if (scores.includeEnded) {
    const counts = { SAME: 0, ACTIVITY: 0, UNRELATED: 0, UNSURE: 0 } as Record<string, number>;
    for (const row of labelled) counts[row.label] = (counts[row.label] ?? 0) + 1;
    return [TEST_RUN_NOTE, `labels: SAME ${counts.SAME}, ACTIVITY ${counts.ACTIVITY}, UNRELATED ${counts.UNRELATED}, UNSURE ${counts.UNSURE}`, 'NO ROUTE: a test run is never the D2 route; no document changes.'];
  }
  return formatRoute(decideD2Route(labelled, scores.eligible), scores.eligible);
}

export async function runMeasure(io: RunIO): Promise<number> {
  let command: Command;
  try {
    command = parseArgs(io.argv);
    if (command.mode === 'sample' && !isAllowedOutputDirectory(command.out, io.repoRoot)) {
      throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
    }
    if (command.mode !== 'route' && !io.env.DATABASE_URL?.trim()) throw new RefusalError('Refused: DATABASE_URL (a read-only URL with BYPASSRLS) is not set.');
  } catch (error) {
    io.error(error instanceof Error && (error instanceof UsageError || error instanceof RefusalError) ? error.message : 'Refused.');
    return EXIT_REFUSED;
  }
  try {
    const now = io.now();
    let lines: string[];
    if (command.mode === 'route') lines = runRoute(command, io.repoRoot);
    else if (command.mode === 'counts') lines = await io.readOnly(io.env.DATABASE_URL!.trim(), (executor) => runCounts(executor, now, command.includeEnded));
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
    io.error(describeUnexpectedFailure(error, 'measure-core-name-dedup'));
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
      return work(executor);
    });
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  void runMeasure({
    argv: process.argv.slice(2),
    env: process.env,
    now: () => new Date(),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    repoRoot: path.resolve(__dirname, '..', '..', '..'),
    readOnly: openProductionConnection,
  })
    .then((code) => process.exit(code))
    .catch(() => {
      console.error('measure-core-name-dedup failed.');
      process.exit(EXIT_FAILED);
    });
}
