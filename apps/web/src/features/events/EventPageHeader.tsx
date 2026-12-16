"use client"

import React from "react"
import { ChevronLeft } from "lucide-react"

import { cn } from "@/lib/utils"

// The page route's sticky header row (owner fix 5, G1 approved 2026-12-16): the prototype's h-14, opaque, with round 40 px icon buttons
// (Back, then Previous and Next only with list context). The circle stays 40 px and a pseudo-element makes the hit area 44 px.
// One source for the loaded page (`EventDetailWrapper`) and the Suspense fallback (`EventDetailLoading`), so they cannot drift.
export const PAGE_HEADER_HEIGHT_CLASS = "h-14" // 3.5 rem
export const PAGE_HEADER_SCROLL_PADDING = "3.5rem" // must equal PAGE_HEADER_HEIGHT_CLASS
/** A plain attribute (not the test id) drives the scroll-padding save and restore: a build or test tool may strip `data-testid`. */
export const PAGE_HEADER_ATTRIBUTE = "data-event-page-header"
export const PAGE_HEADER_SELECTOR = `[${PAGE_HEADER_ATTRIBUTE}]`

export const PAGE_ROUND_BUTTON_CLASS =
  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow-sm transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 before:absolute before:-inset-0.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-800"
// CarouselPrevious/Next ship `absolute -left-12 top-1/2 -translate-y-1/2`: `relative` (in the round class) wins over `absolute`, and the
// offsets are reset so the button sits in the flex row (review of 2026-12-16).
export const PAGE_NAV_BUTTON_CLASS = cn("left-auto right-auto top-auto translate-y-0", PAGE_ROUND_BUTTON_CLASS)

interface EventPageHeaderProps {
  /** The Back control's accessible name: it names the destination. */
  backLabel: string
  onBack: () => void
  /** Previous and Next, only with list context. */
  children?: React.ReactNode
  /** The loaded page marks its header for the scroll-padding effect; the loading fallback does not (it has no such effect). */
  tracked?: boolean
}

export function EventPageHeader({ backLabel, onBack, children, tracked = true }: EventPageHeaderProps) {
  const marker = tracked ? { [PAGE_HEADER_ATTRIBUTE]: "" } : {}
  return (
    <div
      data-testid={tracked ? "event-page-header" : "event-page-header-loading"}
      {...marker}
      className={cn("sticky top-0 z-overlay-sticky mb-6 flex items-center gap-2 border-b border-gray-100 bg-background px-1", PAGE_HEADER_HEIGHT_CLASS, "dark:border-gray-800")}
    >
      {/* AC 17: Back is always present on the page route (also with list context, also while loading). */}
      <button type="button" onClick={onBack} aria-label={backLabel} className={PAGE_ROUND_BUTTON_CLASS}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      {children}
    </div>
  )
}
