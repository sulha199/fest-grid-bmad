import type { QueryClient } from '@tanstack/react-query'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'

/**
 * Story 15.7 AC 10: forget the Discovery list in this browser: the pinned order and the cached cards under `['discovery']`.
 * Story 15.10 calls it when personalization is turned off and on reset.
 */
export function resetDiscoveryClientState(queryClient: QueryClient): void {
  useDiscoveryListStore.getState().clear()
  queryClient.removeQueries({ queryKey: ['discovery'] })
}
