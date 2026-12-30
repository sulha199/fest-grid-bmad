/**
 * Story 13.1 (AD-63 Rule 3): the series key and the two link rules over it. Pure and dependency-free.
 *
 * The series key is a MATCHING INPUT like `core_event_name` (AD-60 Rule 5): it is stored and compared on the server and never shown,
 * never named in a GraphQL field, never sent to the web. Its input is the core name, else the event name.
 */

const COMBINING_MARKS = /\p{M}/gu;
const NOT_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;

// A four-digit year (1900 to 2099) on its own; a hyphen next to it is not a letter or digit, so "run-2026" loses the year too.
const YEAR_RE = /(?<![\p{L}\p{N}])(?:19|20)\d{2}(?![\p{L}\p{N}])/gu;
// Indonesian ordinal edition: "ke-5".
const KE_ORDINAL_RE = /(?<![\p{L}\p{N}])ke-\d+(?![\p{L}\p{N}])/gu;
// A hyphen between a letter and a digit (either order) is joined: "x-99" equals "x99".
const LETTER_HYPHEN_DIGIT_RE = /(\p{L})-(\p{N})/gu;
const DIGIT_HYPHEN_LETTER_RE = /(\p{N})-(\p{L})/gu;

/** Words that, followed by a number, name an episode or an edition: the pair is removed. */
const EDITION_WORDS = new Set(['edisi', 'edition', 'episode', 'eps', 'vol', 'volume', 'season', 'seri', 'chapter']);

const NUMBER_WORDS: Readonly<Record<string, string>> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  satu: '1',
  dua: '2',
  tiga: '3',
  empat: '4',
  lima: '5',
  enam: '6',
  tujuh: '7',
  delapan: '8',
  sembilan: '9',
  sepuluh: '10',
};

// A Roman numeral equal to its digit (Task 1.1, AD-63 Rule 3), `i` to `ix`: "Run X" links to "Run 10".
const ROMAN_NUMERALS: Readonly<Record<string, string>> = {
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
};

function fold(text: string): string {
  return text.normalize('NFKD').replace(COMBINING_MARKS, '').toLowerCase();
}

/**
 * The series key of an event name: lower case, accents and punctuation removed, a year and an episode or edition number removed, a
 * number word (English `one` to `ten`, Indonesian `satu` to `sepuluh`) and a Roman numeral (`i` to `x`) turned into its digit, a hyphen
 * between a letter and a digit joined. The venue name stays. Words are separated by one space; a name with nothing left gives `''`.
 */
export function buildSeriesKey(name: string): string {
  const text = fold(name)
    .replace(YEAR_RE, ' ')
    .replace(KE_ORDINAL_RE, ' ')
    .replace(LETTER_HYPHEN_DIGIT_RE, '$1$2')
    .replace(DIGIT_HYPHEN_LETTER_RE, '$1$2');
  const tokens = text
    .split(NOT_ALPHANUMERIC)
    .filter((token) => token !== '')
    .map((token) => NUMBER_WORDS[token] ?? ROMAN_NUMERALS[token] ?? token);
  const kept: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (EDITION_WORDS.has(tokens[i]) && /^\d+$/.test(tokens[i + 1] ?? '')) {
      i++;
      continue;
    }
    kept.push(tokens[i]);
  }
  return kept.join(' ');
}

export type SeriesKeyLink = 'equal' | 'contained' | 'none';

/**
 * How two series keys relate: `equal` (the same string), `contained` (every word of the shorter key, two or more words, is in the
 * longer key, in any order) or `none`. An empty key never links.
 */
export function seriesKeysLink(a: string | null | undefined, b: string | null | undefined): SeriesKeyLink {
  if (!a || !b) return 'none';
  if (a === b) return 'equal';
  const wordsA = new Set(a.split(' '));
  const wordsB = new Set(b.split(' '));
  const [shorter, longer] = wordsA.size <= wordsB.size ? [wordsA, wordsB] : [wordsB, wordsA];
  if (shorter.size < 2) return 'none';
  return [...shorter].every((word) => longer.has(word)) ? 'contained' : 'none';
}

function organizerWords(name: string): Set<string> {
  return new Set(
    fold(name)
      .split(NOT_ALPHANUMERIC)
      .filter((word) => word !== ''),
  );
}

/**
 * Two organizer names are the same organizer when every word of one is in the other, or their letters and digits are the same
 * ("Rama Org" and "ramaorg"). A missing or empty name never matches.
 */
export function organizersMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const wordsA = organizerWords(a ?? '');
  const wordsB = organizerWords(b ?? '');
  if (wordsA.size === 0 || wordsB.size === 0) return false;
  const [smaller, larger] = wordsA.size <= wordsB.size ? [wordsA, wordsB] : [wordsB, wordsA];
  if ([...smaller].every((word) => larger.has(word))) return true;
  return [...wordsA].join('') === [...wordsB].join('');
}
