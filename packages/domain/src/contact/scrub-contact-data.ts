import { normalizeCaption } from './normalize-caption.js';

/** What replaces every removed contact detail. */
export const REMOVED = '[removed]';

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// wa.me links may carry spaces or dashes inside the number ("wa.me/+62 812-..."), so the number part is matched first.
const WA_URL =
  /(?:https?:\/\/)?(?:wa\.me\/+[+\d][\d \-+.]*(?:\?[^\s)]*)?|(?:api\.whatsapp\.com|web\.whatsapp\.com|chat\.whatsapp\.com)\/[^\s)]*)/giu;
// Indonesian mobile, any separator style, with or without +62/62/0.
const ID_MOBILE = /(?<![\p{L}\p{N}_+.])(?:\(?\+?[ ]?62\)?[ \-.]?|0)8\d(?:[ \-.()]?\d){6,11}(?![\p{N}])/gu;
// Any other long digit run (bank account, international number): 9+ digits joined by space or dash only. A dot-grouped amount
// (50.000.000) is never matched because dots are not allowed as joiners here.
const LONG_DIGITS = /(?<![\p{L}\p{N}_+.,])\+?\d(?:[ -]?\d){8,}(?![\p{N}])/gu;
// Handles that embed a phone number.
const AT_HANDLE_WITH_DIGITS = /(?<![\p{L}\p{N}_])@\w*\d{6,}\w*/gu;

/**
 * Removes contact data from free text: emails, WhatsApp URLs, Indonesian mobile numbers, long digit runs and `@handles` that embed a
 * number. Each hit becomes `[removed]`; dates, times and dot-grouped amounts are never altered. Names cannot be found by code and are
 * not scrubbed. Pure, no I/O, never logs.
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
  s = sub(WA_URL, s);
  s = sub(ID_MOBILE, s);
  s = sub(AT_HANDLE_WITH_DIGITS, s);
  s = sub(LONG_DIGITS, s);
  return { text: s, removed };
}
