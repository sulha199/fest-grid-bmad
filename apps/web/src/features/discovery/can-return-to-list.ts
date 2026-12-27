import { useDiscoveryListStore } from "@/lib/state/discovery-list-store"

/**
 * Story 15.8 AC 15 (review 2026-12-27): `router.back()` after "Not interested" on the detail page is safe only when the page was reached from the
 * list inside this app. `fromList=discovery` alone is not proof: after a reload or from a pasted link the URL still has it, and `back()` would leave
 * the site or do nothing. In-app history exists when the pinned list is in memory (a reload empties it) or, failing that, when the browser has an
 * earlier entry and the page was opened from the same origin.
 */
export function canReturnToList(): boolean {
  const state = useDiscoveryListStore.getState()
  if (state.currentList && state.lists[state.currentList]) return true
  if (typeof window === "undefined") return false
  try {
    return window.history.length > 1 && !!document.referrer && new URL(document.referrer).origin === window.location.origin
  } catch {
    return false
  }
}
