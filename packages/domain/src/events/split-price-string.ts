import { cutText } from './cut-text.js';
import { EVENT_TIER_LABEL_MAX_LENGTH, parseTierAmount, type EventTier, type EventTierAudience } from './event-tiers.js';
import { isVendorRegistrationTitle } from './registration-audience-label.js';

/**
 * Story 11.11 (owner answer Q4, 2026-12-18): turns the stored free-text `ticket_price` of a schedule row into tiers, for the backfill only.
 * Conservative and rupiah only. ALL OR NOTHING: one string becomes tiers only when every segment holds exactly one amount and a label; a
 * range, a single price, an amount with no label or another currency gives `[]`. Amounts are valued by `parseTierAmount` (never a second
 * amount parser); the pattern below only LOCATES the amount text so it can be counted and taken out of the label.
 * Pure and dependency-free.
 */

const SEGMENT_SPLIT_RE = /\r?\n|;|\||\s\/\s|\+|\sdan\s|,\s+(?=[a-z])/i;
const NON_RUPIAH_RE = /\$|€|£|¥|\b(?:usd|sgd|myr|eur|aud|gbp|jpy|rm)\b/i;
// Currency word (optional), the number (grouped thousands or plain), an optional unit; or Gratis / Free.
const AMOUNT_TOKEN_RE =
  /(?:\b(?:rp|idr)\.?\s*)?(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(?:\s*(?:juta|jt|ribu|rb|k)(?![a-z]))?|\b(?:gratis|free)\b/gi;
const CURRENCY_PREFIX_RE = /^(?:rp|idr)/i;
const GROUPED_TOKEN_RE = /^\d{1,3}(?:[.,]\d{3})+$/;
const UNIT_SUFFIX_RE = /(?:juta|jt|ribu|rb|k)$/i;
const FREE_WORD_RE = /^(?:gratis|free)$/i;
const DECIMAL_AFTER_GROUPED_RE = /(\d{1,3}(?:[.,]\d{3})+),\d{2}(?!\d)/g;
const LONG_PLAIN_NUMBER_RE = /\d{4,}/;
const CURRENCY_WORD_RE = /\b(?:rp|idr)\b\.?/gi;
const EDGE_PUNCTUATION_RE = /^[\s:=\-–—,.()[\]]+|[\s:=\-–—,.()[\]]+$/g;

const SPONSOR_RE = /\bsponsor\b/i;
const STUDENT_RE = /\b(?:pelajar|siswa|mahasiswa|student)\b/i;
const CHILD_RE = /\b(?:anak|kids|child|children)\b/i;

/** A located piece of a segment counts as an amount only when it is unmistakable: a currency word, grouped thousands, a unit, or Gratis/Free. */
function isAmountToken(token: string): boolean {
  const compact = token.trim();
  return CURRENCY_PREFIX_RE.test(compact) || GROUPED_TOKEN_RE.test(compact) || UNIT_SUFFIX_RE.test(compact) || FREE_WORD_RE.test(compact);
}

function audienceOf(label: string): EventTierAudience {
  if (SPONSOR_RE.test(label)) return 'SPONSOR';
  if (isVendorRegistrationTitle(label)) return 'VENDOR';
  if (STUDENT_RE.test(label)) return 'STUDENT';
  if (CHILD_RE.test(label)) return 'CHILD';
  return 'PUBLIC';
}

/** One segment as a tier, or `null` when it does not hold exactly one amount and a label. */
function segmentToTier(segment: string): EventTier | null {
  const amounts: string[] = [];
  const label = segment
    .replace(DECIMAL_AFTER_GROUPED_RE, '$1')
    .replace(AMOUNT_TOKEN_RE, (token) => {
      if (!isAmountToken(token)) return token;
      amounts.push(token);
      return ' ';
    })
    .replace(CURRENCY_WORD_RE, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(EDGE_PUNCTUATION_RE, '');
  if (amounts.length !== 1 || label === '') return null;
  // A race distance ("10K") is not a price: when the only amount is a bare unit token and a long plain number is left in the label,
  // the number is the price and the token a distance.
  if (UNIT_SUFFIX_RE.test(amounts[0]) && !CURRENCY_PREFIX_RE.test(amounts[0]) && LONG_PLAIN_NUMBER_RE.test(label)) return null;
  const price = parseTierAmount(amounts[0]);
  /* c8 ignore next -- an unmistakable token that passed the non-rupiah test always has a number; the null of `parseTierAmount` cannot occur here */
  if (price === null) return null;
  const cut = cutText(label, EVENT_TIER_LABEL_MAX_LENGTH).trim();
  if (cut === '') return null;
  return { label: cut, kind: 'VARIANT', audience: audienceOf(cut), price, lowConfidence: false };
}

/** The tiers one stored price string names, or `[]` (see the file header). Labels are unique case-insensitively (a repeat at the same price collapses, at another price gives `[]`); two or more are needed. */
export function splitPriceString(text: string | null | undefined): EventTier[] {
  const value = String(text ?? '').trim();
  if (value === '' || NON_RUPIAH_RE.test(value)) return [];
  const segments = value.split(SEGMENT_SPLIT_RE).map((s) => s.trim());
  if (segments.length < 2) return [];
  const tiers: EventTier[] = [];
  const seen = new Map<string, number | undefined>();
  for (const segment of segments) {
    const tier = segmentToTier(segment);
    if (tier === null) return [];
    const key = tier.label.toLowerCase();
    if (seen.has(key)) {
      // The same label twice with another price is a conflict nobody can settle from the string: no tiers.
      if (seen.get(key) !== tier.price) return [];
      continue;
    }
    seen.set(key, tier.price);
    tiers.push(tier);
  }
  return tiers.length >= 2 ? tiers : [];
}

/**
 * The tiers of ONE event from the `ticket_price` of all its rows: every distinct non-empty string is split, the results are united by
 * case-insensitive label (a repeat at the same price collapses; one label at two prices gives `[]`), and they are returned only when there are two or more. Different single prices on different rows
 * are not tiers (each splits to nothing).
 */
export function decideBackfillTiers(rowPrices: ReadonlyArray<string | null | undefined>): EventTier[] {
  const tiers: EventTier[] = [];
  const seen = new Map<string, number | undefined>();
  const strings = new Set<string>();
  for (const price of rowPrices) {
    const value = String(price ?? '').trim();
    if (value !== '') strings.add(value);
  }
  for (const value of strings) {
    for (const tier of splitPriceString(value)) {
      const key = tier.label.toLowerCase();
      if (seen.has(key)) {
        // Rows that name one label at two prices do not agree: the event gets no tiers rather than a half list.
        if (seen.get(key) !== tier.price) return [];
        continue;
      }
      seen.set(key, tier.price);
      tiers.push(tier);
    }
  }
  return tiers.length >= 2 ? tiers : [];
}
