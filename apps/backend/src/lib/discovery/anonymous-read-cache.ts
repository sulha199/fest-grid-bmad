/**
 * FR154: a short per-Lambda cache of what every signed-out caller of the shared discovery list gets alike: the filtered ids, the total count and
 * the location fields. The cards of a page are never cached. Keys hold a list, a time zone, a day and the row's build time, never a user id, a
 * location or a seen key. Off under `NODE_ENV=test` (the suite changes events between two calls); a test turns it on with the setter.
 */
export const SHARED_READ_CACHE_TTL_MS = 60_000;
/** The viewer's zone is part of the key and comes from the request, so the map is bounded; the oldest entry leaves first. */
export const SHARED_READ_CACHE_MAX_ENTRIES = 48;

const defaultTtlMs = () => (process.env.NODE_ENV === 'test' ? 0 : SHARED_READ_CACHE_TTL_MS);

let ttlMs = defaultTtlMs();
const entries = new Map<string, { value: unknown; expiresAt: number }>();

/** `covers`: a held value that does not cover what this request needs is loaded again (two entries of one key can be of different ages). */
export async function cachedSharedRead<T>(key: string, load: () => Promise<T>, covers: (value: T) => boolean = () => true): Promise<T> {
  if (ttlMs <= 0) return load();
  const held = entries.get(key);
  if (held && held.expiresAt > Date.now() && covers(held.value as T)) return held.value as T;
  const value = await load();
  entries.delete(key);
  entries.set(key, { value, expiresAt: Date.now() + ttlMs });
  for (const oldest of entries.keys()) {
    if (entries.size <= SHARED_READ_CACHE_MAX_ENTRIES) break;
    entries.delete(oldest);
  }
  return value;
}

/** Test seam: a TTL in milliseconds, or `null` for the environment's own. Empties the cache. */
export function setSharedReadCacheTtlForTest(ms: number | null): void {
  ttlMs = ms ?? defaultTtlMs();
  entries.clear();
}
