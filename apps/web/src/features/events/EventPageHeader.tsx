"use client"

import React from "react"
import { ChevronLeft } from "lucide-react"

import { cn } from "@/lib/utils"

// The page route's sticky header row (owner fix 5, G1 approved 2026-12-16): the prototype's h-14 (layout fix L1: full page column width, blurred translucent fill, token border), with round 40 px icon buttons
// (Back, then Previous and Next only with list context). The circle stays 40 px and a pseudo-element makes the hit area 44 px.
// One source for the loaded page (`EventDetailWrapper`) and the Suspense fallback (`EventDetailLoading`), so they cannot drift.
export const PAGE_HEADER_HEIGHT_CLASS = "h-14" // 3.5 rem
export const PAGE_HEADER_SCROLL_PADDING = "3.5rem" // must equal PAGE_HEADER_HEIGHT_CLASS
/** A plain attribute (not the test id) drives the scroll-padding save and restore: a build or test tool may strip `data-testid`. */
export const PAGE_HEADER_ATTRIBUTE = "data-event-page-header"
export const PAGE_HEADER_SELECTOR = `[${PAGE_HEADER_ATTRIBUTE}]`
// The row's own look (sticky h-14, translucent blurred fill, token border). The modal's header shares it (layout fix L10), so the two cannot
// drift; `-mx-6` is added by the modal only, to cancel the padding of its scroll region.
export const PAGE_HEADER_ROW_CLASS = cn("sticky top-0 z-overlay-sticky flex items-center gap-1.5 border-b border-border bg-background/85 px-4 backdrop-blur-md", PAGE_HEADER_HEIGHT_CLASS)
// Layout fix L9 (AC 19): the first block and the side card start 16 px below the sticky row below `lg` and 24 px from `lg` up
// (the prototypes' `p-4` and `py-6`). `PageContainer` pads `p-4 sm:p-8`; only its top padding is overridden here (`pt-*` is emitted after
// `p-*`, so it wins at every width), the sides and the bottom keep the container's values. One source for the page and its fallback.
export const PAGE_BODY_TOP_PADDING_CLASS = "pt-4 sm:pt-4 lg:pt-6"
// The modal's scroll region (layout fix L11): the dialog is a flex column (`@modal/layout.tsx`, no padding), and this region is the
// scrolling sibling above the footer. Its top padding is 0 because the sticky header row is its first child (AC 10, AC 17, AC 19: 16 px
// between the row and the first block comes from the content's `space-y-4`). The loading fallback has no header and takes `pt-6`.
export const MODAL_SCROLL_REGION_CLASS = "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 pb-6"
export const MODAL_LOADING_REGION_CLASS = cn(MODAL_SCROLL_REGION_CLASS, "pt-6")

export const PAGE_ROUND_BUTTON_CLASS =
  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 before:absolute before:-inset-0.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
}

export function EventPageHeader({ backLabel, onBack, children, actions, tracked = true }: EventPageHeaderProps) {
  const marker = tracked ? { [PAGE_HEADER_ATTRIBUTE]: "" } : {}
  return (
    <div
      data-testid={tracked ? "event-page-header" : "event-page-header-loading"}
      {...marker}
      className={PAGE_HEADER_ROW_CLASS}
    >
      {/* AC 17: Back is always present on the page route (also with list context, also while loading). */}
      <button type="button" onClick={onBack} aria-label={backLabel} className={PAGE_ROUND_BUTTON_CLASS}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      {children && <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />}
      {children}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}
