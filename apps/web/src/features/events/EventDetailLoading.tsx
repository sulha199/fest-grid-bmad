"use client"

import { BottomBarSlot, EventActionPanelSkeleton, EventDetailSkeleton, PageContainer } from "@festgrid/ui"
import { useTranslations } from "next-intl"
import { useRouter } from "@/i18n/navigation"
import { EventPageHeader, MODAL_SCROLL_REGION_CLASS, PAGE_BODY_TOP_PADDING_CLASS } from "./EventPageHeader"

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
  // The loaded page is `lg:max-w-5xl` for an ended event (no side card) while this fallback is `6xl`: an accepted shift for ended events.
  // The intercepted modal: the dialog is a flex column (layout fix L11), so the skeleton sits in the same scroll region as the loaded content.
  if (!claimBottomBar) {
    // Review round 6: the same frame as the loaded dialog, so the swap shifts nothing: a placeholder for the sticky header row (h-14, then
    // the stack's 16 px) and the footer skeleton as a sibling after the region. An ended event has no footer, an accepted shift.
    return (
      <>
        <div className={MODAL_SCROLL_REGION_CLASS}>
          {/* The loaded dialog's strip: 12 px, then the floating card's 56 px (outlined here, no buttons). */}
          <div aria-hidden="true" data-testid="event-modal-loading-header" className="-mx-6 bg-card px-6 pt-3">
            <div className="h-14 rounded-lg border-2 border-ink/25" />
          </div>
          <div className="mt-4">
            <EventDetailSkeleton label={t("loadingText")} />
          </div>
        </div>
        <div className="shrink-0 md:hidden"><EventActionPanelSkeleton variant="bar" label={t("actionBarLoadingLabel")} /></div>
        <div className="shrink-0 max-md:hidden"><EventActionPanelSkeleton variant="footer" label={t("actionBarLoadingLabel")} /></div>
      </>
    )
  }
  // Story 12.5: the page route's fallback claims the app shell's bottom-bar slot with the bar's skeleton, so the tab bar does not
  // flash back while the event loads or re-suspends (Next and Previous). The intercepted modal's fallbacks never pass this prop.
  return (
    <>
      {/* Layout fix L1: the same row as the loaded page, above the card (AC 17, Story 12.5b AC 8: the fallback supplies the page's own way out; not tracked by the scroll-padding effect). */}
      <EventPageHeader backLabel={t("backToList")} onBack={() => router.push("/")} tracked={false} />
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
