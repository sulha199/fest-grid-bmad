import { useDiscoveryListStore } from "@/lib/state/discovery-list-store"

/**
 * Story 15.8 AC 15 (review 2026-12-27): `router.back()` after "Not interested" on the detail page is safe only when the list is really behind the
 * page. `fromList=discovery` alone is not proof: after a reload or from a pasted link the URL still has it, and `back()` would leave the site or go
 * to an arbitrary page. The one sound proof is the pinned list in memory (a reload empties it, a direct link never filled it); `document.referrer`
 * and `history.length` are not used (the referrer does not follow client-side navigation, the length counts forward entries).
 */
export function canReturnToList(): boolean {
  const state = useDiscoveryListStore.getState()
  return !!(state.currentList && state.lists[state.currentList])
}
