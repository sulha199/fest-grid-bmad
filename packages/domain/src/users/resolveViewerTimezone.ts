import { isValidIanaTimezone } from './validateTimezone.js';

/**
 * Story 11.22 (BUG-097, G1-2): the zone the viewer's "today" is counted in when nothing better is
 * known. FestGrid's audience is Indonesian; Jakarta has no DST.
 */
export const DEFAULT_VIEWER_TIMEZONE = 'Asia/Jakarta';

export interface ResolveViewerTimezoneInput {
  /** A zone sent by the caller (the `Query.events(timezone)` argument). */
  requested?: string | null;
  /** The signed-in user's stored zone (`users.timezone`). */
  stored?: string | null;
  /** The browser's zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`). */
  browser?: string | null;
}

/**
 * The single, shared zone-choice order for the server and the pages, so it cannot drift:
 * the first VALID IANA zone of `requested`, `stored`, `browser`, else `DEFAULT_VIEWER_TIMEZONE`.
 * An empty, non-string or invalid value is skipped.
 */
export function resolveViewerTimezone({ requested, stored, browser }: ResolveViewerTimezoneInput): string {
  for (const candidate of [requested, stored, browser]) {
    if (typeof candidate === 'string' && candidate && isValidIanaTimezone(candidate)) return candidate;
  }
  return DEFAULT_VIEWER_TIMEZONE;
}
