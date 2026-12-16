/**
 * Story 11.4 (review rounds 2 and 3): the write-path text helpers every model text goes through before it is stored (inclusions, prize and
 * promo values and conditions, tier labels and conditions, the core event name, the location keywords).
 *
 * A lone UTF-16 surrogate (half of an emoji) is not a character, and a stored value that carries one is a trap: `JSON.stringify` writes it
 * as the six characters `\ud83d`, and the write itself is accepted (a Drizzle jsonb value is stored as a jsonb string), but a raw SQL
 * cast of the stored text, `(col #>> '{}')::jsonb` (the shape the dedup match query uses on `links` and Story 11.11 plans for facts and
 * tiers), then refuses the whole statement; a `text` or `text[]` column silently turns it into
 * U+FFFD (all measured on the local Postgres). The model can return one anywhere (middle, start, end), and a plain `slice` can make one
 * at the cut.
 * Pure and dependency-free.
 */

// Code units, so no `u` flag: a high surrogate (D800-DBFF) not followed by a low one (DC00-DFFF), or a low one not preceded by a high one.
const LONE_SURROGATE_RE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** `text` without its lone surrogates (they are removed, not replaced: a value that was only one becomes empty). A whole emoji pair is kept. */
export function stripLoneSurrogates(text: string): string {
  return text.replace(LONE_SURROGATE_RE, '');
}

/**
 * The one cut every write-path length cap uses. It strips lone surrogates first (so the bound counts only what is stored), then keeps the
 * owner's bound (at most `maxLength` UTF-16 units, so a plain-text caption cuts exactly as `slice` did) and drops a trailing lone high
 * surrogate that its own cut made (a pair split in the middle).
 */
export function cutText(text: string, maxLength: number): string {
  const cut = stripLoneSurrogates(text).slice(0, maxLength);
  const last = cut.charCodeAt(cut.length - 1); // NaN for an empty string: no branch below matches
  // 0xD800-0xDBFF is a high surrogate: a complete pair would have its low half (0xDC00-0xDFFF) after it, which the cut removed.
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
