const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD]/g;
const DASHES = /[\u2010-\u2015\u2212]/g;
// A keycap digit ("0" + U+FE0F + U+20E3) survives NFKC; the digits are plain digits for matching, and the spaces between keycaps are not a separator.
const KEYCAP_DIGIT = /([0-9])\uFE0F?\u20E3(?: +(?=[0-9]\uFE0F?\u20E3))?/gu;

/**
 * Normalizes caption text before any contact matching: NFKC (math-bold digits and full-width forms become plain), invisible and
 * zero-width characters removed, every dash form unified to `-`, keycap emoji digits turned into plain digits. Pure; shared by the detector and the scrub so both see the same text.
 */
export function normalizeCaption(raw: string): string {
  return raw.normalize('NFKC').replace(INVISIBLE, '').replace(DASHES, '-').replace(KEYCAP_DIGIT, '$1');
}
