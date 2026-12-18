"use client"

import { BottomBarSlot, EventActionPanelSkeleton, EventDetailSkeleton, PageContainer } from "@festgrid/ui"
import { useTranslations } from "next-intl"
import { useRouter } from "@/i18n/navigation"
import { EventPageHeader, MODAL_LOADING_REGION_CLASS, PAGE_BODY_TOP_PADDING_CLASS } from "./EventPageHeader"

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
  // The intercepted modal: the dialog is a flex column (layout fix L11), so the skeleton sits in the same scroll region as the loaded content.
  if (!claimBottomBar) {
    return (
      <div className={MODAL_LOADING_REGION_CLASS}>
        <EventDetailSkeleton label={t("loadingText")} />
      </div>
    )
  }
  // Story 12.5: the page route's fallback claims the app shell's bottom-bar slot with the bar's skeleton, so the tab bar does not
  // flash back while the event loads or re-suspends (Next and Previous). The intercepted modal's fallbacks never pass this prop.
  return (
    <>
      {/* Layout fix L1: the same row as the loaded page, above the card (AC 17, Story 12.5b AC 8: the fallback supplies the page's own way out; not tracked by the scroll-padding effect). */}
      <EventPageHeader backLabel={t("backToList") || "Back to Events"} onBack={() => router.push("/")} tracked={false} />
      {/* Same two columns as the loaded page at lg (the 352 px side card column), so the swap does not jump. */}
      {/* Layout fix L9 (AC 19): the same container and top padding as the loaded page, so the swap shifts nothing. */}
      <PageContainer fullWidth={false} className={`max-w-full lg:max-w-6xl mx-auto ${PAGE_BODY_TOP_PADDING_CLASS}`}>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_352px] lg:gap-8 lg:items-start">
        {/* The same frame as the loaded page (Story 11.25, PB1: no page card; one column, the same vertical margin). */}
        <div className="mb-6 min-w-0">
          <EventDetailSkeleton label={t("loadingText")} />
        </div>
        {/* Only a visual placeholder for the column: the page skeleton above already announces the loading state once. */}
        <div className="mb-6 lg:self-stretch" aria-hidden="true">
          <EventActionPanelSkeleton variant="aside" label={t("actionBarLoadingLabel")} />
        </div>
      </div>
      </PageContainer>
      <BottomBarSlot>
        <EventActionPanelSkeleton variant="bar" label={t("actionBarLoadingLabel")} />
      </BottomBarSlot>
    </>
  )
}
