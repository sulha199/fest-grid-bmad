import { PARTICIPATION_MODES, REGISTRATION_AUDIENCES, SCHEDULE_STAGES } from '@festgrid/shared-types';
import type { ParticipationModeValue, RegistrationAudienceValue, ScheduleStage, ScheduleStageSource } from '@festgrid/shared-types';
import { classifyEventStages } from './classify-stage.js';
import { cutText, stripLoneSurrogates } from './cut-text.js';
import { PRIZE_KINDS, PROMO_KINDS, type PrizeFact, type PromoFact } from './highlight-facts.js';

/**
 * Story 11.4: pure rules over what the frozen prompts return. Nothing here edits a prompt; it decides what is stored.
 */

/** The eight values of the post-extraction call's `activityType` (frozen schema; `NONE` = the event itself). Matching input only, no CHECK. */
export const ACTIVITY_TYPES = [
  'NONE',
  'RACE_PACK_COLLECTION',
  'REGISTRATION',
  'TECHNICAL_MEETING',
  'AWARDING',
  'ANNOUNCEMENT',
  'SIDE_ACTIVITY',
  'OTHER',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** The two members the matcher and the display flags name, looked up by member name so a reorder of the list cannot change them. */
export const ACTIVITY_TYPE_NONE: ActivityType = ACTIVITY_TYPES.find((t) => t === 'NONE')!;
export const ACTIVITY_TYPE_RACE_PACK_COLLECTION: ActivityType = ACTIVITY_TYPES.find((t) => t === 'RACE_PACK_COLLECTION')!;

const CORE_EVENT_NAME_MAX_LENGTH = 120;

function member<T extends string>(list: readonly T[], value: unknown): T | null {
  return typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : null;
}

/** An unknown value is `null`, never guessed. */
export function normalizeRegistrationAudience(value: unknown): RegistrationAudienceValue | null {
  return member(REGISTRATION_AUDIENCES, value);
}

export function normalizeParticipationMode(value: unknown): ParticipationModeValue | null {
  return member(PARTICIPATION_MODES, value);
}

export function normalizeActivityType(value: unknown): ActivityType | null {
  return member(ACTIVITY_TYPES, value);
}

/**
 * Story 11.39: the second call's `publicService` answer. `true` or `false` only for a JSON boolean; anything else (the string
 * `"true"`, a number, `undefined`) is `null`, never guessed. The field is a matching input: applied to the event's types and never
 * stored or exposed (AD-60 Rule 5).
 */
export function normalizePublicService(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/** A trimmed, whitespace-collapsed name of at most 120 characters; blank or not a string is `null`. */
export function normalizeCoreEventName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = cutText(stripLoneSurrogates(value).replace(/\s+/g, ' ').trim(), CORE_EVENT_NAME_MAX_LENGTH).trim();
  return name === '' ? null : name;
}

export interface EventNamingResult {
  coreEventName: string | null;
  activityType: ActivityType | null;
  registrationAudience: RegistrationAudienceValue | null;
  participationMode: ParticipationModeValue | null;
}

/** The naming, audience and mode part of one event's second-call answer, each field validated alone. */
export function readEventNaming(raw: unknown): EventNamingResult {
  const row = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    coreEventName: normalizeCoreEventName(row.coreEventName),
    activityType: normalizeActivityType(row.activityType),
    registrationAudience: normalizeRegistrationAudience(row.registrationAudience),
    participationMode: normalizeParticipationMode(row.participationMode),
  };
}

/** The free cues of the POC composer (`FREE_CUE`): gratis, free, tanpa biaya, tidak dipungut, bebas biaya, cuma-cuma, no fee, `Rp 0`. */
const FREE_CUE_RE = /(gratis|\bfree\b|tanpa biaya|tidak dipungut|bebas biaya|cuma-cuma|no fee|rp\.?\s?0\b)/i;

/** True when the caption carries a free cue. A negated mention ("tidak gratis", "not free") is not understood: recorded gap (gate item 1). */
export function captionHasFreeCue(caption: string | null | undefined): boolean {
  return FREE_CUE_RE.test(String(caption ?? ''));
}

/**
 * What `events.is_free` stores (owner 2026-12-14, gate item 1): `true` only when the model said so AND the caption has a free cue,
 * otherwise `null`. A model `false` or an absent value is `null` too (false would claim the entry is known to be paid).
 */
export function decideIsFree(isFree: boolean | null | undefined, caption: string | null | undefined): true | null {
  return isFree === true && captionHasFreeCue(caption) ? true : null;
}

export interface StageGuardRow {
  title: string | null;
  startDate: string | null;
  endDate: string | null;
  /** The model's stage value as returned (any string, or missing). */
  stage: unknown;
}

export interface GuardedStage {
  stage: ScheduleStage;
  stageSource: Extract<ScheduleStageSource, 'model' | 'rule_v2'>;
}

function isStage(value: unknown): value is ScheduleStage {
  return typeof value === 'string' && (SCHEDULE_STAGES as readonly string[]).includes(value);
}

/**
 * The stage guard (AD-58 Rule 1, Story 11.4), for the rows of ONE event, in order. A row whose model stage is one of the six keeps it with
 * source `model`, never changed by the guard; a row whose stage is missing or not one of the six gets the title rule
 * (`classifyEventStages`, run over all rows of the event so the ticket-sale fix sees them) with source `rule_v2`.
 */
export function guardScheduleStages(rows: readonly StageGuardRow[]): GuardedStage[] {
  const byRule = classifyEventStages(rows);
  return rows.map((row, i) =>
    isStage(row.stage) ? { stage: row.stage, stageSource: 'model' } : { stage: byRule[i], stageSource: 'rule_v2' },
  );
}

function asArray(stored: unknown): unknown[] {
  let value = stored;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

function kindOf<T extends string>(list: readonly T[], value: unknown): T {
  return (list as readonly string[]).includes(value as string) ? (value as T) : ('OTHER' as T);
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Typed prize facts from the model's `prizes` or from `events.prizes` (jsonb written through Drizzle: an array, or a jsonb STRING holding
 * the array, BUG-063). An item without a value is dropped; an unknown kind becomes `OTHER`; a bare string (a row stored before the
 * migration as text) becomes an `OTHER` fact. NULL, an unreadable string and anything that is not an array are `[]`.
 */
export function readPrizeFacts(stored: unknown): PrizeFact[] {
  const facts: PrizeFact[] = [];
  for (const item of asArray(stored)) {
    if (typeof item === 'string') {
      if (cleanText(item) !== '') facts.push({ kind: 'OTHER', value: cleanText(item) });
      continue;
    }
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const value = cleanText(row.value);
    if (value === '') continue;
    const fact: PrizeFact = { kind: kindOf(PRIZE_KINDS, row.kind), value };
    if (typeof row.isTotal === 'boolean') fact.isTotal = row.isTotal;
    facts.push(fact);
  }
  return facts;
}

/** The promo twin of `readPrizeFacts`. */
export function readPromoFacts(stored: unknown): PromoFact[] {
  const facts: PromoFact[] = [];
  for (const item of asArray(stored)) {
    if (typeof item === 'string') {
      if (cleanText(item) !== '') facts.push({ kind: 'OTHER', value: cleanText(item) });
      continue;
    }
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const value = cleanText(row.value);
    if (value === '') continue;
    const fact: PromoFact = { kind: kindOf(PROMO_KINDS, row.kind), value };
    const conditions = cleanText(row.conditions);
    if (conditions !== '') fact.conditions = conditions;
    facts.push(fact);
  }
  return facts;
}

/** Write-path bounds (Story 11.4 review patch 3, owner 2026-12-14; rc-prompt-spec "bounded shapes"). Never applied when reading stored rows. */
export const EXTRACTED_FACT_LIST_MAX_ENTRIES = 6;
export const EXTRACTED_INCLUSION_MAX_LENGTH = 40;
export const EXTRACTED_PRIZE_VALUE_MAX_LENGTH = 80;
export const EXTRACTED_PROMO_VALUE_MAX_LENGTH = 80;
export const EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH = 80;

/** A model text about to be stored: lone surrogates removed, then trimmed, so a text that was only a lone surrogate is empty. */
function storedText(value: string): string {
  return stripLoneSurrogates(value).trim();
}

/**
 * Write path only: strips lone surrogates (the model's own, anywhere in a text), cuts each text with `cutText` (a `slice` that never leaves
 * half an emoji), like the tier conditions, and keeps the FIRST 6 entries that are not empty after that. An entry that is empty after the
 * strip is skipped and does not use a slot. A promo's `conditions` that are empty after the strip are left out (no `conditions` key), like
 * an absent value.
 */
export function boundExtractedFacts(facts: {
  prizes: readonly PrizeFact[];
  promos: readonly PromoFact[];
  inclusions: readonly string[];
}): { prizes: PrizeFact[]; promos: PromoFact[]; inclusions: string[] } {
  const max = EXTRACTED_FACT_LIST_MAX_ENTRIES;
  const prizes: PrizeFact[] = [];
  for (const prize of facts.prizes) {
    if (prizes.length === max) break;
    const value = cutText(storedText(prize.value), EXTRACTED_PRIZE_VALUE_MAX_LENGTH);
    if (value !== '') prizes.push({ ...prize, value });
  }
  const promos: PromoFact[] = [];
  for (const promo of facts.promos) {
    if (promos.length === max) break;
    const value = cutText(storedText(promo.value), EXTRACTED_PROMO_VALUE_MAX_LENGTH);
    if (value === '') continue;
    const { conditions: rawConditions, ...rest } = promo;
    const out: PromoFact = { ...rest, value };
    const conditions = cutText(storedText(rawConditions ?? ''), EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH);
    if (conditions !== '') out.conditions = conditions;
    promos.push(out);
  }
  const inclusions: string[] = [];
  for (const inclusion of facts.inclusions) {
    if (inclusions.length === max) break;
    const text = cutText(storedText(inclusion), EXTRACTED_INCLUSION_MAX_LENGTH);
    if (text !== '') inclusions.push(text);
  }
  return { prizes, promos, inclusions };
}

/**
 * How many schedule rows carry a valid model stage other than `event` (Story 11.4, AC 19): what a switch-on would change. Counted while the
 * stage switch is off, for one log line; invalid or missing values do not count (the title rule is not run while the switch is off).
 */
export function countNonEventModelStages(rows: ReadonlyArray<{ stage?: unknown }>): number {
  return rows.filter((row) => isStage(row.stage) && row.stage !== 'event').length;
}
