"use client"

import { BottomBarSlot, EventActionPanelSkeleton, EventDetailSkeleton } from "@festgrid/ui"
import { useTranslations } from "next-intl"

/**
 * The event-detail loading state for route-level boundaries (the intercepted modal's
 * `@modal/loading.tsx` and the event pages' inline `<Suspense>` fallbacks): the shared
 * `EventDetailSkeleton` with its localized accessible name. Event detail uses a content-shaped
 * skeleton, not the generic `RouteLoader` logo -- see project-context.md, "Route-Level Suspense
 * Fallback" (event-detail exception).
 */
export function EventDetailLoading({ claimBottomBar = false }: { claimBottomBar?: boolean } = {}) {
  const t = useTranslations("EventDetailsPage")
  if (!claimBottomBar) return <EventDetailSkeleton label={t("loadingText")} />
  // Story 12.5: the page route's fallback claims the app shell's bottom-bar slot with the bar's skeleton, so the tab bar does not
  // flash back while the event loads or re-suspends (Next and Previous). The intercepted modal's fallbacks never pass this prop.
  return (
    <>
      <EventDetailSkeleton label={t("loadingText")} />
      <BottomBarSlot>
        <EventActionPanelSkeleton variant="bar" label={t("actionBarLoadingLabel")} />
      </BottomBarSlot>
    </>
  )
}
