const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD]/g;
const DASHES = /[\u2010-\u2015\u2212]/g;

/**
 * Normalizes caption text before any contact matching: NFKC (math-bold digits and full-width forms become plain), invisible and
 * zero-width characters removed, every dash form unified to `-`. Pure; shared by the detector and the scrub so both see the same text.
 */
export function normalizeCaption(raw: string): string {
  return raw.normalize('NFKC').replace(INVISIBLE, '').replace(DASHES, '-');
}
