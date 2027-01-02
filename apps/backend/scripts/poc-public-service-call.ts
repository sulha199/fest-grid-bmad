#!/usr/bin/env tsx
/**
 * Story 11.38 (`CC-261225-sda`): the READ-ONLY measurement of how precisely the post-extraction call (Story 11.4, arms S and X) can tell a
 * public-service post (a SIM service change, a road closure, a vehicle-tax discount, a toll opening) from a promotion that only mentions a
 * government body or an operator. Run by the owner from the owner's machine, one step at a time (never by a pipeline session):
 *
 *   npx tsx scripts/poc-public-service-call.ts plan
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/poc-public-service-call.ts sample --seed <integer> --out <directory>
 *   EXTRACTION_EVAL_GEMINI_API_KEY=... npx tsx scripts/poc-public-service-call.ts run --labels <file> --inputs <file> --answers <file> \
 *       --max-requests <n> --usd-per-million-input <price> --usd-per-million-output <price> [--interval-ms <ms>] [--labels-sha256 <hex>]
 *   npx tsx scripts/poc-public-service-call.ts decide --labels <file> --counts-file <file> --answers <file>
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/poc-public-service-call.ts keywords
 *
 * There is no dry-run flag at all: the argument parser refuses every unknown mode, flag or positional (exit 2), `plan` is its own offline mode, and
 * the only mode that spends money (`run`) needs the key in the environment, `--max-requests` and both prices, none with a default.
 * stdout carries counts, sizes and sha256 values only. Captions, post URLs and event names exist only in the private files `sample` writes
 * (outside the repository or under a `private/` folder) and in the model request. The script holds no write statement.
 *
 * This module imports no database connection and no Gemini client at load: the entry point wires both (`openProductionConnection`, and the
 * client by dynamic import, as `run-extraction-replay-gate.ts` does, AD-32).
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseArgs as nodeParseArgs } from 'node:util';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { events, posts, schedules } from '@festgrid/database';
import { activeOnly, buildActiveEventCondition } from '@festgrid/graphql-select';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { describeUnexpectedFailure } from '../src/lib/events/dedup-review-failure.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { EXTRACTION_FROZEN_MODEL } from '../src/lib/ai-processor/extraction-fingerprints.js';
import { postCallMaxOutputTokens } from '../src/lib/ai-processor/post-extraction-prompts.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, RefusalError, UsageError, isAllowedOutputDirectory, seededRandom } from './measure-core-name-dedup.js';

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* The frozen pre-Story-11.39 second call (arms S and X)                                                                                  */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

/*
 * Story 11.39 (owner, 2026-12-27, "pin a frozen copy"): Story 11.39 put wording A into the production second call
 * (`post-extraction-prompts.ts`). This script builds its three wordings by exact substitution over the text as it was BEFORE that story, so it
 * pins a verbatim copy of that text and of both response schemas here, instead of importing the production constants. Arm P stays the old
 * production wording, arms A and B stay repeatable and the Story 11.38 record stays valid. NEVER edit this block: a test pins its fingerprints
 * (`3bd6da4070ff18cb+159dd9255bc2d937` for arm S, `fcab594fe65d8479+198d082ed20a5fa7` for arm X) and the three recorded wording hashes.
 */

export const FROZEN_PRE_11_39_S_SYSTEM = [
  "You read ONE social media post that announces ONE event, and return ONE JSON object with five independent parts.",
  "",
  "PART \"locations\" - the items listed under \"Location items\":",
  "For each item, give locationKeywords: 1 to 5 short place names that let someone find the location on a map, ordered from the MOST specific to the most general: first the place as named (venue, building, market, village), then its district, then its city or regency, then optionally the province. Use the location text first; when it does not state the wider area, you may take it from the event name, the hashtags or eventArea, but never invent a place those do not support. Each keyword is ONE place name, never a sentence, never a summary of several places (no \"various locations\", \"berbagai lokasi\"). Also give countryCode: the ISO 3166-1 alpha-2 code of the country the place is in. Most places are in the country with code \"ID\", but give the real country for a place elsewhere, and null when you cannot tell. Return every id.",
  "",
  "PART \"options\" - the options of the post:",
  "You read ONE social media post about an event and list every option a person can choose to attend or take part (or, for a call to vendors or sponsors, to join as a tenant or a sponsor), exactly as the post states it. You are given the post caption and, for some events, the price text that an earlier step read from the whole post, including its images. The price text counts as stated by the post. Split it into its options.",
  "Return one entry per distinct option; return an empty list when the post states no price and names fewer than two options. Two or more named variants of one activity (distances, packages, booth or stand sizes, time windows) are options even when the post states no price for them; a list of different activities or programme items is not. A single price with no named option is still ONE entry (a later step decides what to do with it). Never compute, convert, round or invent a price, and never split one price into several options.",
  "For each entry:",
  "- label: the option's name as written (\"UMUM 5K\", \"Early bird\", \"VIP\", \"Mahasiswa\"), at most 5 words; \"Tiket\" when the post names none.",
  "- kind: VARIANT when options differ by what you take part in (distance, class, seat class, package size, booth or stand size); TIME_WINDOW when they differ by when you buy (early bird, presale, batch 1, regular, on the day); OTHER otherwise.",
  "- audience: who may take this option. PUBLIC when the post puts no restriction on who can take it (this is the default); STUDENT (pelajar, mahasiswa, a named school or campus); CHILD (an age group under 18, \"anak\", \"kids\", a school grade); MEMBER (members, holders of a card, followers, a community); LOCAL_RESIDENT (a city, region or ID card of a place); GROUP (a team, group, pair or family price); VENDOR (a fee or slot for tenants, vendors, exhibitors or booth holders); SPONSOR (a sponsorship package or partner slot); OTHER when the post states a restriction that is none of these. Use OTHER, not PUBLIC, when you are unsure whether a restriction applies.",
  "- conditions: a short copy of the condition stated for this option (\"khusus pelajar\", \"KTP DIY\", \"minimal 10 orang\", \"wajib order di venue\", \"10 pendaftar pertama\"), at most 80 characters; leave absent when none.",
  "- price: only the amount as written, with its currency or unit (\"Rp 200.000\", \"IDR 35K\", \"Gratis\"), at most 20 characters and nothing after the amount (no words, no per-unit text: put \"per team\" in conditions); absent when the post gives no price for this option.",
  "- opensOn and closesOn: YYYY-MM-DD, only when the post states the sales period of this option.",
  "A discount or promotion is not an option: only a price someone actually pays. A fee for taking part (registration, entry, ticket, per team) is an option, and so is a booth, tenant or sponsorship fee. Never write a phone number, email address or personal name into any field.",
  "",
  "PART \"event naming\" - coreEventName and activityType:",
  "You are given the name of the event, and the post's caption (it may be empty).",
  "Return coreEventName: the name of the main event that stands on its own, without any activity, phase or side-programme words. Remove such parts as race pack collection, RPC, registration, ticket sale, early bird, technical meeting, BIB transfer, awarding, winner announcement, \"Day 2\", and a side activity held inside a bigger event (\"Zumba ... at <event>\", \"<event> - Music Performance\"). Keep what is part of the official name of the main event: the series or brand name, a number or edition, the year, and a distance class only when it is a different event. Copy the words as written; do not translate, expand or invent. When the name is already the main event, return it unchanged.",
  "Also return activityType: NONE when the name is the main event itself, otherwise RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY or OTHER.",
  "Never write a phone number, email address or personal name into any field.",
  "",
  "PART \"registration audience\" - registrationAudience:",
  "Return registrationAudience: whom the post asks to sign up, apply or take part, judged from its call to action and not from the event itself. PUBLIC when it invites visitors or participants to attend or register, or has no sign-up call (this is the default; a post that only mentions vendors or sponsors in passing, or promotes a vendor's own product, is PUBLIC). VENDOR when it asks tenants, vendors, exhibitors, sellers, UMKM or brands to apply for a booth or stand. SPONSOR when it asks sponsors or partners to join. MIXED when it addresses visitors or participants and also asks vendors or sponsors, or asks both vendors and sponsors.",
  "",
  "PART \"participation mode\" - participationMode:",
  "Return participationMode: what the people who come to or take part in this event DO, judged from the event itself and not from the post's tone. compete: they compete to win or to be ranked or judged (contests, tournaments, battles, auditions, championships, an elite race with prize money). move: they take part by moving or making something together for the experience and not to win (fun runs, rides, walks, exercise sessions, a run or ride with distance categories, timing or finisher medals). enjoy: they watch or enjoy it (concerts, shows, exhibitions, screenings, festivals, a fair with many things). learn: they receive knowledge or a skill (talks, seminars, workshops, classes). spend: they buy or redeem offers (promotions, bazaars, markets, sales, discounts, openings with deals). other: none of these, or you cannot tell. Use compete only when winning or ranking is the point; a fun run or ride that has prizes or a timer is still move.",
  "",
  "The five parts do not depend on each other: return an empty list for a part that has nothing, and for activityType return NONE when the name is the main event itself.",
].join('\n');

export const FROZEN_PRE_11_39_X_SYSTEM = [
  "You read ONE social media post that announces several events, and return ONE JSON object with two independent parts.",
  "",
  "PART \"locations\" - the items listed under \"Location items\":",
  "For each item, give locationKeywords: 1 to 5 short place names that let someone find the location on a map, ordered from the MOST specific to the most general: first the place as named (venue, building, market, village), then its district, then its city or regency, then optionally the province. Use the location text first; when it does not state the wider area, you may take it from the event name, the hashtags or eventArea, but never invent a place those do not support. Each keyword is ONE place name, never a sentence, never a summary of several places (no \"various locations\", \"berbagai lokasi\"). Also give countryCode: the ISO 3166-1 alpha-2 code of the country the place is in. Most places are in the country with code \"ID\", but give the real country for a place elsewhere, and null when you cannot tell. Return every id.",
  "",
  "PART \"events\" - the naming of each event of the post, listed under \"Events of this post\":",
  "You are given the names of the events of this post, as extracted from it, and the post's caption (it may be empty).",
  "Return one entry for each event of the list, with event (the event name copied exactly from the list of events) and coreEventName: the name of the main event that stands on its own, without any activity, phase or side-programme words. Remove such parts as race pack collection, RPC, registration, ticket sale, early bird, technical meeting, BIB transfer, awarding, winner announcement, \"Day 2\", and a side activity held inside a bigger event (\"Zumba ... at <event>\", \"<event> - Music Performance\"). Keep what is part of the official name of the main event: the series or brand name, a number or edition, the year, and a distance class only when it is a different event. Copy the words as written; do not translate, expand or invent. When the name is already the main event, return it unchanged.",
  "Also return activityType: NONE when the name is the main event itself, otherwise RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY or OTHER.",
  "Never write a phone number, email address or personal name into any field.",
  "For each event of the list also return registrationAudience: whom the post asks to sign up, apply or take part, judged from its call to action and not from the event itself. PUBLIC when it invites visitors or participants to attend or register, or has no sign-up call (this is the default; a post that only mentions vendors or sponsors in passing, or promotes a vendor's own product, is PUBLIC). VENDOR when it asks tenants, vendors, exhibitors, sellers, UMKM or brands to apply for a booth or stand. SPONSOR when it asks sponsors or partners to join. MIXED when it addresses visitors or participants and also asks vendors or sponsors, or asks both vendors and sponsors.",
  "For each event of the list also return participationMode: what the people who come to or take part in this event DO, judged from the event itself and not from the post's tone. compete: they compete to win or to be ranked or judged (contests, tournaments, battles, auditions, championships, an elite race with prize money). move: they take part by moving or making something together for the experience and not to win (fun runs, rides, walks, exercise sessions, a run or ride with distance categories, timing or finisher medals). enjoy: they watch or enjoy it (concerts, shows, exhibitions, screenings, festivals, a fair with many things). learn: they receive knowledge or a skill (talks, seminars, workshops, classes). spend: they buy or redeem offers (promotions, bazaars, markets, sales, discounts, openings with deals). other: none of these, or you cannot tell. Use compete only when winning or ranking is the point; a fun run or ride that has prizes or a timer is still move.",
  "",
  "The two parts do not depend on each other: return an empty list for a part that has nothing. Return one entry in events for every event of the list, and for activityType return NONE when the name is the main event itself.",
].join('\n');

const FROZEN_LOCATION_ITEM = {
  type: 'OBJECT',
  properties: { id: { type: 'STRING' }, locationKeywords: { type: 'ARRAY', items: { type: 'STRING' } }, countryCode: { type: 'STRING', nullable: true } },
  required: ['id', 'locationKeywords'],
};

const FROZEN_ACTIVITY_TYPE_ENUM = ['NONE', 'RACE_PACK_COLLECTION', 'REGISTRATION', 'TECHNICAL_MEETING', 'AWARDING', 'ANNOUNCEMENT', 'SIDE_ACTIVITY', 'OTHER'];
const FROZEN_REGISTRATION_AUDIENCE_ENUM = ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'];
const FROZEN_PARTICIPATION_MODE_ENUM = ['compete', 'move', 'enjoy', 'learn', 'spend', 'other'];
const FROZEN_TIER_KIND_ENUM = ['VARIANT', 'TIME_WINDOW', 'OTHER'];
const FROZEN_TIER_AUDIENCE_ENUM = ['PUBLIC', 'STUDENT', 'CHILD', 'MEMBER', 'LOCAL_RESIDENT', 'GROUP', 'VENDOR', 'SPONSOR', 'OTHER'];

/** The response schema of arm S. A fresh object per call (a caller may not mutate a shared one). */
export function buildFrozenPre1139SchemaS() {
  return {
    type: 'OBJECT',
    properties: {
      locations: { type: 'ARRAY', items: FROZEN_LOCATION_ITEM },
      options: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            label: { type: 'STRING' },
            kind: { type: 'STRING', enum: [...FROZEN_TIER_KIND_ENUM] },
            audience: { type: 'STRING', enum: [...FROZEN_TIER_AUDIENCE_ENUM] },
            conditions: { type: 'STRING' },
            price: { type: 'STRING' },
            opensOn: { type: 'STRING' },
            closesOn: { type: 'STRING' },
          },
          required: ['label', 'kind', 'audience'],
        },
      },
      coreEventName: { type: 'STRING' },
      activityType: { type: 'STRING', enum: [...FROZEN_ACTIVITY_TYPE_ENUM] },
      registrationAudience: { type: 'STRING', enum: [...FROZEN_REGISTRATION_AUDIENCE_ENUM] },
      participationMode: { type: 'STRING', enum: [...FROZEN_PARTICIPATION_MODE_ENUM] },
    },
    required: ['locations', 'options', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode'],
  };
}

/** The response schema of arm X: `event` is an enum of the event names of the post (each name once, in order). */
export function buildFrozenPre1139SchemaX(eventNames: readonly string[]) {
  return {
    type: 'OBJECT',
    properties: {
      locations: { type: 'ARRAY', items: FROZEN_LOCATION_ITEM },
      events: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            event: { type: 'STRING', enum: [...new Set(eventNames)] },
            coreEventName: { type: 'STRING' },
            activityType: { type: 'STRING', enum: [...FROZEN_ACTIVITY_TYPE_ENUM] },
            registrationAudience: { type: 'STRING', enum: [...FROZEN_REGISTRATION_AUDIENCE_ENUM] },
            participationMode: { type: 'STRING', enum: [...FROZEN_PARTICIPATION_MODE_ENUM] },
          },
          required: ['event', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode'],
        },
      },
    },
    required: ['locations', 'events'],
  };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Constants                                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export const CANDIDATE_TOTAL = 40;
export const CONTROL_TOTAL = 20;
/** Controls per stratum, in the order of the shortfall rule (civic, promotion, other). */
export const CONTROL_QUOTAS = { civic: 7, promotion: 7, other: 6 } as const;
export const CONTROL_STRATA = ['civic', 'promotion', 'other'] as const;
export type ControlStratum = (typeof CONTROL_STRATA)[number];
export const MAX_EVENTS_PER_POST = 10;
export const MIN_LABELLED = 10;
/** Hard negatives (keyword candidates labelled NOT) needed for a verdict (owner, 2026-12-25, review round 1 R2). */
export const MIN_HARD_NEGATIVES = 5;
export const RECALL_PERCENT = 80;
export const CONTROL_FP_PERCENT = 10;
export const HARD_FP_PERCENT = 20;
export const DEFAULT_INTERVAL_MS = 4200;
export const TRANSIENT_WAIT_MS = 20_000;
export const TRANSIENT_RUN_STOP = 3;
/** One model request may take this long; after it the request is aborted and counts as a transient failure (R5). */
export const REQUEST_TIMEOUT_MS = 120_000;
export const MAX_REQUESTS_LIMIT = 100_000;
export const API_KEY_VARIABLE = 'EXTRACTION_EVAL_GEMINI_API_KEY';

export const LABELS_FILE = 'public-service-labels.tsv';
export const INPUTS_FILE = 'public-service-inputs.jsonl';
export const COUNTS_FILE = 'public-service-counts.tsv';
export const LABELS_HEADER = ['index', 'post_url', 'event_names', 'label'] as const;
export const COUNTS_HEADER = ['index', 'group', 'stratum', 'arm', 'events', 'cue_group', 'post_id'] as const;
export const LABEL_VALUES = ['PUBLIC_SERVICE', 'NOT', 'UNSURE'] as const;
export type Label = (typeof LABEL_VALUES)[number];

export const VERDICT_NEITHER = 'NEITHER QUALIFIES: STOP AND ASK';
export const VERDICT_INSUFFICIENT = 'INSUFFICIENT LABELS';
export const VERDICT_INCOMPLETE = 'INCOMPLETE';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Keyword lists (owner, 2026-12-25)                                                                                                     */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface CueGroup {
  group: string;
  terms: readonly string[];
}

/** The G4 cue list (Story 11.29 group G4; mode `keywords`). Changed only by the owner. */
export const PUBLIC_SERVICE_G4_CUES: readonly CueGroup[] = [
  { group: 'sim', terms: ['SIM'] },
  { group: 'road', terms: ['penutupan jalan', 'jalan ditutup'] },
  { group: 'tax', terms: ['pajak kendaraan', 'pemutihan pajak'] },
  { group: 'toll', terms: ['tol'] },
  { group: 'operator', terms: ['layanan operator'] },
  { group: 'utility', terms: ['pemadaman'] },
];

const CANDIDATE_EXTRA_TERMS: Readonly<Record<string, readonly string[]>> = {
  sim: ['simkeliling', 'simkel'],
  road: ['rekayasa lalu lintas', 'pembukaan jalan', 'jalan dibuka'],
  tax: ['samsat', 'samsatkeliling', 'diskon pajak'],
  operator: ['Telkomsel', 'Indosat', 'IM3', 'XL Axiata', 'Smartfren', 'by.U'],
  utility: ['PLN', 'PDAM', 'PGN'],
};

/** The candidate list (mode `sample`, on the caption and the stored event names): the G4 list plus the extra terms. Plain `XL` is NOT a term (shirt sizes). */
export const PUBLIC_SERVICE_CANDIDATE_CUES: readonly CueGroup[] = [
  ...PUBLIC_SERVICE_G4_CUES.map((g) => ({
    group: g.group,
    terms: [...g.terms, ...(CANDIDATE_EXTRA_TERMS[g.group] ?? [])],
  })),
  // owner, 2026-12-25 (sample pool widened): general service terms, candidate list only
  { group: 'service', terms: ['pelayanan', 'paspor', 'imigrasi', 'BPJS', 'disdukcapil', 'satlantas', 'dishub'] },
];

interface CompiledTerm {
  group: string;
  term: string;
  pattern: RegExp;
}

const compiledLists = new WeakMap<readonly CueGroup[], CompiledTerm[]>();

function compileCueList(list: readonly CueGroup[]): CompiledTerm[] {
  const cached = compiledLists.get(list);
  if (cached) return cached;
  const compiled: CompiledTerm[] = [];
  for (const g of list) {
    for (const term of g.terms) {
      const body = term
        .trim()
        .split(/\s+/)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+');
      // whole word: no letter or digit directly before or after
      compiled.push({ group: g.group, term, pattern: new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'iu') });
    }
  }
  compiledLists.set(list, compiled);
  return compiled;
}

/** The (group, term) pairs of `list` found in `text`, whole word, case-insensitive; a term with a space matches that phrase. */
export function matchCueTerms(text: string, list: readonly CueGroup[]): Array<{ group: string; term: string }> {
  return compileCueList(list)
    .filter((c) => c.pattern.test(text))
    .map((c) => ({ group: c.group, term: c.term }));
}

/** The groups of `list` found in `text`, in the order of the list. */
export function matchCueGroups(text: string, list: readonly CueGroup[]): string[] {
  const found = new Set(matchCueTerms(text, list).map((m) => m.group));
  return list.map((g) => g.group).filter((g) => found.has(g));
}

/** The sha256 of the canonical form of a list (group order and term order as written). */
export function cueListSha256(list: readonly CueGroup[]): string {
  return sha256(JSON.stringify(list.map((g) => [g.group, [...g.terms]])));
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Draws                                                                                                                                 */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface PostEvent {
  name: string;
  types: readonly string[];
}

export interface PostRow {
  id: string;
  url: string;
  caption: string;
  events: readonly PostEvent[];
}

export interface PostPopulation {
  rows: PostRow[];
  /** Posts with more than `MAX_EVENTS_PER_POST` live events: out of scope, counted. */
  outOfScope: number;
}

export type SampleGroup = 'candidate' | 'control';
/** `keyword`: matched the candidate list; `fill-other` / `fill-civic`: no keyword, drawn to fill the 40 places from OTHER-typed, then CIVIC-typed posts. */
export type SampleStratum = 'keyword' | 'fill-other' | 'fill-civic' | ControlStratum;
export const FILL_STRATA = ['fill-other', 'fill-civic'] as const;

export interface SampledPost {
  index: number;
  row: PostRow;
  group: SampleGroup;
  stratum: SampleStratum;
  /** The cue group the candidate was drawn for; `none` for a control (a bare `-` would be quoted as a spreadsheet formula). */
  cueGroup: string;
}

export function postArm(eventCount: number): 'S' | 'X' {
  return eventCount <= 1 ? 'S' : 'X';
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The text a candidate is matched on: the stored caption and the stored event names. */
export function candidateText(row: PostRow): string {
  return [row.caption, ...row.events.map((e) => e.name)].join('\n');
}

function sortedById(rows: readonly PostRow[]): PostRow[] {
  return [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface DrawnCandidate {
  row: PostRow;
  cueGroup: string;
  stratum?: 'keyword' | 'fill-other' | 'fill-civic';
}

/** Posts that match no keyword, OTHER-typed ones first, then CIVIC-typed ones, each in seeded order; at most `needed`. Never a post in `exclude`. */
export function drawFillCandidates(rows: readonly PostRow[], random: () => number, exclude: ReadonlySet<string>, needed: number, list: readonly CueGroup[] = PUBLIC_SERVICE_CANDIDATE_CUES): DrawnCandidate[] {
  if (needed <= 0) return [];
  const other: PostRow[] = [];
  const civic: PostRow[] = [];
  for (const row of sortedById(rows)) {
    if (exclude.has(row.id) || matchCueGroups(candidateText(row), list).length > 0) continue;
    const types = new Set(row.events.flatMap((e) => e.types));
    if (types.has('OTHER')) other.push(row);
    else if (types.has('CIVIC')) civic.push(row);
  }
  return [
    ...shuffle(other, random).map((row) => ({ row, cueGroup: 'none', stratum: 'fill-other' as const })),
    ...shuffle(civic, random).map((row) => ({ row, cueGroup: 'none', stratum: 'fill-civic' as const })),
  ].slice(0, needed);
}

/** Up to 40 posts that match the candidate list, round robin over its groups, each group's posts in seeded order. */
export function drawCandidates(rows: readonly PostRow[], random: () => number, list: readonly CueGroup[] = PUBLIC_SERVICE_CANDIDATE_CUES): DrawnCandidate[] {
  const sorted = sortedById(rows);
  const pools = new Map<string, PostRow[]>();
  for (const g of list) pools.set(g.group, []);
  for (const row of sorted) {
    for (const group of matchCueGroups(candidateText(row), list)) pools.get(group)!.push(row);
  }
  const ordered = list.map((g) => ({ group: g.group, pool: shuffle(pools.get(g.group)!, random), at: 0 }));
  const taken = new Set<string>();
  const out: DrawnCandidate[] = [];
  let progressed = true;
  while (out.length < CANDIDATE_TOTAL && progressed) {
    progressed = false;
    for (const entry of ordered) {
      if (out.length >= CANDIDATE_TOTAL) break;
      while (entry.at < entry.pool.length && taken.has(entry.pool[entry.at].id)) entry.at += 1;
      if (entry.at >= entry.pool.length) continue;
      const row = entry.pool[entry.at];
      entry.at += 1;
      taken.add(row.id);
      out.push({ row, cueGroup: entry.group });
      progressed = true;
    }
  }
  return out;
}

/** The control stratum of a post: civic (any event typed CIVIC), else promotion (any PROMOTION), else other (no OTHER); otherwise none. */
export function controlStratumOf(row: PostRow): ControlStratum | null {
  const types = new Set(row.events.flatMap((e) => e.types));
  if (types.has('CIVIC')) return 'civic';
  if (types.has('PROMOTION')) return 'promotion';
  if (!types.has('OTHER')) return 'other';
  return null;
}

/** Up to 20 posts that match no keyword, 7 civic, 7 promotion and 6 other; a short stratum gives its places to the others in that order. */
export function drawControls(rows: readonly PostRow[], random: () => number, list: readonly CueGroup[] = PUBLIC_SERVICE_CANDIDATE_CUES): Array<{ row: PostRow; stratum: ControlStratum }> {
  const pools: Record<ControlStratum, PostRow[]> = { civic: [], promotion: [], other: [] };
  for (const row of sortedById(rows)) {
    if (matchCueGroups(candidateText(row), list).length > 0) continue;
    const stratum = controlStratumOf(row);
    if (stratum) pools[stratum].push(row);
  }
  const shuffled = { civic: shuffle(pools.civic, random), promotion: shuffle(pools.promotion, random), other: shuffle(pools.other, random) };
  const take: Record<ControlStratum, number> = { civic: 0, promotion: 0, other: 0 };
  let deficit = 0;
  for (const s of CONTROL_STRATA) {
    take[s] = Math.min(shuffled[s].length, CONTROL_QUOTAS[s]);
    deficit += CONTROL_QUOTAS[s] - take[s];
  }
  for (const s of CONTROL_STRATA) {
    const extra = Math.min(deficit, shuffled[s].length - take[s]);
    take[s] += extra;
    deficit -= extra;
  }
  return CONTROL_STRATA.flatMap((stratum) => shuffled[stratum].slice(0, take[stratum]).map((row) => ({ row, stratum })));
}

/** Shuffles both draws together and assigns the `index` (1 to n), so the order carries no group information. */
export function assignIndexes(candidates: readonly DrawnCandidate[], controls: ReadonlyArray<{ row: PostRow; stratum: ControlStratum }>, random: () => number): SampledPost[] {
  const all: Array<Omit<SampledPost, 'index'>> = [
    ...candidates.map((c) => ({ row: c.row, group: 'candidate' as const, stratum: c.stratum ?? ('keyword' as const), cueGroup: c.cueGroup })),
    ...controls.map((c) => ({ row: c.row, group: 'control' as const, stratum: c.stratum, cueGroup: 'none' })),
  ];
  return shuffle(all, random).map((s, i) => ({ ...s, index: i + 1 }));
}

/** Both draws from one seed: a pure function of the rows and the seed. */
export function drawSample(rows: readonly PostRow[], seed: number): SampledPost[] {
  const random = seededRandom(seed);
  const candidates = drawCandidates(rows, random);
  const drawn = new Set(candidates.map((c) => c.row.id));
  const controls = drawControls(rows.filter((r) => !drawn.has(r.id)), random);
  for (const c of controls) drawn.add(c.row.id); // the fill never takes a control and never reduces the controls
  const fill = drawFillCandidates(rows, random, drawn, CANDIDATE_TOTAL - candidates.length);
  return assignIndexes([...candidates, ...fill], controls, random);
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* The three wordings (built in memory from the frozen pre-Story-11.39 constants above)                                                              */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type Wording = 'P' | 'A' | 'B';
export const WORDINGS: readonly Wording[] = ['P', 'A', 'B'];
export const PARTICIPATION_MODES = ['compete', 'move', 'enjoy', 'learn', 'spend', 'other'] as const;
export const INFORM_MODE = 'inform';

const NOTICE =
  'an official notice or service from a government body, a state company, a public utility or a telecom operator that residents are meant to know about or act on ' +
  '(a SIM service, a road closure or traffic change, a vehicle-tax discount or amnesty, a toll opening, a planned power or water outage, an operator service notice), ' +
  'even when it also carries an offer or a discount';
const NOT_NOTICE = 'False for an event that people attend, and for an ordinary commercial promotion, sale or product launch that only mentions a government body, a utility or an operator.';

/** A substitution that does not match exactly one place throws before any request. */
export function replaceOnce(text: string, find: string, replacement: string): string {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`wording substitution matched ${parts.length - 1} places, expected exactly one`);
  return `${parts[0]}${replacement}${parts[1]}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SchemaNode = any;

function fresh<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const SPEND_TAIL = 'openings with deals). other: none of these';
const INFORM_SENTENCE = `inform: it is ${NOTICE}; people read it to know or act on it, not to attend or buy. `;

export interface ArmWording {
  systemInstruction: string;
  responseSchema: SchemaNode;
}

/** The system text and the response schema of one wording for one post arm; `names` are the event names of arm X. */
export function wordingFor(wording: Wording, arm: 'S' | 'X', names: readonly string[]): ArmWording {
  let systemInstruction = arm === 'S' ? FROZEN_PRE_11_39_S_SYSTEM : FROZEN_PRE_11_39_X_SYSTEM;
  const responseSchema: SchemaNode = fresh(arm === 'S' ? buildFrozenPre1139SchemaS() : buildFrozenPre1139SchemaX(names));
  const node: SchemaNode = arm === 'S' ? responseSchema : responseSchema.properties.events.items;
  const required: string[] = arm === 'S' ? responseSchema.required : node.required;
  if (wording === 'A') {
    if (arm === 'S') {
      systemInstruction = replaceOnce(systemInstruction, 'with five independent parts.', 'with six independent parts.');
      systemInstruction = replaceOnce(
        systemInstruction,
        '\n\nThe five parts do not depend on each other:',
        `\n\nPART "public service" - publicService:\nReturn publicService: true when this post is ${NOTICE}. ${NOT_NOTICE}\n\nThe six parts do not depend on each other:`
      );
    } else {
      systemInstruction = replaceOnce(
        systemInstruction,
        'is still move.\n\nThe two parts do not depend on each other',
        `is still move.\nFor each event of the list also return publicService: true when that event is ${NOTICE}. ${NOT_NOTICE}\n\nThe two parts do not depend on each other`
      );
    }
    node.properties.publicService = { type: 'BOOLEAN' };
    required.push('publicService');
  } else if (wording === 'B') {
    systemInstruction = replaceOnce(systemInstruction, SPEND_TAIL, `openings with deals). ${INFORM_SENTENCE}other: none of these`);
    node.properties.participationMode.enum.push(INFORM_MODE);
  }
  return { systemInstruction, responseSchema };
}

export interface ModelRequest {
  contents: string;
  systemInstruction: string;
  responseSchema: SchemaNode;
  responseMimeType: string;
  maxOutputTokens: number;
  model: string;
}

const NL = '\n';

/** The user content of the production second call, with no stored price and no location item (meaning 5). */
export function buildContents(caption: string, names: readonly string[]): string {
  const locations = `Location items (one JSON per line):${NL}(none)`;
  if (names.length === 0) throw new Error('a post needs at least one event name');
  return names.length === 1
    ? `Post caption:${NL}"${caption}"${NL}${NL}Event name:${NL}${names[0]}${NL}${NL}${locations}`
    : `Post caption:${NL}"${caption}"${NL}${NL}Events of this post:${NL}${names.map((name, i) => `${i + 1}. ${name}`).join(NL)}${NL}${NL}${locations}`;
}

export function buildArmRequest(wording: Wording, post: { caption: string; eventNames: readonly string[] }): ModelRequest {
  const arm = postArm(post.eventNames.length);
  const { systemInstruction, responseSchema } = wordingFor(wording, arm, post.eventNames);
  return {
    contents: buildContents(post.caption, post.eventNames),
    systemInstruction,
    responseSchema,
    responseMimeType: 'application/json',
    maxOutputTokens: postCallMaxOutputTokens(arm, 0),
    model: EXTRACTION_FROZEN_MODEL,
  };
}

/** The sha256 of each wording (both arms' texts and schemas, with placeholder names), printed by `plan` and recorded before the run. */
export function describeWordings(): Array<{ wording: Wording; sha256: string }> {
  return WORDINGS.map((wording) => {
    const s = wordingFor(wording, 'S', []);
    const x = wordingFor(wording, 'X', ['<event name 1>', '<event name 2>']);
    const text = [s.systemInstruction, JSON.stringify(s.responseSchema, null, 1), x.systemInstruction, JSON.stringify(x.responseSchema, null, 1)].join('\n---\n');
    return { wording, sha256: sha256(text) };
  });
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Files and parsers                                                                                                                     */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

/** One TSV cell: tab, CR, LF, U+2028, U+2029 and U+0085 become a space; a leading `=`, `+`, `-` or `@` is prefixed by `'` (spreadsheet formulas). */
export function tsvCell(value: string): string {
  const flat = value.replace(/[\s\u0085]/g, ' ');
  return /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
}

export interface SampleFiles {
  labels: string;
  inputs: string;
  counts: string;
}

export function buildSampleFiles(sample: readonly SampledPost[], meta: { seed: number; generated: Date; outOfScope: number }): SampleFiles {
  const labels = [LABELS_HEADER.join('\t')];
  const inputs: string[] = [];
  const counts = [
    `# seed=${meta.seed} candidates=${sample.filter((s) => s.group === 'candidate').length} controls=${sample.filter((s) => s.group === 'control').length} generated=${meta.generated.toISOString()} out_of_scope_posts=${meta.outOfScope}`,
    COUNTS_HEADER.join('\t'),
  ];
  for (const s of sample) {
    const names = s.row.events.map((e) => e.name);
    labels.push([String(s.index), tsvCell(s.row.url), tsvCell(names.join(' | ')), ''].join('\t'));
    inputs.push(JSON.stringify({ index: s.index, caption: s.row.caption, event_names: names }));
    counts.push([s.index, s.group, s.stratum, postArm(names.length), names.length, s.cueGroup, s.row.id].map((v) => tsvCell(String(v))).join('\t'));
  }
  return { labels: `${labels.join('\n')}\n`, inputs: `${inputs.join('\n')}\n`, counts: `${counts.join('\n')}\n` };
}

export interface FileShas {
  labels: string;
  inputs: string;
  counts: string;
}

/** Refuses a directory inside the repository outside `private/` and any existing sample file; returns the three paths. */
export function checkSampleOutput(directory: string, repoRoot: string): { labels: string; inputs: string; counts: string } {
  if (!isAllowedOutputDirectory(directory, repoRoot)) {
    throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
  }
  const paths = { labels: path.join(directory, LABELS_FILE), inputs: path.join(directory, INPUTS_FILE), counts: path.join(directory, COUNTS_FILE) };
  if (Object.values(paths).some((p) => fs.existsSync(p))) throw new RefusalError('Refused: a sample file already exists in --out; files are never overwritten.');
  return paths;
}

/** Writes the three files with the `wx` flag; a failure on a later file removes the earlier ones. */
export function writeSampleFiles(directory: string, files: SampleFiles, repoRoot: string, writeFile: typeof fs.writeFileSync = fs.writeFileSync): FileShas {
  const paths = checkSampleOutput(directory, repoRoot);
  fs.mkdirSync(directory, { recursive: true });
  const written: string[] = [];
  try {
    for (const key of ['labels', 'inputs', 'counts'] as const) {
      writeFile(paths[key], files[key], { flag: 'wx' });
      written.push(paths[key]);
    }
  } catch (error) {
    for (const p of written) fs.rmSync(p, { force: true });
    throw error;
  }
  return { labels: sha256(files.labels), inputs: sha256(files.inputs), counts: sha256(files.counts) };
}

function dataLines(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Strict reader of the labels file: a blank, unknown or repeated label or index is refused naming the index only. */
export function parseLabels(text: string): Map<number, Label> {
  const lines = dataLines(text);
  if (lines[0] !== LABELS_HEADER.join('\t')) throw new RefusalError('Refused: the labels file header is not the one `sample` wrote.');
  const out = new Map<number, Label>();
  lines.slice(1).forEach((line, i) => {
    const cells = line.split('\t');
    if (cells.length !== 4 || !/^\d+$/.test(cells[0]) || Number(cells[0]) < 1) throw new RefusalError(`Refused: labels row ${i + 1} is not index, post_url, event_names, label.`);
    const index = Number(cells[0]);
    if (out.has(index)) throw new RefusalError(`Refused: index ${index} appears twice in the labels file.`);
    const raw = cells[3].trim().toUpperCase();
    if (raw === '') throw new RefusalError(`Refused: the label of index ${index} is blank.`);
    if (!(LABEL_VALUES as readonly string[]).includes(raw)) throw new RefusalError(`Refused: the label of index ${index} is not PUBLIC_SERVICE, NOT or UNSURE.`);
    out.set(index, raw as Label);
  });
  if (out.size === 0) throw new RefusalError('Refused: the labels file holds no row.');
  return out;
}

export interface CountsRow {
  index: number;
  group: SampleGroup;
  stratum: SampleStratum;
  arm: 'S' | 'X';
  events: number;
  cueGroup: string;
  postId: string;
}

export interface CountsFile {
  seed: number;
  candidates: number;
  controls: number;
  rows: CountsRow[];
}

export function parseCountsFile(text: string): CountsFile {
  const lines = dataLines(text);
  const head = /^# seed=(\d+) candidates=(\d+) controls=(\d+) generated=\S+ out_of_scope_posts=(\d+)$/.exec(lines[0] ?? '');
  if (!head) throw new RefusalError('Refused: the counts file first line is not the one `sample` wrote.');
  if (lines[1] !== COUNTS_HEADER.join('\t')) throw new RefusalError('Refused: the counts file header is not the one `sample` wrote.');
  const cueGroups = new Set(['none', ...PUBLIC_SERVICE_CANDIDATE_CUES.map((g) => g.group)]);
  const rows: CountsRow[] = [];
  const seen = new Set<number>();
  lines.slice(2).forEach((line, i) => {
    const c = line.split('\t');
    const fail = (): never => {
      throw new RefusalError(`Refused: counts row ${i + 1} is not valid.`);
    };
    if (c.length !== 7 || !/^\d+$/.test(c[0]) || !/^\d+$/.test(c[4])) fail();
    const index = Number(c[0]);
    const events = Number(c[4]);
    const group = c[1];
    const stratum = c[2];
    if (index < 1 || seen.has(index) || events < 1 || events > MAX_EVENTS_PER_POST) fail();
    if (group !== 'candidate' && group !== 'control') fail();
    if (group === 'candidate' ? !(['keyword', ...FILL_STRATA] as string[]).includes(stratum) : !(CONTROL_STRATA as readonly string[]).includes(stratum)) fail();
    if (c[3] !== postArm(events)) fail();
    if (!cueGroups.has(c[5]) || c[6] === '') fail();
    seen.add(index);
    rows.push({ index, group: group as SampleGroup, stratum: stratum as SampleStratum, arm: c[3] as 'S' | 'X', events, cueGroup: c[5], postId: c[6] });
  });
  const candidates = rows.filter((r) => r.group === 'candidate').length;
  const controls = rows.filter((r) => r.group === 'control').length;
  if (candidates !== Number(head[2]) || controls !== Number(head[3])) throw new RefusalError('Refused: the counts file totals do not match its rows.');
  return { seed: Number(head[1]), candidates, controls, rows };
}

export interface InputRow {
  index: number;
  caption: string;
  eventNames: string[];
}

export function parseInputs(text: string): InputRow[] {
  const out: InputRow[] = [];
  const seen = new Set<number>();
  dataLines(text).forEach((line, i) => {
    const fail = (): never => {
      throw new RefusalError(`Refused: inputs line ${i + 1} is not valid.`);
    };
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return fail();
    }
    const o = value as Record<string, unknown>;
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return fail();
    if (Object.keys(o).sort().join(',') !== 'caption,event_names,index') return fail();
    const names = o.event_names;
    if (!Number.isInteger(o.index) || (o.index as number) < 1 || seen.has(o.index as number)) return fail();
    if (typeof o.caption !== 'string' || o.caption.trim() === '') return fail();
    if (!Array.isArray(names) || names.length < 1 || names.length > MAX_EVENTS_PER_POST || names.some((n) => typeof n !== 'string' || n.trim() === '')) return fail();
    seen.add(o.index as number);
    out.push({ index: o.index as number, caption: o.caption, eventNames: names as string[] });
  });
  if (out.length === 0) throw new RefusalError('Refused: the inputs file holds no row.');
  return out;
}

export interface AnswerCell {
  index: number;
  arm: Wording;
  status: 'ok' | 'malformed';
  eventsSent: number;
  eventsReturned: number;
  /** The participationMode of each returned event (closed list; `inform` only under B). */
  modes: string[];
  /** The publicService of each returned event (arm A only). */
  flags: boolean[];
  finish: string;
  tokensIn: number;
  tokensOut: number;
  tokensThinking: number;
}

const ANSWER_KEYS = ['arm', 'eventsReturned', 'eventsSent', 'finish', 'flags', 'index', 'modes', 'status', 'tokensIn', 'tokensOut', 'tokensThinking'].join(',');
const ALL_MODES: readonly string[] = [...PARTICIPATION_MODES, INFORM_MODE];

export function cellKey(index: number, arm: Wording): string {
  return `${index}:${arm}`;
}

const ANSWERS_HEADER_PREFIX = '# inputs_sha256=';

/** The first line of an answers file: the sha256 of the inputs file the answers were made from (R4). */
export function answersHeaderLine(inputsText: string): string {
  return `${ANSWERS_HEADER_PREFIX}${sha256(inputsText)}`;
}

/** Refuses an answers file that is not tied to this inputs file (a stale or foreign file, or one without the header). */
export function checkAnswersTie(answersText: string, inputsText: string): void {
  const first = dataLines(answersText)[0];
  if (first !== answersHeaderLine(inputsText)) {
    throw new RefusalError('Refused: the answers file was not made from this inputs file (or has no header); use a new --answers file for a new sample.');
  }
}

export function parseAnswers(text: string): AnswerCell[] {
  const out: AnswerCell[] = [];
  const seen = new Set<string>();
  dataLines(text).forEach((line, i) => {
    if (i === 0 && line.startsWith(ANSWERS_HEADER_PREFIX)) return;
    const fail = (): never => {
      throw new RefusalError(`Refused: answers line ${i + 1} is not valid.`);
    };
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return fail();
    }
    const o = value as Record<string, unknown>;
    if (typeof o !== 'object' || o === null || Array.isArray(o) || Object.keys(o).sort().join(',') !== ANSWER_KEYS) return fail();
    const count = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0;
    if (!Number.isInteger(o.index) || (o.index as number) < 1 || !(WORDINGS as readonly unknown[]).includes(o.arm)) return fail();
    if (o.status !== 'ok' && o.status !== 'malformed') return fail();
    if (!count(o.eventsSent) || !count(o.eventsReturned) || !count(o.tokensIn) || !count(o.tokensOut) || !count(o.tokensThinking)) return fail();
    if (!Array.isArray(o.modes) || o.modes.some((m) => !ALL_MODES.includes(m as string))) return fail();
    if (!Array.isArray(o.flags) || o.flags.some((f) => typeof f !== 'boolean')) return fail();
    if (typeof o.finish !== 'string' || !/^[A-Z_]{0,40}$/.test(o.finish)) return fail();
    const key = cellKey(o.index as number, o.arm as Wording);
    if (seen.has(key)) return fail();
    seen.add(key);
    out.push(o as unknown as AnswerCell);
  });
  return out;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* The run loop                                                                                                                          */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export interface ModelResult {
  text: string;
  finishReason?: string;
  usage?: { promptTokens?: number; outputTokens?: number; thinkingTokens?: number };
}

export type CallGemini = (apiKey: string, request: ModelRequest, signal?: AbortSignal) => Promise<ModelResult>;

export interface ModelFailure {
  name: string;
  status: number | null;
  transient: boolean;
}

/** What a model error may say: the class name and the HTTP status, never its message (it can echo the request). */
export function classifyModelError(error: unknown): ModelFailure {
  const e = error as { name?: unknown; status?: unknown; statusCode?: unknown; originalError?: { status?: unknown; statusCode?: unknown } } | null;
  const name = typeof e?.name === 'string' ? e.name.slice(0, 60) : typeof error;
  if (name === 'ModelTimeoutError') return { name, status: null, transient: true };
  const raw = name === 'GeminiRateLimitedError' ? 429 : (e?.status ?? e?.statusCode ?? e?.originalError?.status ?? e?.originalError?.statusCode);
  const status = typeof raw === 'number' ? raw : null;
  return { name, status, transient: status === 429 || status === 503 };
}

class ModelTimeoutError extends Error {
  constructor() {
    super('model request timed out');
    this.name = 'ModelTimeoutError';
  }
}

/** One request with a limit: the signal aborts the client, and the race frees the run even if the client ignores the signal. */
async function callWithTimeout(callGemini: CallGemini, apiKey: string, request: ModelRequest, limitMs: number): Promise<ModelResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ModelTimeoutError());
    }, limitMs);
  });
  try {
    return await Promise.race([callGemini(apiKey, request, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class ModelRunError extends Error {
  constructor(public readonly failure: ModelFailure) {
    super(`model request failed: ${failure.name}${failure.status === null ? '' : ` (HTTP ${failure.status})`}`);
  }
}

/** Reads one model answer into the closed values of its arm; anything else is `malformed` (never scored as zero). */
export function readModelAnswer(wording: Wording, arm: 'S' | 'X', text: string): Pick<AnswerCell, 'status' | 'eventsReturned' | 'modes' | 'flags'> {
  const malformed = (eventsReturned = 0) => ({ status: 'malformed' as const, eventsReturned, modes: [], flags: [] });
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return malformed();
  }
  const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const top = record(root);
  const items = arm === 'S' ? (top ? [top] : []) : Array.isArray(top?.events) ? (top!.events as unknown[]) : [];
  if (items.length === 0) return malformed();
  const allowed: readonly string[] = wording === 'B' ? ALL_MODES : PARTICIPATION_MODES;
  const modes: string[] = [];
  const flags: boolean[] = [];
  for (const item of items) {
    const r = record(item);
    if (!r || typeof r.participationMode !== 'string' || !allowed.includes(r.participationMode)) return malformed(items.length);
    modes.push(r.participationMode);
    if (wording === 'A') {
      if (typeof r.publicService !== 'boolean') return malformed(items.length);
      flags.push(r.publicService);
    }
  }
  return { status: 'ok', eventsReturned: items.length, modes, flags };
}

export interface RunArmsInput {
  inputs: readonly InputRow[];
  /** Cells already answered (a second call with the same files continues). */
  existing: readonly AnswerCell[];
  callGemini: CallGemini;
  apiKey: string;
  maxRequests: number;
  intervalMs: number;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Limit of one request; defaults to `REQUEST_TIMEOUT_MS`. */
  requestTimeoutMs?: number;
  /** Called with one JSON line per finished cell (the caller appends it to the answers file). */
  append: (line: string) => void;
}

export interface RunSummary {
  stopped: 'done' | 'budget' | 'rate-limit';
  requests: number;
  newCells: number;
  remainingCells: number;
}

/** Interleaved by post (P, A, B for one post, then the next); skips done cells; stops at the budget or at three 429 or 503 in a row. */
export async function runArms(input: RunArmsInput): Promise<RunSummary> {
  const done = new Set(input.existing.map((c) => cellKey(c.index, c.arm)));
  const todo = [...input.inputs]
    .sort((a, b) => a.index - b.index)
    .flatMap((post) => WORDINGS.map((wording) => ({ post, wording })))
    .filter(({ post, wording }) => !done.has(cellKey(post.index, wording)));
  let requests = 0;
  let consecutive = 0;
  let newCells = 0;
  let lastCallAt = Number.NEGATIVE_INFINITY;
  const summary = (stopped: RunSummary['stopped']): RunSummary => ({ stopped, requests, newCells, remainingCells: todo.length - newCells });
  for (const { post, wording } of todo) {
    for (;;) {
      if (requests >= input.maxRequests) return summary('budget');
      const wait = lastCallAt + input.intervalMs - input.now();
      if (wait > 0) await input.sleep(wait);
      lastCallAt = input.now();
      requests += 1;
      let result: ModelResult;
      try {
        result = await callWithTimeout(input.callGemini, input.apiKey, buildArmRequest(wording, { caption: post.caption, eventNames: post.eventNames }), input.requestTimeoutMs ?? REQUEST_TIMEOUT_MS);
      } catch (error) {
        const failure = classifyModelError(error);
        if (!failure.transient) throw new ModelRunError(failure);
        consecutive += 1;
        if (consecutive >= TRANSIENT_RUN_STOP) return summary('rate-limit');
        await input.sleep(TRANSIENT_WAIT_MS);
        continue;
      }
      consecutive = 0;
      const arm = postArm(post.eventNames.length);
      const finish = /^[A-Z_]{1,40}$/.test(result.finishReason ?? '') ? result.finishReason! : result.finishReason ? 'OTHER' : '';
      const cell: AnswerCell = {
        index: post.index,
        arm: wording,
        ...readModelAnswer(wording, arm, result.text),
        eventsSent: post.eventNames.length,
        finish,
        tokensIn: result.usage?.promptTokens ?? 0,
        tokensOut: result.usage?.outputTokens ?? 0,
        tokensThinking: result.usage?.thinkingTokens ?? 0,
      };
      input.append(JSON.stringify(cell, Object.keys(cell).sort()));
      newCells += 1;
      break;
    }
  }
  return summary('done');
}

export interface Prices {
  usdPerMillionInput: number;
  usdPerMillionOutput: number;
}

export function summarizeCost(cells: readonly AnswerCell[], prices: Prices): { requests: number; tokensIn: number; tokensOut: number; tokensThinking: number; usd: number } {
  const tokensIn = cells.reduce((sum, c) => sum + c.tokensIn, 0);
  const tokensOut = cells.reduce((sum, c) => sum + c.tokensOut, 0);
  const tokensThinking = cells.reduce((sum, c) => sum + c.tokensThinking, 0);
  // thinking tokens are billed as output
  const usd = (tokensIn * prices.usdPerMillionInput + (tokensOut + tokensThinking) * prices.usdPerMillionOutput) / 1_000_000;
  return { requests: cells.length, tokensIn, tokensOut, tokensThinking, usd };
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* The decision                                                                                                                          */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type FalsePositiveOrigin = 'promotion control' | 'civic control' | 'other control' | 'hard negative';

export interface WordingResult {
  wording: 'A' | 'B';
  positives: number;
  truePositives: number;
  controls: number;
  controlFalsePositives: number;
  hardNegatives: number;
  hardFalsePositives: number;
  /** The cells that were not a usable answer (a miss on a positive, a false positive on a negative; counted here). */
  malformed: number;
  /** Scored posts whose answer returned fewer events than were sent (counts only). */
  fewerEventsReturned: number;
  recallOk: boolean;
  controlsOk: boolean;
  hardOk: boolean;
  qualifies: boolean;
  falsePositivesByOrigin: Record<FalsePositiveOrigin, number>;
  /** False negatives split by the current answer of arm P for the same post. */
  falseNegativesReadAsSpend: number;
  falseNegativesOther: number;
}

export interface Decision {
  verdict: 'A' | 'B' | typeof VERDICT_NEITHER | typeof VERDICT_INSUFFICIENT | typeof VERDICT_INCOMPLETE;
  positives: number;
  controls: number;
  hardNegatives: number;
  unsure: number;
  missingCells: number;
  results: WordingResult[];
  /** Arm P reading `spend` in any event: positives, then controls. */
  pReadSpend: { positives: number; controls: number };
}

function positiveUnder(wording: 'A' | 'B', cell: AnswerCell): boolean {
  return cell.status === 'ok' && (wording === 'A' ? cell.flags.some(Boolean) : cell.modes.includes(INFORM_MODE));
}

/** On a post labelled NOT an unusable answer counts as a false positive (owner, 2026-12-25, R1); on a positive it is a miss. */
function falsePositiveUnder(wording: 'A' | 'B', cell: AnswerCell): boolean {
  return cell.status === 'malformed' || positiveUnder(wording, cell);
}

/** Applies the rule of Story 11.38 by integer tests. A positive is a post the owner labelled PUBLIC_SERVICE, from either draw. */
export function decide(labels: ReadonlyMap<number, Label>, counts: CountsFile, answers: readonly AnswerCell[]): Decision {
  const byIndex = new Map(counts.rows.map((r) => [r.index, r]));
  if (labels.size !== byIndex.size || [...labels.keys()].some((i) => !byIndex.has(i))) throw new RefusalError('Refused: the labels file and the counts file hold different indexes.');
  const rowsOf = (pick: (r: CountsRow, l: Label) => boolean) => counts.rows.filter((r) => pick(r, labels.get(r.index)!));
  const positives = rowsOf((_r, l) => l === 'PUBLIC_SERVICE');
  const controls = rowsOf((r, l) => r.group === 'control' && l === 'NOT');
  const hardNegatives = rowsOf((r, l) => r.group === 'candidate' && l === 'NOT');
  const unsure = rowsOf((_r, l) => l === 'UNSURE').length;
  const base = { positives: positives.length, controls: controls.length, hardNegatives: hardNegatives.length, unsure };
  const empty = { results: [] as WordingResult[], pReadSpend: { positives: 0, controls: 0 } };
  if (positives.length < MIN_LABELLED || controls.length < MIN_LABELLED || hardNegatives.length < MIN_HARD_NEGATIVES) return { verdict: VERDICT_INSUFFICIENT, ...base, missingCells: 0, ...empty };

  // an answers file made for another sample is refused (R4): every cell must belong to a counted post with the same number of events sent
  for (const c of answers) {
    const row = byIndex.get(c.index);
    if (!row || row.events !== c.eventsSent) throw new RefusalError('Refused: the answers file does not match the counts file (another sample?).');
  }
  const cells = new Map(answers.map((c) => [cellKey(c.index, c.arm), c]));
  const used = [...positives, ...controls, ...hardNegatives];
  const missingCells = used.reduce((n, r) => n + WORDINGS.filter((w) => !cells.has(cellKey(r.index, w))).length, 0);
  if (missingCells > 0) return { verdict: VERDICT_INCOMPLETE, ...base, missingCells, ...empty };

  const cellOf = (r: CountsRow, w: Wording): AnswerCell => cells.get(cellKey(r.index, w))!;
  const readsSpend = (r: CountsRow) => cellOf(r, 'P').modes.includes('spend');
  const results = (['A', 'B'] as const).map((wording): WordingResult => {
    const truePositives = positives.filter((r) => positiveUnder(wording, cellOf(r, wording))).length;
    const controlFalse = controls.filter((r) => falsePositiveUnder(wording, cellOf(r, wording)));
    const hardFalse = hardNegatives.filter((r) => falsePositiveUnder(wording, cellOf(r, wording)));
    const falseNegatives = positives.filter((r) => !positiveUnder(wording, cellOf(r, wording)));
    const originOf = (r: CountsRow): FalsePositiveOrigin => (r.stratum === 'civic' ? 'civic control' : r.stratum === 'promotion' ? 'promotion control' : 'other control');
    const falsePositivesByOrigin: Record<FalsePositiveOrigin, number> = { 'promotion control': 0, 'civic control': 0, 'other control': 0, 'hard negative': hardFalse.length };
    for (const r of controlFalse) falsePositivesByOrigin[originOf(r)] += 1;
    const recallOk = truePositives * 100 >= positives.length * RECALL_PERCENT;
    const controlsOk = controlFalse.length * 100 <= controls.length * CONTROL_FP_PERCENT;
    const hardOk = hardFalse.length * 100 <= hardNegatives.length * HARD_FP_PERCENT;
    return {
      wording,
      positives: positives.length,
      truePositives,
      controls: controls.length,
      controlFalsePositives: controlFalse.length,
      hardNegatives: hardNegatives.length,
      hardFalsePositives: hardFalse.length,
      malformed: used.filter((r) => cellOf(r, wording).status === 'malformed').length,
      fewerEventsReturned: used.filter((r) => cellOf(r, wording).eventsReturned < cellOf(r, wording).eventsSent).length,
      recallOk,
      controlsOk,
      hardOk,
      qualifies: recallOk && controlsOk && hardOk,
      falsePositivesByOrigin,
      falseNegativesReadAsSpend: falseNegatives.filter(readsSpend).length,
      falseNegativesOther: falseNegatives.filter((r) => !readsSpend(r)).length,
    };
  });
  const [a, b] = results;
  // a tie goes to A (owner, 2026-12-25): B only when A fails and B qualifies
  const verdict = a.qualifies ? 'A' : b.qualifies ? 'B' : VERDICT_NEITHER;
  return { verdict, ...base, missingCells: 0, results, pReadSpend: { positives: positives.filter(readsSpend).length, controls: controls.filter(readsSpend).length } };
}

export function formatDecision(d: Decision): string[] {
  const lines = [
    `labelled positives (PUBLIC_SERVICE, either draw): ${d.positives}; controls labelled NOT: ${d.controls}; hard negatives (keyword candidates labelled NOT): ${d.hardNegatives}; UNSURE (in no rate): ${d.unsure}`,
  ];
  if (d.verdict === VERDICT_INSUFFICIENT) {
    lines.push(`${VERDICT_INSUFFICIENT}: at least ${MIN_LABELLED} positives, ${MIN_LABELLED} controls and ${MIN_HARD_NEGATIVES} hard negatives are needed; treated as "neither qualifies": stop and ask the owner.`);
    return lines;
  }
  if (d.verdict === VERDICT_INCOMPLETE) {
    lines.push(`${VERDICT_INCOMPLETE}: ${d.missingCells} answer cell(s) are missing (never scored as zero); run \`run\` again with the same files to continue.`);
    return lines;
  }
  lines.push(`arm P (production wording) reads spend in any event: ${d.pReadSpend.positives} of ${d.positives} positives, ${d.pReadSpend.controls} of ${d.controls} controls`);
  for (const r of d.results) {
    lines.push(
      `wording ${r.wording}: positives ${r.positives}, true positives ${r.truePositives} (recall test ${r.recallOk ? 'pass' : 'fail'}); controls ${r.controls}, control false positives ${r.controlFalsePositives} (test ${r.controlsOk ? 'pass' : 'fail'}); hard negatives ${r.hardNegatives}, hard false positives ${r.hardFalsePositives} (test ${r.hardOk ? 'pass' : 'fail'}); not-usable answers ${r.malformed} (counted as false positives on a NOT post, as a miss on a positive); ${r.qualifies ? 'QUALIFIES' : 'does not qualify'}`,
      `wording ${r.wording}: scored posts that returned fewer events than were sent: ${r.fewerEventsReturned}`,
      `wording ${r.wording} false positives by origin: ${(Object.keys(r.falsePositivesByOrigin) as FalsePositiveOrigin[]).map((k) => `${k} ${r.falsePositivesByOrigin[k]}`).join(', ')}; false negatives read as spend by P ${r.falseNegativesReadAsSpend}, otherwise ${r.falseNegativesOther}`
    );
  }
  lines.push(`verdict: ${d.verdict}`);
  if (d.verdict === VERDICT_NEITHER) lines.push('Story 11.39 does not start: report these counts to the owner.');
  return lines;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Readers (read only)                                                                                                                   */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

/** Primary posts of 1 to 10 live events with a stored caption; a post with more events is counted apart. */
export async function readPostPopulation(executor: DbExecutor): Promise<PostPopulation> {
  const live = and(activeOnly(events), isNull(events.mergedIntoEventId));
  const found = await executor
    .select({ postId: posts.id, url: posts.postUrl, caption: posts.content, eventId: events.id, name: events.eventName, types: events.types })
    .from(events)
    .innerJoin(posts, eq(posts.id, events.postId))
    .where(live);
  const byPost = new Map<string, { url: string; caption: string; events: Array<{ id: string; name: string; types: readonly string[] }> }>();
  for (const r of found) {
    if (typeof r.caption !== 'string' || r.caption.trim() === '') continue;
    const entry = byPost.get(r.postId) ?? { url: r.url, caption: r.caption, events: [] };
    entry.events.push({ id: r.eventId, name: r.name, types: r.types ?? [] });
    byPost.set(r.postId, entry);
  }
  const rows: PostRow[] = [];
  let outOfScope = 0;
  for (const [id, entry] of byPost) {
    if (entry.events.length > MAX_EVENTS_PER_POST) {
      outOfScope += 1;
      continue;
    }
    const ordered = [...entry.events].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1));
    rows.push({ id, url: entry.url, caption: entry.caption, events: ordered.map((e) => ({ name: e.name, types: e.types })) });
  }
  return { rows: sortedById(rows), outOfScope };
}

export interface ActiveEventText {
  id: string;
  /** The stored event name, description and schedule titles, each matched on its own. */
  texts: string[];
  types: string[];
}

/** Active events (the one active-event condition at `now`) with the stored fields the G4 cue list reads; never a caption. */
export async function readActiveEventTexts(executor: DbExecutor, now: Date): Promise<ActiveEventText[]> {
  const condition = and(buildActiveEventCondition(now.toISOString(), events), isNull(events.mergedIntoEventId));
  const base = await executor.select({ id: events.id, name: events.eventName, description: events.description, types: events.types }).from(events).where(condition);
  const titles = await executor.select({ eventId: schedules.eventId, title: schedules.title }).from(schedules).innerJoin(events, eq(events.id, schedules.eventId)).where(condition);
  const titlesBy = new Map<string, string[]>();
  for (const t of titles) if (typeof t.title === 'string' && t.title.trim() !== '') titlesBy.set(t.eventId, [...(titlesBy.get(t.eventId) ?? []), t.title]);
  return base.map((e) => ({
    id: e.id,
    texts: [e.name, ...(typeof e.description === 'string' && e.description.trim() !== '' ? [e.description] : []), ...(titlesBy.get(e.id) ?? [])],
    types: e.types ?? [],
  }));
}

export interface KeywordCounts {
  scanned: number;
  perGroup: Map<string, number>;
  perTerm: Map<string, number>;
  union: number;
  eligibleUnion: number;
}

/** Events typed with one of these are not part of Story 11.29's G4 work. */
export const G4_EXCLUDED_TYPES = ['ACTIVITY', 'PUBLIC_SERVICE'] as const;

export function countKeywords(rows: readonly ActiveEventText[], list: readonly CueGroup[] = PUBLIC_SERVICE_G4_CUES): KeywordCounts {
  const perGroup = new Map(list.map((g) => [g.group, 0]));
  const perTerm = new Map<string, number>(list.flatMap((g) => g.terms.map((t) => [`${g.group}/${t}`, 0] as const)));
  let union = 0;
  let eligibleUnion = 0;
  for (const row of rows) {
    const hits = new Set<string>(row.texts.flatMap((text) => matchCueTerms(text, list).map((m) => `${m.group}/${m.term}`)));
    if (hits.size === 0) continue;
    union += 1;
    if (!row.types.some((t) => (G4_EXCLUDED_TYPES as readonly string[]).includes(t))) eligibleUnion += 1;
    for (const key of hits) perTerm.set(key, (perTerm.get(key) ?? 0) + 1);
    for (const group of new Set([...hits].map((k) => k.split('/')[0]))) perGroup.set(group, (perGroup.get(group) ?? 0) + 1);
  }
  return { scanned: rows.length, perGroup, perTerm, union, eligibleUnion };
}

export function formatKeywordCounts(c: KeywordCounts, list: readonly CueGroup[] = PUBLIC_SERVICE_G4_CUES): string[] {
  const lines = [`G4 cue list sha256: ${cueListSha256(list)}`, `active events scanned: ${c.scanned}`];
  for (const g of list) {
    lines.push(`group ${g.group}: ${c.perGroup.get(g.group) ?? 0}`);
    for (const t of g.terms) lines.push(`  term ${g.group}/${t}: ${c.perTerm.get(`${g.group}/${t}`) ?? 0}`);
  }
  lines.push(`union (the size of Story 11.29 group G4): ${c.union}`, `G4-eligible union (not typed ${G4_EXCLUDED_TYPES.join(' or ')}): ${c.eligibleUnion}`);
  return lines;
}

/* ----------------------------------------------------------------------------------------------------------------------------------- */
/* Modes and the entry point                                                                                                             */
/* ----------------------------------------------------------------------------------------------------------------------------------- */

export type Command =
  | { mode: 'plan' }
  | { mode: 'keywords' }
  | { mode: 'sample'; seed: number; out: string }
  | {
      mode: 'run';
      labels: string;
      inputs: string;
      answers: string;
      maxRequests: number;
      usdPerMillionInput: number;
      usdPerMillionOutput: number;
      intervalMs: number;
      labelsSha256?: string;
    }
  | { mode: 'decide'; labels: string; countsFile: string; answers: string };

const OPTION_DEFINITIONS = {
  seed: { type: 'string' },
  out: { type: 'string' },
  labels: { type: 'string' },
  inputs: { type: 'string' },
  answers: { type: 'string' },
  'counts-file': { type: 'string' },
  'max-requests': { type: 'string' },
  'usd-per-million-input': { type: 'string' },
  'usd-per-million-output': { type: 'string' },
  'interval-ms': { type: 'string' },
  'labels-sha256': { type: 'string' },
} as const;

const MODE_FLAGS: Record<string, { required: string[]; optional: string[] }> = {
  plan: { required: [], optional: [] },
  keywords: { required: [], optional: [] },
  sample: { required: ['seed', 'out'], optional: [] },
  run: {
    required: ['labels', 'inputs', 'answers', 'max-requests', 'usd-per-million-input', 'usd-per-million-output'],
    optional: ['interval-ms', 'labels-sha256'],
  },
  decide: { required: ['labels', 'counts-file', 'answers'], optional: [] },
};

const USAGE =
  'Usage: plan | sample --seed <integer> --out <directory> | run --labels <file> --inputs <file> --answers <file> --max-requests <n> ' +
  '--usd-per-million-input <price> --usd-per-million-output <price> [--interval-ms <ms>] [--labels-sha256 <hex>] | decide --labels <file> --counts-file <file> --answers <file> | keywords';

/** Strict: an unknown mode, flag or positional, a repeated or valueless flag, and a missing required flag are all refused. There is no dry-run flag. */
export function parseArgs(argv: readonly string[]): Command {
  let parsed;
  try {
    parsed = nodeParseArgs({ args: [...argv], options: OPTION_DEFINITIONS, allowPositionals: true, strict: true, tokens: true });
  } catch {
    throw new UsageError(`Unknown, repeated or incomplete argument. ${USAGE}`);
  }
  const mode = parsed.positionals[0];
  if (parsed.positionals.length !== 1 || !mode || !Object.hasOwn(MODE_FLAGS, mode)) throw new UsageError(USAGE);
  const names: string[] = parsed.tokens.flatMap((t) => (t.kind === 'option' ? [t.name as string] : []));
  const rule = MODE_FLAGS[mode];
  if (new Set(names).size !== names.length || names.some((n) => !rule.required.includes(n) && !rule.optional.includes(n))) throw new UsageError(`Unknown or repeated argument for ${mode}. ${USAGE}`);
  for (const flag of rule.required) if (!names.includes(flag)) throw new UsageError(`Missing --${flag} for ${mode}.`);
  const v = parsed.values as Record<string, string | undefined>;
  const whole = (flag: string, min: number, max: number): number => {
    const raw = v[flag]!;
    if (!/^\d{1,10}$/.test(raw) || Number(raw) < min || Number(raw) > max) throw new UsageError(`--${flag} must be an integer from ${min} to ${max}.`);
    return Number(raw);
  };
  const price = (flag: string): number => {
    const raw = v[flag]!;
    if (!/^\d{1,6}(\.\d{1,8})?$/.test(raw)) throw new UsageError(`--${flag} must be a non-negative decimal number.`);
    return Number(raw);
  };
  if (mode === 'plan' || mode === 'keywords') return { mode };
  if (mode === 'sample') return { mode, seed: whole('seed', 0, 4294967295), out: v.out! };
  if (mode === 'decide') return { mode, labels: v.labels!, countsFile: v['counts-file']!, answers: v.answers! };
  const labelsSha = v['labels-sha256'];
  if (labelsSha !== undefined && !/^[0-9a-fA-F]{64}$/.test(labelsSha)) throw new UsageError('--labels-sha256 must be 64 hexadecimal characters.');
  return {
    mode: 'run',
    labels: v.labels!,
    inputs: v.inputs!,
    answers: v.answers!,
    maxRequests: whole('max-requests', 1, MAX_REQUESTS_LIMIT),
    usdPerMillionInput: price('usd-per-million-input'),
    usdPerMillionOutput: price('usd-per-million-output'),
    intervalMs: v['interval-ms'] === undefined ? DEFAULT_INTERVAL_MS : whole('interval-ms', 0, 600_000),
    ...(labelsSha === undefined ? {} : { labelsSha256: labelsSha.toLowerCase() }),
  };
}

export interface PocIO {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
  repoRoot: string;
  /** Runs `work` in a read-only transaction that has already passed the RLS-bypass check. */
  readOnly<T>(url: string, work: (executor: DbExecutor) => Promise<T>): Promise<T>;
  /** Loads the model client; called only by `run`, after every check, and never at module load (AD-32). */
  loadCallGemini?: () => Promise<CallGemini>;
  sleep?: (ms: number) => Promise<void>;
}

function readFileOrRefuse(file: string, flag: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new RefusalError(`Refused: the file given to ${flag} could not be read.`);
  }
}

export function runPlan(): string[] {
  return [
    `model: ${EXTRACTION_FROZEN_MODEL}`,
    ...describeWordings().map((w) => `wording ${w.wording} sha256: ${w.sha256}`),
    `G4 cue list sha256: ${cueListSha256(PUBLIC_SERVICE_G4_CUES)}`,
    `candidate cue list sha256: ${cueListSha256(PUBLIC_SERVICE_CANDIDATE_CUES)}`,
    'Record the three wording hashes before `run`, and the G4 cue list hash before `keywords`. `plan` makes no request and reads no database.',
  ];
}

export async function runSample(executor: DbExecutor, now: Date, command: { seed: number; out: string }, repoRoot: string): Promise<string[]> {
  checkSampleOutput(command.out, repoRoot); // before the long read: a used folder must not cost a whole run over the slow link
  const population = await readPostPopulation(executor);
  const sample = drawSample(population.rows, command.seed);
  const files = buildSampleFiles(sample, { seed: command.seed, generated: now, outOfScope: population.outOfScope });
  const shas = writeSampleFiles(command.out, files, repoRoot);
  // only the seed, the sizes and the hashes: no count of any candidate pool is opened before the labels exist
  return [
    `seed: ${command.seed}`,
    `candidates: ${sample.filter((s) => s.group === 'candidate').length}; controls: ${sample.filter((s) => s.group === 'control').length}`,
    `candidate cue list sha256: ${cueListSha256(PUBLIC_SERVICE_CANDIDATE_CUES)}`,
    `${LABELS_FILE} sha256: ${shas.labels}`,
    `${INPUTS_FILE} sha256: ${shas.inputs}`,
    `${COUNTS_FILE} sha256: ${shas.counts}`,
    'Give each label (PUBLIC_SERVICE, NOT or UNSURE) yourself; no session fills one. Do not open the counts file or run `run` before the labels are complete; record the labels sha256 first.',
  ];
}

export async function runKeywords(executor: DbExecutor, now: Date): Promise<string[]> {
  return formatKeywordCounts(countKeywords(await readActiveEventTexts(executor, now)));
}

export function runDecide(command: { labels: string; countsFile: string; answers: string }): string[] {
  const labelsText = readFileOrRefuse(command.labels, '--labels');
  const countsText = readFileOrRefuse(command.countsFile, '--counts-file');
  const answersText = readFileOrRefuse(command.answers, '--answers');
  const decision = decide(parseLabels(labelsText), parseCountsFile(countsText), parseAnswers(answersText));
  return [
    `labels file read, sha256: ${sha256(labelsText)}`,
    `counts file read, sha256: ${sha256(countsText)}`,
    `answers file read, sha256: ${sha256(answersText)}`,
    ...formatDecision(decision),
  ];
}

export async function runModel(command: Extract<Command, { mode: 'run' }>, io: PocIO): Promise<string[]> {
  const apiKey = io.env[API_KEY_VARIABLE];
  if (!apiKey) throw new RefusalError(`Refused: ${API_KEY_VARIABLE} is not set in the environment (the run is the owner's; the key is never a flag).`);
  const labelsText = readFileOrRefuse(command.labels, '--labels');
  if (command.labelsSha256 !== undefined && sha256(labelsText) !== command.labelsSha256) throw new RefusalError('Refused: the labels file differs from --labels-sha256.');
  const labels = parseLabels(labelsText);
  const inputsText = readFileOrRefuse(command.inputs, '--inputs');
  const inputs = parseInputs(inputsText);
  if (inputs.length !== labels.size || inputs.some((i) => !labels.has(i.index))) throw new RefusalError('Refused: the inputs file and the labels file hold different indexes.');
  if (!isAllowedOutputDirectory(path.dirname(path.resolve(command.answers)), io.repoRoot)) {
    throw new RefusalError('Refused: --answers must be outside the repository or inside a folder named private/ (gitignored).');
  }
  const answersExist = fs.existsSync(command.answers) && fs.statSync(command.answers).size > 0;
  if (answersExist) checkAnswersTie(fs.readFileSync(command.answers, 'utf8'), inputsText);
  const existing = answersExist ? parseAnswers(fs.readFileSync(command.answers, 'utf8')) : [];
  if (existing.some((c) => !labels.has(c.index))) throw new RefusalError('Refused: the answers file holds an index the labels file does not.');
  if (!io.loadCallGemini) throw new RefusalError('Refused: no model client is wired (internal).');
  const callGemini = await io.loadCallGemini();
  fs.mkdirSync(path.dirname(path.resolve(command.answers)), { recursive: true });
  if (!answersExist) fs.writeFileSync(command.answers, `${answersHeaderLine(inputsText)}\n`);
  const summary = await runArms({
    inputs,
    existing,
    callGemini,
    apiKey,
    maxRequests: command.maxRequests,
    intervalMs: command.intervalMs,
    sleep: io.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    now: () => io.now().getTime(),
    append: (line) => fs.appendFileSync(command.answers, `${line}\n`),
  });
  const all = parseAnswers(fs.readFileSync(command.answers, 'utf8'));
  const cost = summarizeCost(all, command);
  const unsure = [...labels.values()].filter((l) => l === 'UNSURE').length;
  return [
    `requests sent in this run: ${summary.requests}; cells answered in this run: ${summary.newCells}; cells still to answer: ${summary.remainingCells}`,
    `stopped: ${summary.stopped}${summary.stopped === 'done' ? '' : ' (the answers file is kept; run again with the same files to continue)'}`,
    `cells in the answers file: ${cost.requests} of ${labels.size * WORDINGS.length} (posts labelled UNSURE are included: ${unsure})`,
    `tokens in ${cost.tokensIn}, out ${cost.tokensOut}, thinking ${cost.tokensThinking}; cost US$ ${cost.usd.toFixed(4)} at the prices given`,
    `answers file sha256: ${sha256(fs.readFileSync(command.answers, 'utf8'))}`,
  ];
}

export async function runPoc(io: PocIO): Promise<number> {
  let command: Command;
  try {
    command = parseArgs(io.argv);
    if (command.mode === 'sample' && !isAllowedOutputDirectory(command.out, io.repoRoot)) {
      throw new RefusalError('Refused: --out must be outside the repository or inside a folder named private/ (gitignored).');
    }
    if ((command.mode === 'sample' || command.mode === 'keywords') && !io.env.DATABASE_URL?.trim()) {
      throw new RefusalError('Refused: DATABASE_URL (a read-only URL with BYPASSRLS) is not set.');
    }
    if (command.mode === 'run' && !io.env[API_KEY_VARIABLE]) {
      throw new RefusalError(`Refused: ${API_KEY_VARIABLE} is not set in the environment (the run is the owner's; the key is never a flag).`);
    }
  } catch (error) {
    io.error(error instanceof UsageError || error instanceof RefusalError ? error.message : 'Refused.');
    return EXIT_REFUSED;
  }
  try {
    const now = io.now();
    let lines: string[];
    if (command.mode === 'plan') lines = runPlan();
    else if (command.mode === 'decide') lines = runDecide(command);
    else if (command.mode === 'run') lines = await runModel(command, io);
    else if (command.mode === 'keywords') lines = await io.readOnly(io.env.DATABASE_URL!.trim(), (executor) => runKeywords(executor, now));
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
    if (error instanceof ModelRunError) {
      io.error(`${error.message}; the answers file is kept.`);
      return EXIT_FAILED;
    }
    io.error(describeUnexpectedFailure(error, 'poc-public-service-call'));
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

/** The model client, by dynamic import and only for `run` (as the replay gate does): the module sets its placeholder variables first. */
async function loadProductionModelClient(): Promise<CallGemini> {
  const { prepareEvalEnv } = await import('../src/lib/ai-gateway/extraction-eval-run.js');
  prepareEvalEnv();
  const { callGeminiGenerateContent } = await import('../src/lib/ai-gateway/gemini-client.js');
  return callGeminiGenerateContent as CallGemini;
}

if (require.main === module) {
  void runPoc({
    argv: process.argv.slice(2),
    env: process.env,
    now: () => new Date(),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    repoRoot: path.resolve(__dirname, '..', '..', '..'),
    readOnly: openProductionConnection,
    loadCallGemini: loadProductionModelClient,
  })
    // exitCode, not exit(): a piped stdout must drain first (the hashes and counts are the whole result)
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error('poc-public-service-call failed.');
      process.exitCode = EXIT_FAILED;
    });
}
