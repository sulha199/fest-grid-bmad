/**
 * The short form of a place label for a small pill (event detail title block and schedule heading chip).
 * Display only: the full text stays the accessible name and the map query; it is never stored or sent shortened.
 *
 * Rule (owner correction 2026-12-23; the first version cut at the first comma and dropped the mall of "Kedai Contoh, Plaza Contoh"):
 *  1. Whitespace (spaces, tabs, newlines, NBSP) is collapsed and trimmed. The label is split at TOP-LEVEL commas: `,` and its full-width and
 *     ideographic forms (U+FF0C, U+3001, U+FF64, U+FE50). A comma inside `()` `[]` `{}` (or their full-width forms) is not a separator; an
 *     unclosed bracket swallows the rest of the text, so the label is then kept whole (the safe side). Empty segments are dropped.
 *  2. The ADMINISTRATIVE TAIL is dropped from the back, conservatively, stopping at the first segment that is not part of it: a country
 *     (`COUNTRY`), a segment holding a five-digit postal code (`POSTAL_CODE`), or a province or region (`REGION`). The list is small and lives
 *     here only. The FIRST segment is never dropped ("Indonesia" alone stays "Indonesia").
 *  3. From what is left, the longest prefix of segments whose joined text (", ") is at most `PLACE_LABEL_BUDGET` characters is kept. The first
 *     segment is always kept, even over the budget (CSS `truncate` with an ellipsis is the last line of defence).
 *  4. A result that would be empty falls back to the whole normalised label. `null`, `undefined` and whitespace-only give "" (no pill).
 *  5. The steps repeat until the text stops changing, so shortening twice changes nothing (a postal-code segment left inside a kept prefix
 *     is a tail on the second look).
 *
 * `PLACE_LABEL_BUDGET` = 32, MEASURED 2026-12-23 in Chromium at a 320 px viewport (12 px bold, pin icon, 2 px borders, 10 px padding each side):
 * the chip's text fits 38 characters of mixed-case address text in the event modal (container 272 px) and 40 on the page (288 px); 30 and 34 of
 * ALL CAPS; 25 of the widest letters (W, M). 32 leaves a margin for mixed case; a rare all-caps or very wide label is ellipsized by CSS.
 * The measuring font was the system sans-serif (Inter), not Space Grotesk (not installed there): re-measure in the real font when it matters.
 */
export const PLACE_LABEL_BUDGET = 32;

const SEPARATORS = ',\uFF0C\u3001\uFF64\uFE50';
const OPENING = '([{\uFF08\uFF3B\uFF5B\u3010';
const CLOSING = ')]}\uFF09\uFF3D\uFF5D\u3011';
const COUNTRY = /^(?:indonesia|republik indonesia|republic of indonesia)$/i;
const POSTAL_CODE = /(?:^|\D)\d{5}(?:\D|$)/;
const REGION = /^(?:special region of|special capital region of|daerah istimewa|daerah khusus|provinsi|province of|dki)(?:\s|$)/i;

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

function isAdministrativeTail(segment: string): boolean {
  return COUNTRY.test(segment) || POSTAL_CODE.test(segment) || REGION.test(segment);
}

function shortenOnce(full: string): string {
  const segments = splitTopLevel(full);
  if (segments.length === 0) return full;
  let end = segments.length;
  while (end > 1 && isAdministrativeTail(segments[end - 1] as string)) end -= 1;
  let kept = 1;
  let length = (segments[0] as string).length;
  while (kept < end) {
    const next = length + 2 + (segments[kept] as string).length;
    if (next > PLACE_LABEL_BUDGET) break;
    length = next;
    kept += 1;
  }
  return segments.slice(0, kept).join(', ');
}

export function shortenPlaceLabel(label: string | null | undefined): string {
  let current = (label ?? '').replace(/\s+/g, ' ').trim();
  if (current === '') return '';
  for (;;) {
    const next = shortenOnce(current);
    if (next === current) return current;
    current = next;
  }
}
