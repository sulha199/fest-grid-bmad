"use client"

import { BottomBarSlot, EventActionPanelSkeleton, EventDetailSkeleton } from "@festgrid/ui"
import { useTranslations } from "next-intl"
import { useRouter } from "@/i18n/navigation"
import { EventPageHeader } from "./EventPageHeader"

/**
 * The event-detail loading state for route-level boundaries (the intercepted modal's
 * `@modal/loading.tsx` and the event pages' inline `<Suspense>` fallbacks): the shared
 * `EventDetailSkeleton` with its localized accessible name. Event detail uses a content-shaped
 * skeleton, not the generic `RouteLoader` logo -- see project-context.md, "Route-Level Suspense
 * Fallback" (event-detail exception).
 */
export function EventDetailLoading({ claimBottomBar = false }: { claimBottomBar?: boolean } = {}) {
  const t = useTranslations("EventDetailsPage")
  const router = useRouter()
  if (!claimBottomBar) return <EventDetailSkeleton label={t("loadingText")} />
  // Story 12.5: the page route's fallback claims the app shell's bottom-bar slot with the bar's skeleton, so the tab bar does not
  // flash back while the event loads or re-suspends (Next and Previous). The intercepted modal's fallbacks never pass this prop.
  return (
    <>
      {/* Same two columns as the loaded page at lg (the 352 px side card column), so the swap does not jump. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_352px] lg:gap-8 lg:items-start">
        {/* The same card as the loaded page (border, radius, margin), so the swap does not change what surrounds the header row. */}
        <div className="bg-background border border-gray-100 dark:border-gray-800 rounded-xl my-6 shadow-sm min-w-0">
          {/* AC 17 and Story 12.5b AC 8: the fallback claims the slot (no tab bar), so it supplies the page's own way out, the same header
              row as the loaded page (not tracked by the scroll-padding effect: that belongs to the wrapper). */}
          <EventPageHeader backLabel={t("backToList") || "Back to Events"} onBack={() => router.push("/")} tracked={false} />
          {/* Stacked like the loaded page route (the media above the details, next to the side card). */}
          <EventDetailSkeleton label={t("loadingText")} stacked />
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
