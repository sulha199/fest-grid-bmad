// 32-bit FNV-1a. Constants of the published algorithm, not ranking numbers.
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * Deterministic hash of the exploration key (user seed, viewer day, event id). Pure: the same key
 * gives the same number, never a random number (AD-64 rule 8; the order must be reproducible).
 */
export function seededHash(seed: string, viewerDay: string, eventId: string): number {
  const text = `${seed}|${viewerDay}|${eventId}`;
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
}
