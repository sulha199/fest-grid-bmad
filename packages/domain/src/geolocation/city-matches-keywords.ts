/**
 * Story 11.16 (AC 2, owner decision of 2026-12-22) -- does the candidate the geocoder picked sit in the city the keywords name?
 *
 * Why it exists: the investigation of the recorded wrong-city case found that the provider returned five candidates of equal confidence and
 * the first was picked although its city differs from the city keyword. The check looks at the PICKED candidate only (it never
 * removes candidates before the pick); a mismatch makes the caller move to the next ladder step.
 *
 * Keywords run from the most specific place to the most general ("venue, city, province"). The first keyword is the venue and is
 * never read as a city. The last of three or more is the province and is never read as a city either. A province that differs
 * never rejects on its own (the provider may name a province in another language than the keywords), and a province that equals
 * the keyword's never rescues a city that differs (a wrong city is often in the right province). With exactly two keywords the
 * second is a city or a province: the candidate's city or its province may match it.
 */
export type CityCheckVerdict = 'match' | 'mismatch' | 'no-signal';

export interface CityCheckCandidate {
  city?: string | null;
  province?: string | null;
}

/** Administrative words dropped before two names are compared: "Kota Bandung", "Kabupaten Sleman", "Bandung City" are Bandung, Sleman, Bandung. */
const LEADING_ADMIN_WORDS = [['kota', 'administrasi'], ['kota', 'adm'], ['kota'], ['kabupaten'], ['kab'], ['city', 'of'], ['regency', 'of']];
const TRAILING_ADMIN_WORDS = [['city'], ['regency']];

/** Latin letters that Unicode normalization does not decompose into a base letter and a mark; each is folded to its usual ASCII spelling. */
const UNDECOMPOSED_LETTERS: Readonly<Record<string, string>> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', ß: 'ss', ı: 'i', æ: 'ae', œ: 'oe', þ: 'th' };

/**
 * The lower-case word list of a name, accents folded. A name that still holds a letter outside a-z after the folding (another script, or a
 * mix) gives NO tokens: a partial token list would compare wrongly, and "no tokens" is `no-signal`, never a mismatch.
 */
function tokensOf(value: string): string[] {
  const folded = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[łøđðßıæœþ]/g, (letter) => UNDECOMPOSED_LETTERS[letter]);
  if (/[^\P{L}a-z]/u.test(folded)) return [];
  return folded.split(/[^a-z0-9]+/).filter((token) => token !== '');
}

function startsWith(tokens: string[], prefix: string[]): boolean {
  return prefix.length < tokens.length && prefix.every((word, index) => tokens[index] === word);
}

/** A place name as a token list, without leading or trailing administrative words (never down to nothing). */
export function normalizePlaceName(value: string): string[] {
  let tokens = tokensOf(value);
  const leading = LEADING_ADMIN_WORDS.find((prefix) => startsWith(tokens, prefix));
  if (leading) tokens = tokens.slice(leading.length);
  const trailing = TRAILING_ADMIN_WORDS.find((suffix) => suffix.length < tokens.length && suffix.every((word, index) => tokens[tokens.length - suffix.length + index] === word));
  if (trailing) tokens = tokens.slice(0, tokens.length - trailing.length);
  return tokens;
}

function containsSequence(whole: string[], part: string[]): boolean {
  if (part.length === 0 || part.length > whole.length) return false;
  for (let start = 0; start + part.length <= whole.length; start += 1) {
    if (part.every((word, index) => whole[start + index] === word)) return true;
  }
  return false;
}

/** The same place name, or one is a whole-word part of the other ("Jakarta" and "Jakarta Selatan"). */
function samePlace(a: string, b: string): boolean {
  const left = normalizePlaceName(a);
  const right = normalizePlaceName(b);
  // `containsSequence` is false for an empty name, so a name without tokens never matches.
  return containsSequence(left, right) || containsSequence(right, left);
}

export function checkCandidateCity(candidate: CityCheckCandidate, keywords: readonly string[] | null | undefined): CityCheckVerdict {
  const city = candidate.city?.trim();
  if (!keywords || keywords.length < 2 || !city) return 'no-signal';
  const usable = keywords.map((keyword) => keyword.trim());
  // A name with no Latin letters or digits (another script) leaves no tokens to compare: that is no signal, never a mismatch.
  const cityKeywords = (usable.length === 2 ? [usable[1]] : usable.slice(1, -1)).filter((keyword) => normalizePlaceName(keyword).length > 0);
  if (normalizePlaceName(city).length === 0 || cityKeywords.length === 0) return 'no-signal';
  if (cityKeywords.some((keyword) => samePlace(city, keyword))) return 'match';
  // With two keywords the second may be the province, not the city.
  const province = candidate.province?.trim();
  if (usable.length === 2 && province && samePlace(province, usable[1])) return 'match';
  return 'mismatch';
}
