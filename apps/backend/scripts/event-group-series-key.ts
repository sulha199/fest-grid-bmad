/**
 * Epic 13 local POC, step 1 (`_bmad-output/poc/event-groups/local-poc-runbook.md`): the series key of AD-63 Rule 3, as a pure function.
 * Story 13.1 moves it to `packages/domain`. No database, no I/O.
 *
 * The key is lower case, without accents and punctuation, without the year and episode or edition numbers, with a Roman numeral and a
 * number word (one to ten, satu to sepuluh) equal to its digit. The venue name stays (owner, 2026-12-27: removing it left only the words
 * of an offer and linked unrelated brands; this amends AD-63 Rule 3). It is a matching input, never a display name.
 */

const COMBINING_MARKS = /\p{M}/gu;
const APOSTROPHES = /['’‘`´]/g;
const HASH_NUMBER = /#\s*\d+/g;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/u;

const YEAR = /^(19|20)\d{2}$/;
const WORD_WITH_YEAR = /^(\p{L}{3,})(19|20)\d{2}$/u;
/** Two or more characters only: a single `x` is the usual "A x B" of a collaboration. Stops at XXXIX, so `xl` stays a word. */
const ROMAN = /^(?=[ivx]{2,}$)x{0,3}(ix|iv|v?i{0,3})$/;
const ORDINAL = /^\d+(st|nd|rd|th)$/;
const EDITION_MARKERS = new Set(['vol', 'volume', 'ep', 'eps', 'episode', 'edisi', 'edition', 'season', 'musim', 'seri', 'series', 'chapter', 'jilid', 'part']);
/** A marker written against its number, as in `vol3` or (after the hyphen join) `ke-3` and `edisi-4`. */
const GLUED_EDITION = new RegExp(`^(${[...EDITION_MARKERS, 'ke'].join('|')})\\d+$`);
/** `a-24` is `a24` (added 2026-12-27, after the first scores, owner go-ahead). A year after a hyphen is left alone. */
const LETTER_HYPHEN_DIGIT = /(\p{L})[-‐‑](?!(?:19|20)\d{2}(?!\d))(?=\p{N})/gu;
const DIGIT_HYPHEN_LETTER = /(\p{N})[-‐‑](?=\p{L})/gu;
const NUMBER_WORDS = new Map(
  [
    ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
    ['satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh'],
  ].flatMap((words) => words.map((word, i) => [word, String(i + 1)] as const))
);
/** A contained name needs at least this many words: "marathon" alone links nothing but an equal key. */
export const MIN_WORDS = 2;

function baseTokens(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(HASH_NUMBER, ' ')
    .replace(LETTER_HYPHEN_DIGIT, '$1')
    .replace(DIGIT_HYPHEN_LETTER, '$1')
    .split(NON_ALPHANUMERIC)
    .filter((token) => token !== '')
    .filter((token) => !YEAR.test(token))
    .map((token) => token.replace(WORD_WITH_YEAR, '$1'));
}

function romanValue(token: string): number {
  const digit: Record<string, number> = { i: 1, v: 5, x: 10 };
  let total = 0;
  for (let i = 0; i < token.length; i++) {
    const value = digit[token[i]];
    total += value < (digit[token[i + 1]] ?? 0) ? -value : value;
  }
  return total;
}

function toDigits(tokens: readonly string[]): string[] {
  return tokens.map((token, i) => {
    const single = /^[ivx]$/.test(token) && EDITION_MARKERS.has(tokens[i - 1] ?? '');
    return single || ROMAN.test(token) ? String(romanValue(token)) : token;
  });
}

function removeEditionNumbers(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1] ?? '';
    if (GLUED_EDITION.test(token)) continue;
    if ((EDITION_MARKERS.has(token) || token === 'ke') && /^\d+$/.test(next)) {
      i++;
      continue;
    }
    if (ORDINAL.test(token)) {
      if (EDITION_MARKERS.has(next)) i++;
      continue;
    }
    out.push(token);
  }
  return out;
}

export function seriesKey(name: string | null | undefined): string {
  const tokens = baseTokens(name ?? '').map((token) => NUMBER_WORDS.get(token) ?? token);
  return removeEditionNumbers(toDigits(tokens)).join(' ');
}

/** AD-63 Rule 3, containment link: equal keys, or every word of the shorter key (two or more) is in the longer one. */
export function seriesKeysLinked(a: string, b: string): boolean {
  if (a === '' || b === '') return false;
  if (a === b) return true;
  const wordsA = new Set(a.split(' '));
  const wordsB = new Set(b.split(' '));
  const [smaller, larger] = wordsA.size <= wordsB.size ? [wordsA, wordsB] : [wordsB, wordsA];
  return smaller.size >= MIN_WORDS && [...smaller].every((word) => larger.has(word));
}
