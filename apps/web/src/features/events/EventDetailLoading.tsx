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
      {/* Same two columns as the loaded page at lg (the 352 px side card column), so the swap does not jump. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_352px] lg:gap-8 lg:items-start">
        <div className="min-w-0">
          <EventDetailSkeleton label={t("loadingText")} />
        </div>
        {/* Only a visual placeholder for the column: the page skeleton above already announces the loading state once. */}
        <div className="my-6 lg:self-stretch" aria-hidden="true">
          <EventActionPanelSkeleton variant="aside" label={t("actionBarLoadingLabel")} />
        </div>
      </div>
      <BottomBarSlot>
        <EventActionPanelSkeleton variant="bar" label={t("actionBarLoadingLabel")} />
      </BottomBarSlot>
    </>
  )
}
