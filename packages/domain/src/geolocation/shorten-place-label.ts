/**
 * The short form of a place label for a small pill (event detail title block and schedule heading chip).
 * Display only: the full text stays the accessible name and the map query; it is never stored or sent shortened.
 *
 * Rule (owner request 2026-12-23): keep the text before the first TOP-LEVEL comma.
 *  - Whitespace (spaces, tabs, newlines, NBSP) is collapsed to single spaces and trimmed first.
 *  - A comma is a separator when it is `,` or one of its full-width or ideographic forms (U+FF0C, U+3001, U+FF64, U+FE50). A comma
 *    inside a bracket pair `()` `[]` `{}` (or their full-width forms) is not a separator ("Gedung A (Lantai 2, Sayap Barat), Jalan X" gives
 *    "Gedung A (Lantai 2, Sayap Barat)"). An unclosed bracket swallows the rest of the text, so the label is then kept whole: the safe side.
 *  - Empty segments (leading, repeated or trailing commas) are skipped.
 *  - HOUSE-NUMBER TOKEN RULE: when the first segment is only a house number, it names nothing, so the segments are kept up to and
 *    including the first one that is not a number. A segment is a house number when it is digits with an optional one-letter suffix and an
 *    optional range ("5", "12A", "5-7", "5/7"), optionally led by "No", "No.", "Nomor", "Nr", "Number" or "#" ("No. 5, Jalan X" stays
 *    "No. 5, Jalan X"). Nothing else counts (a block name or a street with a number in it is a real name).
 *  - The kept segments are joined with ", " (so shortening twice changes nothing).
 *  - A result that would be empty (only commas, e.g. ",,") falls back to the whole normalised label.
 *  - `null`, `undefined` and whitespace-only give "" (no pill).
 */
const SEPARATORS = ',\uFF0C\u3001\uFF64\uFE50';
const OPENING = '([{\uFF08\uFF3B\uFF5B\u3010';
const CLOSING = ')]}\uFF09\uFF3D\uFF5D\u3011';
const HOUSE_NUMBER = /^(?:(?:no|nomor|nr|number|#)\.?\s*)?\d+[a-z]?(?:\s*[-/\u2013]\s*\d+[a-z]?)?$/iu;

function splitTopLevel(text: string): string[] {
  const segments: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (OPENING.includes(char)) {
      depth += 1;
    } else if (CLOSING.includes(char) && depth > 0) {
      depth -= 1;
    }
    if (depth === 0 && SEPARATORS.includes(char)) {
      segments.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  segments.push(current);
  return segments.map((segment) => segment.trim()).filter((segment) => segment !== '');
}

export function shortenPlaceLabel(label: string | null | undefined): string {
  const full = (label ?? '').replace(/\s+/g, ' ').trim();
  if (full === '') return '';
  const segments = splitTopLevel(full);
  if (segments.length === 0) return full;
  let end = 1;
  while (end < segments.length && HOUSE_NUMBER.test(segments[end - 1] as string)) end += 1;
  return segments.slice(0, end).join(', ');
}
