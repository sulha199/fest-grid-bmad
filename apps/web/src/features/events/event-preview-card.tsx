"use client"

import React, { useState } from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"

interface EventPreviewCardProps {
  imageUrl?: string | null
  imageAlt: string
  className?: string
}

/**
 * A decorative, non-interactive "peek" preview shown on the adjacent Carousel
 * slides in EventDetailWrapper. Only the image is real (already loaded via the
 * list-navigation hook's target item, no extra fetch); everything else mirrors
 * EventDetailView's own `loading`-skeleton proportions (packages/ui/src/features/
 * events/EventDetailView.tsx) — not a smaller/generic shape — so the active and
 * peek slides don't visibly jump in size while swiping. Title/tags/schedules are
 * always skeleton placeholders, never real text, since this slide's full data is
 * intentionally not fetched unless/until it becomes the current slide.
 */
export const EventPreviewCard: React.FC<EventPreviewCardProps> = ({ imageUrl, imageAlt, className }) => {
  const [imgError, setImgError] = useState(false)

  return (
    <div aria-hidden="true" className={cn("animate-pulse flex flex-col gap-6", className)}>
      {/* No header-controls spacer: the More actions button that made EventDetailView's first row 40 px high moved to the page's top
          header row (Story 12.5 layout fix L8), so the populated slide no longer reserves that row; the organizer card that still
          sits there is not mirrored here (its height is proven in a browser only with the page body of Story 11.25). */}
      {/* Intentionally keeps a fixed aspect-video shape as a reasonable skeleton estimate
          (since the real image's actual aspect ratio isn't known until it loads),
          capped at max-h-[70vh] to match the real component's outer bound. */}
      <div className="relative w-full aspect-video max-h-[70vh] rounded-xl overflow-hidden bg-gray-200 dark:bg-gray-800 flex items-center justify-center">
        {!imgError && imageUrl && (
          // unoptimized: imageUrl is a hotlinked scraped-platform CDN URL whose host can't be
          // statically enumerated (see next.config.js's img-src CSP comment) -- Next's image
          // optimizer rejects unconfigured remote hosts, so this bypasses the optimizer/allowlist
          // entirely while still getting next/image's native lazy-loading. FIND-031.
          <Image
            src={imageUrl}
            alt={imageAlt}
            fill
            unoptimized
            onError={() => setImgError(true)}
            className="object-contain"
          />
        )}
      </div>
      <div className="flex flex-col gap-4">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-3/4" />
        <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-1/2" />
      </div>
      <div className="flex gap-2">
        <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-20" />
        <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-24" />
      </div>
      <div className="h-24 bg-gray-200 dark:bg-gray-800 rounded w-full" />
    </div>
  )
}
