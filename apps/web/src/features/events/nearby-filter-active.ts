/**
 * Whether the `nearby` URL value is an active location filter. The ONE predicate behind both the events query (`resolvedFilter` of
 * `use-nearby-filter.ts`) and the Discovery list mode (`use-discovery-list-mode.ts`), so the page never leaves the Discovery list for a filter
 * that does not filter, nor stays on it for one that does (Story 15.7, review round 2).
 *
 * - No filter for a signed-out visitor (it never applies to them; the server also needs a session), `nearby` absent, or `off` ("everywhere").
 * - `current` filters only once the viewer's coordinate is known.
 * - Anything else is a saved-location id, and a bare `?nearby=` (the empty string) counts as one because the events query sends it
 *   (`locationPreferenceId: ""`) as well.
 */
export function isNearbyFilterActive({
  signedIn,
  nearby,
  hasCoordinate,
}: {
  signedIn: boolean
  nearby: string | null
  hasCoordinate: boolean
}): boolean {
  if (!signedIn || nearby === null || nearby === "off") return false
  if (nearby === "current") return hasCoordinate
  return true
}
