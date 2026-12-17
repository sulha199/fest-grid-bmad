"use client"

import React from "react"
import { cn } from "@/lib/utils"

interface EventPreviewCardProps {
  /** Kept for the carousel's call sites. Since Story 11.25 the page has no poster above the title, so the peek draws none either. */
  imageUrl?: string | null
  imageAlt?: string
  className?: string
}

/**
 * A decorative, non-interactive "peek" preview shown on the adjacent Carousel slides in EventDetailWrapper. It mirrors the proportions
 * of `EventDetailSkeleton` (packages/ui/src/features/events/EventDetailSkeleton.tsx), the single source of truth for the event page's
 * loading shape (Story 11.25, PB1: chip row, title, tag tiles, organizer row, About card, information tiles, a schedule card, a sources
 * row), not a smaller or generic shape, so the active and peek slides don't visibly jump in size while swiping. Everything is a
 * skeleton placeholder, never real text, since this slide's full data is intentionally not fetched unless it becomes the current slide.
 * The poster is no longer on top of the page (it sits in the expanded Sources row), so the peek shows no image either.
 */
export const EventPreviewCard: React.FC<EventPreviewCardProps> = ({ className }) => {
  return (
    <div aria-hidden="true" className={cn("animate-pulse flex flex-col gap-6", className)}>
      <div className="flex flex-col gap-3">
        <div className="h-6 w-28 rounded-md bg-gray-200 dark:bg-gray-800" />
        <div className="h-8 w-3/4 rounded bg-gray-200 dark:bg-gray-800" />
        <div className="flex gap-2">
          <div className="h-6 w-20 rounded-md bg-gray-200 dark:bg-gray-800" />
          <div className="h-6 w-24 rounded-md bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>
      <div className="flex items-center gap-3 border-b pb-5">
        <div className="h-11 w-11 shrink-0 rounded-full bg-gray-200 dark:bg-gray-800" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="h-4 w-1/3 rounded bg-gray-200 dark:bg-gray-800" />
          <div className="h-3 w-1/4 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
        <div className="h-11 w-24 rounded-lg bg-gray-200 dark:bg-gray-800" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-24 w-full rounded-xl bg-gray-200 dark:bg-gray-800" />
      </div>
      <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
        <div className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <div className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="h-4 w-40 rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-28 w-full rounded-xl bg-gray-200 dark:bg-gray-800" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="h-4 w-24 rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-16 w-full rounded-xl bg-gray-200 dark:bg-gray-800" />
      </div>
    </div>
  )
}
