import { DEFAULT_DISCOVERY_CONFIG, seenKeyOf } from '@festgrid/domain/discovery'

/**
 * FR154: the events this device has been shown from the shared Discovery list, so the next page load puts others first. Kept in the browser only:
 * the first 8 characters of each event id, oldest first, at most 2,000. Sent with the first list request and stored nowhere else. When storage
 * cannot be used (blocked, full, private mode) the list works and is not rotated.
 */
export const DISCOVERY_SEEN_STORAGE_KEY = 'festgrid_discovery_seen'

const KEY_PATTERN = new RegExp(`^[0-9a-f]{${DEFAULT_DISCOVERY_CONFIG.seenKeyLength}}$`)
const isKey = (value: unknown): value is string => typeof value === 'string' && KEY_PATTERN.test(value)

export function readSeenKeys(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(DISCOVERY_SEEN_STORAGE_KEY) ?? '[]')
    // Anything else under the key (an edit by hand, an older shape) is left out: the API refuses a key that is not 8 hex characters.
    return Array.isArray(stored) ? stored.filter(isKey).slice(-DEFAULT_DISCOVERY_CONFIG.maxSeenKeys) : []
  } catch {
    return []
  }
}

/** The shown events move to the newest end; the oldest fall off above the limit. */
export function recordSeenIds(ids: readonly string[]): void {
  const shown = [...new Set(ids.map((id) => seenKeyOf(id)))].filter(isKey)
  if (shown.length === 0) return
  const again = new Set(shown)
  const next = [...readSeenKeys().filter((key) => !again.has(key)), ...shown].slice(-DEFAULT_DISCOVERY_CONFIG.maxSeenKeys)
  try {
    window.localStorage.setItem(DISCOVERY_SEEN_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage blocked or full: the list is not rotated.
  }
}
