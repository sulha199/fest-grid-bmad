"use client"

import type { ReactNode } from "react"
import { useDwellVisibleOnce } from "@festgrid/ui"
import { capturePostHogEvent } from "@festgrid/analytics"
import { discoveryViewerKey, selectCardContext, useDiscoveryListStore } from "@/lib/state/discovery-list-store"
import { useAuthSession } from "@/components/providers/auth-session-provider"

/** Cards whose impression was already counted in this visit (in memory; scrolling back never counts again). Never sent anywhere. */
const countedThisVisit = new Set<string>()

/** For tests only (and a new visit). */
export function resetDiscoveryImpressionsForTests(): void {
  countedThisVisit.clear()
}

/**
 * Story 15.7 AC 11 (AD-69 rule 3): wraps one card of the Discovery list. At least 60% visible for one continuous second captures
 * `discovery_card_impression` with `{ position, source }` and nothing else (no event id, no list, no user id: a run of ids would be the
 * bucket). Used only while the page shows the default list.
 */
export function DiscoveryImpressionCard({ eventId, children }: { eventId: string; children: ReactNode }) {
  const { session } = useAuthSession()
  const ref = useDwellVisibleOnce(() => {
    if (countedThisVisit.has(eventId)) return
    const context = selectCardContext(useDiscoveryListStore.getState(), eventId, discoveryViewerKey(session))
    if (!context) return
    countedThisVisit.add(eventId)
    capturePostHogEvent("discovery_card_impression", { position: context.position, source: context.source })
  })
  return <div ref={ref}>{children}</div>
}
