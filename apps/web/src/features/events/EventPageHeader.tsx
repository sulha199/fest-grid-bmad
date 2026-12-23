"use client"

import React from "react"
import { ChevronLeft } from "lucide-react"
import { BUTTON_PRESS_CLASS, useScrollNudge } from "@festgrid/ui"

import { cn } from "@/lib/utils"

// The page route's header, restyled after the owner prototype (`prototypes/neobrutalism/event-detail-timeline.html`, 2026-12-20): a floating card
// (2 px ink border, hard shadow, 12 px from the top) with square 40 px buttons (the hit area stays 44 px), an `EVENT // year` pill from `sm`, and the
// prototype's scroll shift (it slides up 28 px while the page scrolls, in both directions, and settles 180 ms after the last scroll event).
// It stays a sticky in-flow row of `h-14` (not the prototype's `fixed`): the body starts below it, the anchors and the side card measure from
// it, and the modal shares the same height. One source for the loaded page (`EventDetailWrapper`) and the Suspense fallback (`EventDetailLoading`),
// so they cannot drift.
export const PAGE_HEADER_HEIGHT_CLASS = "h-14" // 3.5 rem
export const PAGE_HEADER_SCROLL_PADDING = "4.5rem" // the card's 0.75 rem top offset + PAGE_HEADER_HEIGHT_CLASS + 0.25 rem air
/** A plain attribute (not the test id) drives the scroll-padding save and restore: a build or test tool may strip `data-testid`. */
export const PAGE_HEADER_ATTRIBUTE = "data-event-page-header"
export const PAGE_HEADER_SELECTOR = `[${PAGE_HEADER_ATTRIBUTE}]`
/**
 * The modal's header strip (owner 2026-12-23, "detail dari list memakai tampilan prototype"): a sticky strip across the dialog (`-mx-6` cancels the
 * padding of the scroll region) that holds the same floating card as the page route (`PAGE_HEADER_MODAL_CARD_CLASS`). The strip is what sticks and
 * what hides the content scrolling beneath it: its 12 px top padding is the prototype's gap above the card (a card that stuck on its own would
 * let the text show above it). Height: 12 px + the card's `h-14`.
 */
export const PAGE_HEADER_ROW_CLASS = "sticky top-0 z-overlay-sticky -mx-6 bg-card px-6 pt-3"
/** The page card inside the modal: the page route's look (2 px ink border, hard shadow, 40 px square buttons) at the width of the content column. */
export const PAGE_HEADER_MODAL_CARD_CLASS = cn("flex items-center gap-1.5 rounded-lg border-2 border-ink bg-card px-3.5 shadow max-[359px]:gap-1 max-[359px]:px-2", PAGE_HEADER_HEIGHT_CLASS)
/** The page route's floating card. `lg` aligns it with the page column (the container's `max-w-5xl`, or `6xl` with the side card, minus its 2 rem sides). */
export const PAGE_HEADER_CARD_CLASS = cn(
  "sticky top-3 z-overlay-sticky mx-3 mt-3 flex items-center gap-1.5 rounded-lg border-2 border-ink bg-card px-3.5 shadow sm:mx-4 lg:mx-auto lg:w-[calc(100%-4rem)]",
  // Below 360 px (320 px phones) with Previous, Next, Favorite with its count, Share and the kebab, the row is tightened so nothing leaves the card.
  "max-[359px]:mx-2 max-[359px]:gap-1 max-[359px]:px-2",
  "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:data-[nudged=true]:-translate-y-7",
  PAGE_HEADER_HEIGHT_CLASS,
)
// Layout fix L9 (AC 19): the first block and the side card start 16 px below the sticky row below `lg` and 24 px from `lg` up
// (the prototypes' `p-4` and `py-6`). `PageContainer` pads `p-4 sm:p-8`; only its top padding is overridden here (`pt-*` is emitted after
// `p-*`, so it wins at every width), the sides and the bottom keep the container's values. One source for the page and its fallback.
export const PAGE_BODY_TOP_PADDING_CLASS = "pt-4 sm:pt-4 lg:pt-6"
// The modal's scroll region (layout fix L11): the dialog is a flex column (`@modal/layout.tsx`, no padding), and this region is the
// scrolling sibling above the footer. Its top padding is 0 because the sticky header row is its first child (AC 10, AC 17, AC 19: 16 px
// between the row and the first block comes from the content's `space-y-4`). The loading fallback has no header and takes `pt-6`.
export const MODAL_SCROLL_REGION_CLASS = "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 pb-6"
export const MODAL_LOADING_REGION_CLASS = cn(MODAL_SCROLL_REGION_CLASS, "pt-6")

// The square button of the header (the name says "round" for history: it was a circle before the neobrutalist look). 40 px with a 44 px hit area.
export const PAGE_ROUND_BUTTON_CLASS = cn(
  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-card text-card-foreground transition-[transform,box-shadow,background-color,color] hover:bg-brand hover:text-brand-foreground motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none before:absolute before:-inset-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  BUTTON_PRESS_CLASS,
)
// CarouselPrevious/Next ship `absolute -left-12 top-1/2 -translate-y-1/2`: `relative` (in the round class) wins over `absolute`, and the
// offsets are reset so the button sits in the flex row (review of 2026-12-16).
export const PAGE_NAV_BUTTON_CLASS = cn("left-auto right-auto top-auto translate-y-0", PAGE_ROUND_BUTTON_CLASS)

interface EventPageHeaderProps {
  /** The Back control's accessible name: it names the destination. */
  backLabel: string
  onBack: () => void
  /** Previous and Next, only with list context. */
  children?: React.ReactNode
  /** The right end of the row (layout fix L8): the "More actions" kebab. The loading fallback passes none. */
  actions?: React.ReactNode
  /** The loaded page marks its header for the scroll-padding effect; the loading fallback does not (it has no such effect). */
  tracked?: boolean
  /** The prototype's `EVENT // 2026` pill, shown from `sm`. Decorative: hidden from assistive technology. */
  badge?: string
  /** Extra classes for the card (the page column's width with the side card). */
  className?: string
  /**
   * `modal`: the card inside the intercepted modal's sticky strip. No scroll shift and no scroll-padding marker (the dialog scrolls its own region),
   * Back shows below `md` only (from `md` the Close button of `actions` replaces it, `router.back()` is the same call), and the separator follows Back.
   */
  variant?: "page" | "modal"
}

export function EventPageHeader({ backLabel, onBack, children, actions, tracked = true, badge, className, variant = "page" }: EventPageHeaderProps) {
  const isModal = variant === "modal"
  const marker = tracked && !isModal ? { [PAGE_HEADER_ATTRIBUTE]: "" } : {}
  const ref = React.useRef<HTMLDivElement>(null)
  // The prototype's scroll shift, in both directions after 10 px (the grid header only shifts while scrolling down). Not in the modal.
  useScrollNudge(ref, !tracked || isModal, { direction: "any", after: 10 })
  return (
    <div
      ref={ref}
      data-testid={isModal ? "event-modal-header-card" : tracked ? "event-page-header" : "event-page-header-loading"}
      {...marker}
      className={cn(isModal ? PAGE_HEADER_MODAL_CARD_CLASS : PAGE_HEADER_CARD_CLASS, className)}
    >
      {/* AC 17: Back is always present on the page route (also with list context, also while loading). In the modal it is a phone control. */}
      <button type="button" onClick={onBack} aria-label={backLabel} className={cn(PAGE_ROUND_BUTTON_CLASS, isModal && "md:hidden")}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      {children && <span aria-hidden="true" className={cn("mx-0.5 h-5 w-px bg-ink/25", isModal && "md:hidden")} />}
      {children}
      {badge && (
        <span
          aria-hidden="true"
          data-testid="event-page-header-badge"
          className="mx-auto hidden -rotate-1 rounded-md border-2 border-ink bg-secondary px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-secondary-foreground shadow-sm sm:inline-block"
        >
          {badge}
        </span>
      )}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5 max-[359px]:gap-1">{actions}</div>}
    </div>
  )
}
