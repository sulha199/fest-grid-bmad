/**
 * Story 11.13 (AD-59, FR135): the typed facts the highlight composer reads. `events.prizes` and `events.promos` are typed jsonb items since
 * Story 11.4's migration 0110 (a row stored before it was a `text[]`, read back as a bare string), so the composer works on these typed
 * shapes and the stored-row reader builds them (a bare stored string becomes an `OTHER` fact). Pure and dependency-free.
 */

/** The closed lists of the frozen main prompt's `prizes[].kind` and `promos[].kind` (Story 11.4), declared once. */
export const PRIZE_KINDS = ['MONEY', 'ITEM', 'SCHOLARSHIP', 'DOORPRIZE', 'CERTIFICATE', 'OTHER'] as const;
export const PROMO_KINDS = ['PERCENT_OFF', 'AMOUNT_OFF', 'BUY_GET', 'FREE_ITEM', 'BUNDLE', 'CASHBACK', 'OTHER'] as const;
export type PrizeKind = (typeof PRIZE_KINDS)[number];
export type PromoKind = (typeof PROMO_KINDS)[number];
export type HighlightTierKind = 'VARIANT' | 'TIME_WINDOW' | 'OTHER';

export interface PrizeFact {
  kind: PrizeKind;
  value: string;
  isTotal?: boolean;
}

export interface PromoFact {
  kind: PromoKind;
  value: string;
  conditions?: string;
}

export interface HighlightTierFact {
  label: string;
  kind: HighlightTierKind;
  /** The tier's audience; `VENDOR` and `SPONSOR` tiers never form a highlight item. */
  audience: string;
}

export interface ProgrammeItemFact {
  title: string;
  /** Date-only string (`YYYY-MM-DD`). */
  startDate: string;
  hasSpeakers: boolean;
}

export interface HighlightFacts {
  types: readonly string[];
  prizes: readonly PrizeFact[];
  promos: readonly PromoFact[];
  inclusions: readonly string[];
  isFree: boolean | null;
  /** Performers of all schedules, de-duplicated, order of first appearance. */
  performers: readonly string[];
  ticketPrices: readonly string[];
  tiers: readonly HighlightTierFact[];
  programmeItems: readonly ProgrammeItemFact[];
}

/** The two list labels of the ladder head, fixed by the owner (2026-12-12, relayed by session 6810b4). */
export const HIGHLIGHT_TIER_LABEL = 'Pilihan';
export const HIGHLIGHT_PROGRAMME_LABEL = 'Program';

const SEQUENCE_LABEL = '(?:day\\s*\\d+|hari\\s+ke\\s*-?\\s*\\d+|hari\\s*\\d+|sesi\\s*\\d+|session\\s*\\d+|#\\s*\\d+)';
const SEPARATORS = '[\\s:\\-\\u2013\\u2014|,.\\u00b7]*';
const LEADING_LABEL_RE = new RegExp(`^\\s*${SEQUENCE_LABEL}${SEPARATORS}`, 'i');
const TRAILING_LABEL_RE = new RegExp(`${SEPARATORS}\\(?(?<![A-Za-z0-9])${SEQUENCE_LABEL}\\)?\\s*$`, 'i');

/**
 * The name of a programme item without its day or session sequence label: a leading or trailing `Day 3`, `Hari ke-2`, `Sesi 4`,
 * `Session 1` or `#2` and its separator, removed repeatedly, then trimmed. An item left empty has no name (returns `''`).
 */
export function cleanProgrammeItemName(title: string): string {
  let name = title.replace(/\s+/g, ' ').trim();
  let previous: string;
  do {
    previous = name;
    name = name.replace(LEADING_LABEL_RE, '').replace(TRAILING_LABEL_RE, '').trim();
  } while (name !== previous);
  return name;
}
