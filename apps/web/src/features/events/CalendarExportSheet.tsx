"use client"

import React from "react"
import { ResponsiveSheet, buttonVariants } from "@festgrid/ui"
import { buildCalendarFileName } from "@festgrid/domain/events"
import type { CalendarPlatform } from "@/lib/calendar/detectCalendarPlatform"
import { cn } from "@/lib/utils"

export type CalendarExportTarget = "apple" | "google" | "outlook" | "file"

/** The choices per device, the first one is the primary button. */
const TARGETS: Record<CalendarPlatform, CalendarExportTarget[]> = {
  ios: ["apple", "google"],
  android: ["google", "file"],
  desktop: ["google", "outlook", "file"],
}

export interface CalendarExportSheetLabels {
  title: string
  hints: Record<CalendarPlatform, string>
  options: Record<CalendarExportTarget, string>
  allApple: string
  allFile: string
  close: string
  opensNewTab: string
  stages: Partial<Record<string, string>>
}

export interface CalendarExportSheetSchedule {
  id: string
  /** What the row is called on screen. */
  heading: string
  dateText: string
  /** The schedule's own title and stage, for the file name. */
  title?: string | null
  stage?: string | null
}

export interface CalendarExportSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  platform: CalendarPlatform
  eventId: string
  eventSlug: string
  locale: string
  schedules: CalendarExportSheetSchedule[]
  labels: CalendarExportSheetLabels
  onSelect: (target: CalendarExportTarget, scheduleIds: string[]) => void
}

/**
 * Where to put the added schedules. Every link is a first-party `/api/calendar/*` route: the route reads the event and builds the
 * entry, so no destination is assembled in the page.
 */
export function CalendarExportSheet({ open, onOpenChange, onCloseAutoFocus, platform, eventId, eventSlug, locale, schedules, labels, onSelect }: CalendarExportSheetProps) {
  const query = (scheduleIds: string[]) => {
    const params = new URLSearchParams({ eventId })
    scheduleIds.forEach((id) => params.append("scheduleId", id))
    params.set("locale", locale)
    return params.toString()
  }
  const fileName = (rows: CalendarExportSheetSchedule[]) => buildCalendarFileName(eventSlug, rows, labels.stages)
  const className = (primary: boolean) => cn(buttonVariants({ variant: primary ? "default" : "outline" }), "min-h-11 whitespace-normal text-center")

  // Each anchor is written out with its own literal address: the outbound-link ratchet reads them.
  const link = (target: CalendarExportTarget, rows: CalendarExportSheetSchedule[], text: string, primary: boolean, spoken: string) => {
    const ids = rows.map((row) => row.id)
    const select = () => onSelect(target, ids)
    switch (target) {
      case "apple":
        // Same tab and no `download`: Safari shows its calendar sheet over this page.
        return (
          <a key={target} href={`/api/calendar/ics/${fileName(rows)}?${query(ids)}&open=1`} aria-label={spoken} onClick={select} className={className(primary)}>
            {text}
          </a>
        )
      case "file":
        return (
          <a key={target} href={`/api/calendar/ics/${fileName(rows)}?${query(ids)}`} download={fileName(rows)} aria-label={spoken} onClick={select} className={className(primary)}>
            {text}
          </a>
        )
      case "google":
        return (
          <a key={target} href={`/api/calendar/google?${query(ids)}`} target="_blank" rel="noopener noreferrer" aria-label={`${spoken}, ${labels.opensNewTab}`} onClick={select} className={className(primary)}>
            {text}
          </a>
        )
      case "outlook":
        return (
          <a key={target} href={`/api/calendar/outlook?${query(ids)}`} target="_blank" rel="noopener noreferrer" aria-label={`${spoken}, ${labels.opensNewTab}`} onClick={select} className={className(primary)}>
            {text}
          </a>
        )
    }
  }

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus} title={labels.title} description={labels.hints[platform]} closeLabel={labels.close}>
      {/* The sheet scrolls and pads its own body. */}
      <div className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground" aria-hidden="true">
          {labels.hints[platform]}
        </p>
        <ul className="flex flex-col gap-3">
          {schedules.map((schedule) => (
            <li key={schedule.id} className="flex flex-col gap-2 rounded-lg border-2 border-ink p-3">
              <p className="break-words text-sm font-bold">{schedule.heading}</p>
              <p className="text-xs text-muted-foreground">{schedule.dateText}</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {TARGETS[platform].map((target, index) =>
                  // The visible words come first in the spoken name (WCAG 2.5.3), then the schedule they are for.
                  link(target, [schedule], labels.options[target], index === 0, `${labels.options[target]}: ${schedule.heading}`),
                )}
              </div>
            </li>
          ))}
        </ul>
        {schedules.length > 1 &&
          (platform === "ios"
            ? link("apple", schedules, labels.allApple, false, labels.allApple)
            : link("file", schedules, labels.allFile, false, labels.allFile))}
      </div>
    </ResponsiveSheet>
  )
}
