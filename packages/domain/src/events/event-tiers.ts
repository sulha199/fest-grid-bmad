/**
 * Story 11.4 (AD-60, PRD 4.23): `EventTier` and the code rules that turn the per-event tier call's options into tiers. The prompt is
 * frozen; everything that decides what is kept lives here. Pure and dependency-free.
 */

import { cutText, stripLoneSurrogates } from './cut-text.js';

export const EVENT_TIER_KINDS = ['VARIANT', 'TIME_WINDOW', 'OTHER'] as const;
export type EventTierKind = (typeof EVENT_TIER_KINDS)[number];

export const EVENT_TIER_AUDIENCES = ['PUBLIC', 'STUDENT', 'CHILD', 'MEMBER', 'LOCAL_RESIDENT', 'GROUP', 'VENDOR', 'SPONSOR', 'OTHER'] as const;
export type EventTierAudience = (typeof EVENT_TIER_AUDIENCES)[number];

export interface EventTier {
  label: string;
  kind: EventTierKind;
  audience: EventTierAudience;
  /** At most `EVENT_TIER_CONDITIONS_MAX_LENGTH` characters. */
  conditions?: string;
  /** Rupiah. Absent when the post names the tier without a price, or the price is not a rupiah amount. */
  price?: number;
  startDate?: string;
  endDate?: string;
  /** True when a price exists and its amount does not appear in the caption (it came from the poster). False when there is no price. */
  lowConfidence: boolean;
}

/** One option as the tier call returns it (`event` is an event name given to the model, or `GENERAL`). */
export interface TierCallOption {
  event?: unknown;
  label?: unknown;
  kind?: unknown;
  audience?: unknown;
  conditions?: unknown;
  price?: unknown;
  opensOn?: unknown;
  closesOn?: unknown;
}

/** An option whose price text is longer than this is rejected (a range or a sentence is not a price). Owner, 2026-12-12. */
export const EVENT_TIER_PRICE_TEXT_MAX_LENGTH = 20;
export const EVENT_TIER_CONDITIONS_MAX_LENGTH = 80;
/** The tier label cap (write path only; supervising session under the owner's delegation, 2026-12-15, story 11.4 review round 3 patch 2). */
export const EVENT_TIER_LABEL_MAX_LENGTH = 80;
/** The event name the tier call uses for an option that applies to the whole post. */
export const TIER_CALL_GENERAL_EVENT = 'GENERAL';

const NON_RUPIAH_RE = /\$|€|£|¥|\b(usd|sgd|myr|eur|aud|gbp|jpy|rm)\b|\brm\s*\d/i;
const FREE_PRICE_RE = /^\s*(?:gratis|free)\b|^\s*(?:rp\.?\s*|idr\s*)?0\s*$/i;
// Before the number: an optional currency word with the whitespace after it, then an optional dot with the whitespace after it. Only the
// groups are read (`amountOfMatch`), never where the match starts, so whitespace in front of the number is not part of the pattern: the
// old `(?:rp|idr)?\s*\.?\s*` let the engine split a whitespace run in many ways and retried it from every position inside the run
// (a long run with no digit after it cost about the cube of its length, Story 11.4 review round 3 patch 1). Here a run is only read after
// `rp`, `idr` or a dot, once per such start, so the scan is linear. The same captures as before (1,000,000 random strings, identical).
const AMOUNT_RE = /(?:(?:rp|idr)\s*)?(?:\.\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(?:\s*(juta|jt|ribu|rb|k)(?![a-z]))?/gi;
const GROUPED_RE = /^\d{1,3}(?:[.,]\d{3})+$/;

function amountOfMatch(match: RegExpExecArray): number {
  const number = match[1];
  let value = GROUPED_RE.test(number) ? parseFloat(number.replace(/[.,]/g, '')) : parseFloat(number.replace(',', '.'));
  const unit = (match[2] ?? '').toLowerCase();
  if (unit === 'juta' || unit === 'jt') value *= 1e6;
  else if (unit === 'ribu' || unit === 'rb' || unit === 'k') value *= 1e3;
  return value;
}

/**
 * The rupiah amount of a price as the post writes it (`Rp 200.000`, `IDR 35K`, `Gratis`): 0 for free, `null` when no number can be read or
 * the amount is in another currency. Reads the FIRST number in the text, not necessarily a leading amount ("Batch 1 Rp 150.000" reads 1):
 * recorded for the live-smoke count (review round 2, patch 4 held by the owner); the behaviour is unchanged until the owner decides.
 */
export function parseTierAmount(price: string | null | undefined): number | null {
  const text = String(price ?? '').trim();
  if (text === '' || NON_RUPIAH_RE.test(text)) return null;
  if (FREE_PRICE_RE.test(text)) return 0;
  AMOUNT_RE.lastIndex = 0;
  const match = AMOUNT_RE.exec(text);
  return match ? amountOfMatch(match) : null;
}

/** True when `amount` is written anywhere in the caption (`200.000`, `200,000`, `200000`, `200rb`, `200k`, `2 juta`, `Rp 200.000`). */
export function captionStatesAmount(caption: string | null | undefined, amount: number): boolean {
  const text = String(caption ?? '');
  AMOUNT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = AMOUNT_RE.exec(text)) !== null) {
    if (amountOfMatch(match) === amount) return true;
  }
  return false;
}

function oneOf<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : fallback;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** A model text that is about to be stored: lone surrogates removed, then trimmed (so a text that was only a lone surrogate is empty). */
function storedText(value: unknown): string {
  return typeof value === 'string' ? stripLoneSurrogates(value).trim() : '';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function dateOrUndefined(value: unknown): string | undefined {
  const date = text(value);
  return DATE_RE.test(date) ? date : undefined;
}

function toTier(option: TierCallOption, caption: string | null | undefined): EventTier | null {
  const label = cutText(storedText(option.label), EVENT_TIER_LABEL_MAX_LENGTH);
  if (label === '') return null;
  const priceText = text(option.price);
  if (priceText.length > EVENT_TIER_PRICE_TEXT_MAX_LENGTH) return null;
  const amount = priceText === '' ? null : parseTierAmount(priceText);
  const tier: EventTier = {
    label,
    kind: oneOf(EVENT_TIER_KINDS, option.kind, 'OTHER'),
    audience: oneOf(EVENT_TIER_AUDIENCES, option.audience, 'OTHER'),
    lowConfidence: false,
  };
  const conditions = cutText(storedText(option.conditions), EVENT_TIER_CONDITIONS_MAX_LENGTH);
  if (conditions !== '') tier.conditions = conditions;
  if (amount !== null) {
    tier.price = amount;
    tier.lowConfidence = amount === 0 ? false : !captionStatesAmount(caption, amount);
  }
  const startDate = dateOrUndefined(option.opensOn);
  if (startDate) tier.startDate = startDate;
  const endDate = dateOrUndefined(option.closesOn);
  if (endDate) tier.endDate = endDate;
  return tier;
}

/**
 * The tiers of ONE event from the options the tier call returned for the whole post.
 * Rules (owner 2026-12-12, no prompt change): an option for this event or `GENERAL` counts (an option naming an event that is not in
 * `eventNames` is `GENERAL`, so a stray value does not vanish); an option with a price text over 20 characters or no label is rejected;
 * options with the same label (case-insensitive) collapse to the first; `lowConfidence` when the amount is not in the caption; tiers are
 * returned only when there are two or more, otherwise an empty list (a single price stays the schedule's `ticketPrice`).
 */
export function decideEventTiers(
  options: readonly TierCallOption[],
  eventName: string,
  eventNames: readonly string[],
  caption: string | null | undefined,
): EventTier[] {
  const tiers: EventTier[] = [];
  const seen = new Set<string>();
  for (const option of options) {
    const owner = typeof option.event === 'string' ? option.event : TIER_CALL_GENERAL_EVENT;
    const general = owner === TIER_CALL_GENERAL_EVENT || !eventNames.includes(owner);
    if (!general && owner !== eventName) continue;
    const tier = toTier(option, caption);
    if (!tier) continue;
    const key = tier.label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tiers.push(tier);
  }
  return tiers.length >= 2 ? tiers : [];
}

/**
 * The lowest positive amount among `PUBLIC` tiers; `VENDOR`, `SPONSOR`, unpriced and non-positive tiers never set it. Derived, never stored.
 * The extraction merge's rule. The price SHOWN to visitors (`Event.fromPrice`) is `computeDisplayFromPrice` (event-from-price.ts), a separate rule.
 */
export function computeFromPrice(tiers: readonly Pick<EventTier, 'audience' | 'price'>[] | null | undefined): number | null {
  let lowest: number | null = null;
  for (const tier of tiers ?? []) {
    if (tier.audience !== 'PUBLIC' || typeof tier.price !== 'number' || !(tier.price > 0)) continue;
    if (lowest === null || tier.price < lowest) lowest = tier.price;
  }
  return lowest;
}

/**
 * Tiers read back from `events.event_tiers`: the column is jsonb written through Drizzle, so it can be an array or a jsonb STRING holding the
 * array (BUG-063). Unusable items are dropped; anything that is not an array is `[]`.
 */
export function readStoredEventTiers(stored: unknown): EventTier[] {
  let value = stored;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const tiers: EventTier[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const label = text(row.label);
    if (label === '') continue;
    const tier: EventTier = {
      label,
      kind: oneOf(EVENT_TIER_KINDS, row.kind, 'OTHER'),
      audience: oneOf(EVENT_TIER_AUDIENCES, row.audience, 'OTHER'),
      lowConfidence: row.lowConfidence === true,
    };
    if (typeof row.conditions === 'string' && row.conditions !== '') tier.conditions = row.conditions;
    if (typeof row.price === 'number' && Number.isFinite(row.price)) tier.price = row.price;
    if (typeof row.startDate === 'string') tier.startDate = row.startDate;
    if (typeof row.endDate === 'string') tier.endDate = row.endDate;
    tiers.push(tier);
  }
  return tiers;
}

/**
 * The union of stored and new tiers on a high-confidence match (owner 2026-12-14, gate item 7): by case-insensitive label, the STORED tier
 * wins on a collision, the stored order is kept and new labels are appended. A new reading of one tier or none never removes a stored tier.
 * Returns `null` when the result would hold fewer than two tiers (nothing to write).
 */
export function unionEventTiers(stored: readonly EventTier[], incoming: readonly EventTier[]): EventTier[] | null {
  const result = [...stored];
  const seen = new Set(stored.map((tier) => tier.label.toLowerCase()));
  for (const tier of incoming) {
    const key = tier.label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tier);
  }
  return result.length >= 2 ? result : null;
}
