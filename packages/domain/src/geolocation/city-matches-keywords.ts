import { KNOWN_CITY_NAMES, PLACE_NAME_ALIASES, YOGYAKARTA_AREA_NAMES } from './known-city-names.js';

/**
 * Story 11.16 (AC 2) -- does the candidate the geocoder picked sit in the city the keywords name?
 *
 * Why it exists: the investigation of the recorded wrong-city case found that the provider returned five candidates of equal confidence and
 * the first was picked although its city differs from the city keyword. The check looks at the PICKED candidate only (it never
 * removes candidates before the pick); a mismatch makes the caller move to the next ladder step.
 *
 * The rule rejects only on clear evidence (owner decision of 2026-12-23, after a measurement of the first rule on stored pins rejected
 * far too many): keywords are not reliably "venue, city, province" (often "hall, mall, city"), and the provider often names a district as
 * the city. So every keyword after the first (the venue) is looked up in the known city list, and only a listed city or regency can
 * reject. The candidate matches when its city is that place, when its formatted address names it, or, for the Yogyakarta area, when its
 * province is Yogyakarta. A province never rejects, and outside that area never rescues.
 */
export type CityCheckVerdict = 'match' | 'mismatch' | 'no-signal';

export interface CityCheckCandidate {
  city?: string | null;
  province?: string | null;
  formattedAddress?: string | null;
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

/** The normalized name as one string, another spelling replaced by the listed one. */
function canonicalName(value: string): string {
  const name = normalizePlaceName(value).join(' ');
  return PLACE_NAME_ALIASES[name] ?? name;
}

/** The same place name, or one is a whole-word part of the other ("Jakarta" and "Jakarta Selatan"). */
function samePlace(a: string, b: string): boolean {
  return containsSequence(a.split(' '), b.split(' ')) || containsSequence(b.split(' '), a.split(' '));
}

/** Whether the address text holds the name, under any of its spellings. */
function addressNames(address: string, name: string): boolean {
  const words = tokensOf(address);
  const spellings = [name, ...Object.keys(PLACE_NAME_ALIASES).filter((alias) => PLACE_NAME_ALIASES[alias] === name)];
  return spellings.some((spelling) => containsSequence(words, spelling.split(' ')));
}

export function checkCandidateCity(candidate: CityCheckCandidate, keywords: readonly string[] | null | undefined): CityCheckVerdict {
  const city = canonicalName(candidate.city ?? '');
  if (!keywords || keywords.length < 2 || !city) return 'no-signal';
  const named = keywords.slice(1).map(canonicalName).filter((name) => KNOWN_CITY_NAMES.has(name));
  if (named.length === 0) return 'no-signal';
  if (named.some((name) => samePlace(city, name))) return 'match';
  if (named.some((name) => YOGYAKARTA_AREA_NAMES.has(name)) && canonicalName(candidate.province ?? '').includes('yogyakarta')) return 'match';
  const address = candidate.formattedAddress ?? '';
  return named.some((name) => addressNames(address, name)) ? 'match' : 'mismatch';
}

const PLACE_TEXT_SEPARATORS = /[,;/|]/;

/**
 * Story 11.35 (rule M, "a city alone is not a place anchor"): is a venue text only the name of a city or region?
 * Every part of the text (split at a comma, semicolon, slash or bar) must be a listed city or regency (under its other spellings and
 * without "Kota", "Kabupaten", "City"), or the same name as one of `ownAreaNames`, the city, province or admin area that the geocoder
 * stored for the SAME row. Cannot detect: a city that is not on the list and that the row does not name itself, a country name, a text
 * in another script, and a text that adds a district or street to the city (that one is a place, not a city).
 */
export function isCityOnlyPlaceText(text: string | null | undefined, ownAreaNames: ReadonlyArray<string | null | undefined> = []): boolean {
  const parts = (text ?? '').split(PLACE_TEXT_SEPARATORS).filter((part) => part.trim() !== '');
  if (parts.length === 0) return false;
  const own = ownAreaNames.map((name) => canonicalName(name ?? '')).filter((name) => name !== '');
  return parts.every((part) => {
    const name = canonicalName(part);
    return name !== '' && (KNOWN_CITY_NAMES.has(name) || own.includes(name));
  });
}
