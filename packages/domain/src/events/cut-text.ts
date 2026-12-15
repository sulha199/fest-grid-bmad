/**
 * Story 11.4 (review round 2): the one cut every write-path length cap uses (inclusions, prize and promo values, promo and tier
 * conditions). `String.prototype.slice` counts UTF-16 units, so a cut can land between the two halves of an emoji and leave a lone high
 * surrogate; `JSON.stringify` then writes `\ud83d` and Postgres jsonb refuses the whole row. The cut keeps the owner's bound (at most
 * `maxLength` UTF-16 units, so a plain-text caption cuts exactly as `slice` did) and drops a trailing lone high surrogate.
 * Pure and dependency-free.
 */
export function cutText(text: string, maxLength: number): string {
  const cut = text.slice(0, maxLength);
  const last = cut.charCodeAt(cut.length - 1); // NaN for an empty string: no branch below matches
  // 0xD800-0xDBFF is a high surrogate: a complete pair would have its low half (0xDC00-0xDFFF) after it, which the cut removed.
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
