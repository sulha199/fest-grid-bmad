import type { EventLink } from '@festgrid/shared-types';

/** How many times a stored string is JSON-parsed: BUG-063 shows one level of double encoding, but nothing proves it is the last. */
const MAX_JSON_UNWRAPS = 2;

/**
 * Reads the stored value of `events.links` (Story 12.4, BUG-063). Production can hold the array or a jsonb *string* containing the array
 * (double encoding, seen by raw SQL and any path that bypasses Drizzle), so one reader accepts both. An array is used as is; a string is
 * parsed (up to twice); anything else, or an unparsable string, is `[]`. An entry without a non-empty string `url` is dropped, a non-string
 * `label` becomes absent, and order is kept.
 */
export function readStoredEventLinks(value: unknown): EventLink[] {
  let current = value;
  for (let unwrapped = 0; unwrapped < MAX_JSON_UNWRAPS && typeof current === 'string'; unwrapped += 1) {
    try {
      current = JSON.parse(current);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(current)) {
    return [];
  }
  const links: EventLink[] = [];
  for (const entry of current) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const { url, label } = entry as { url?: unknown; label?: unknown };
    if (typeof url !== 'string' || url === '') {
      continue;
    }
    links.push(typeof label === 'string' ? { url, label } : { url });
  }
  return links;
}
