"use client"

import type { ReactNode } from "react"
import { useDwellVisibleOnce } from "@festgrid/ui"
import { capturePostHogEvent } from "@festgrid/analytics"
import {
  discoveryViewerKey,
  hasCountedImpression,
  markImpressionCounted,
  selectCardContext,
  useDiscoveryListStore,
} from "@/lib/state/discovery-list-store"
import { useAuthSession } from "@/components/providers/auth-session-provider"

/** For tests only: a new count (the same as the store's `clear()`). */
export function resetDiscoveryImpressionsForTests(): void {
  useDiscoveryListStore.getState().clear()
}

/**
 * Story 15.7 AC 11 (AD-69 rule 3): wraps one card of the Discovery list. At least 60% visible for one continuous second captures
 * `discovery_card_impression` with `{ position, source }` and nothing else (no event id, no list, no user id: a run of ids would be the
 * bucket). Used only while the page shows the default list.
 */
export function DiscoveryImpressionCard({ eventId, children }: { eventId: string; children: ReactNode }) {
  const { session } = useAuthSession()
  const ref = useDwellVisibleOnce(() => {
    if (hasCountedImpression(eventId)) return true
    const context = selectCardContext(useDiscoveryListStore.getState(), eventId, discoveryViewerKey(session))
    // `false`: not counted (no pinned context yet), so the hook stays armed and asks again after the next dwell, not "done for the visit".
    if (!context) return false
    markImpressionCounted(eventId)
    capturePostHogEvent("discovery_card_impression", { position: context.position, source: context.source })
    return true
  })
  // `h-full min-w-0`: the wrapper is the grid item now, so it must keep the equal row height and the shrink the card had as the item.
  return (
    <div ref={ref} data-discovery-card="" className="h-full min-w-0">
      {children}
    </div>
  )
}
