// 32-bit FNV-1a. Constants of the published algorithm, not ranking numbers.
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** 32-bit FNV-1a of a text (UTF-16 code units, as the published algorithm over ASCII). */
export function fnv1a32(text: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
}

/**
 * Deterministic hash of the exploration key (user seed, viewer day, event id). Pure: the same key
 * gives the same number, never a random number (AD-64 rule 8; the order must be reproducible).
 */
export function seededHash(seed: string, viewerDay: string, eventId: string): number {
  return fnv1a32(`${seed}|${viewerDay}|${eventId}`);
}
