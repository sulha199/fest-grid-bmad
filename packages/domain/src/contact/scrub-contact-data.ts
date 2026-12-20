import { normalizeCaption } from './normalize-caption.js';
import { PHONE_RE, trimWaNumberPart } from './patterns.js';

/** What replaces every removed contact detail. */
export const REMOVED = '[removed]';

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// wa.me links may carry spaces or dashes inside the number ("wa.me/+62 812-..."), so the number part is matched first (group 2) and then
// cut where it can no longer be a number (`trimWaNumberPart`: "wa.me/62812... 500 peserta" keeps "500 peserta").
const WA_URL =
  /(?:https?:\/\/)?(?:(wa\.me\/+)([+\d](?:[\d\-+.]| (?=\d{3}))*)(\?[^\s)]*)?|(?:api\.whatsapp\.com|web\.whatsapp\.com|chat\.whatsapp\.com)\/[^\s)]*)/giu;
// Any other long digit run (bank account, international number): 9+ digits joined by one space or one dash, or exactly three groups of 3-5
// digits with a space-padded dash between every group ("1234 - 5678 - 9012"). A padded dash never joins digits to a plain run ("1234 5678
// 9012 - 5K Run" stops before " - 5K"), as in `PHONE_RE`. A dot-grouped amount (50.000.000) is never matched because dots are not allowed
// as joiners here; a run right after a `/` is an id in a URL path, not a number. Letters before the run stay a boundary here (a code such
// as "INV202612200001"): a mobile number glued to a letter is `PHONE_RE`'s, not this pattern's.
const LONG_DIGITS = /(?<![\p{L}\p{N}_+.,/])(?:\+?\d(?:[ -]?\d){8,}|\d{3,5}(?: - \d{3,5}){2})(?![\p{N}])/gu;
// A run that is, as a whole, a written date ("20-12-2026 08" before ":00", "2026-11-14 08") is a date and time, not a number to remove.
// A run that only STARTS like a date ("2026 12 34 5678 90") is not: the whole run must be the date and an hour.
const DAY = '(?:0?[1-9]|[12]\\d|3[01])';
const MONTH = '(?:0?[1-9]|1[0-2])';
const DATE = `(?:${DAY}[-/ ]${MONTH}[-/ ]\\d{4}|\\d{4}[-/ ]${MONTH}[-/ ]${DAY})`;
// A range of two dates ("20-12-2026 - 21-12-2026") is never one run: the spaced dash joins nothing in LONG_DIGITS but three padded groups.
const DATE_RUN = new RegExp(`^${DATE}(?: (?:[01]?\\d|2[0-3]))?$`, 'u');
const MINUTES_FOLLOW = /^[:.]\d{2}/u;
// A range of two amounts ("HTM 100000-150000", "75000-100000"): a price, not an account or phone number.
const AMOUNT = '(?:\\d{4,9}|\\d{1,3}(?: \\d{3})+)';
const PRICE_RANGE = new RegExp(`^${AMOUNT} ?- ?${AMOUNT}$`, 'u');
// A spaced amount after a currency marker or a price word ("Rp 150 000 000", "Harga: 150 000 000", "HTM 1 500 000").
const CURRENCY_BEFORE = /(?:(?<![\p{L}])(?:Rp|IDR|USD|SGD|harga|htm|tiket|ticket)|\$)[.:]?\s*$/iu;
// Handles that embed a phone number: a mobile-number shape inside the handle, not any digit run ("@fest20261220" is a date suffix).
const AT_HANDLE_WITH_DIGITS = /(?<![\p{L}\p{N}_])@\w*?(?:62|0)8\d{7,12}\w*/gu;

function isDateOrPrice(match: string, whole: string, offset: number): boolean {
  if (PRICE_RANGE.test(match) || CURRENCY_BEFORE.test(whole.slice(0, offset))) {
    return true;
  }
  if (!DATE_RUN.test(match)) {
    return false;
  }
  // "20-12-2026 08" is the date and the hour of "20-12-2026 08:00" only when the minutes follow (or there is no hour at all).
  return !/ \d{1,2}$/u.test(match) || MINUTES_FOLLOW.test(whole.slice(offset + match.length));
}

/**
 * Removes contact data from free text: emails, WhatsApp URLs, Indonesian mobile numbers (the one `PHONE_RE` shape, also after a dot:
 * "Telp.0812..."), long digit runs and `@handles` that embed a number. Each hit becomes `[removed]`; dates, times, currency amounts, ranges
 * of amounts and dot-grouped amounts are never altered, and text with no hit is returned exactly as given (no normalization). Names
 * cannot be found by code and are not scrubbed. Pure, no I/O, never logs.
 */
export function scrubContactData(input: string): { text: string; removed: number } {
  let removed = 0;
  const sub = (re: RegExp, s: string): string =>
    s.replace(re, () => {
      removed += 1;
      return REMOVED;
    });
  let s = normalizeCaption(input);
  s = sub(EMAIL, s);
  s = s.replace(WA_URL, (match: string, _lead: string | undefined, numberPart: string | undefined, query: string | undefined) => {
    removed += 1;
    if (numberPart === undefined) {
      return REMOVED;
    }
    const kept = trimWaNumberPart(numberPart);
    return kept.length < numberPart.length ? `${REMOVED}${numberPart.slice(kept.length)}${query ?? ''}` : REMOVED;
  });
  // A handle that embeds a number goes whole, before the number pattern (which no longer stops at a letter) takes only the digits out of it.
  s = sub(AT_HANDLE_WITH_DIGITS, s);
  s = sub(PHONE_RE, s);
  s = s.replace(LONG_DIGITS, (match: string, offset: number, whole: string) => {
    if (isDateOrPrice(match, whole, offset)) {
      return match;
    }
    removed += 1;
    return REMOVED;
  });
  // The normalized copy is for matching only: a field with nothing to remove keeps its original characters (a name, a dash, a symbol).
  return { text: removed === 0 ? input : s, removed };
}
