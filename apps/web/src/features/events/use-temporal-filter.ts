"use client"

import { useEffect, useMemo } from "react"
import { useQueryState, parseAsString } from "nuqs"
import { useTranslations } from "next-intl"
import { usePostHog } from "@festgrid/analytics"
import { isCalendarDate, parseHeaderTime, resolveTodayISO, type HeaderTimeValue } from "@festgrid/domain/events"
import { useViewerTimezoneState } from "./use-viewer-timezone"

/** The committed time choice of an event list header; `null` = Any (Story 18.2, AD-78). A date is `yyyy-mm-dd`. */
export type TemporalFilterValue = HeaderTimeValue

/**
 * Reads the `?temporal=` value (pure, so the list mode reads it the same way the hook does). `value` is the choice to use now, `drop`
 * says the key must leave the URL. While the viewer's stored zone is still loading (`settled` false) a well-formed date is kept as it is:
 * the browser zone could call today's date "past" (decision 5); any other unknown value (and `NEXT_7_DAYS`) is dropped at once.
 */
export function resolveTemporalUrlValue(
  raw: string | null,
  todayISO: string,
  settled: boolean
): { value: TemporalFilterValue | null; drop: boolean } {
  if (raw === null) return { value: null, drop: false }
  const parsed = parseHeaderTime(raw, todayISO)
  if (parsed !== null) return { value: parsed, drop: false }
  if (!settled && isCalendarDate(raw)) return { value: raw, drop: false }
  return { value: null, drop: true }
}

/** The analytics value of a choice: never the picked date. */
function analyticsValue(value: TemporalFilterValue | null): string {
  if (value === null) return "ALL"
  return value === "TODAY" || value === "TOMORROW" || value === "WEEKEND" ? value : "DATE"
}

/** The viewer's today (`yyyy-mm-dd`, counted in the viewer's zone, FR140) and whether that zone is settled yet. */
export function useViewerToday(): { todayISO: string; settled: boolean } {
  const { timezone, settled } = useViewerTimezoneState()
  return { todayISO: resolveTodayISO(new Date(), timezone), settled }
}

/**
 * Shared time-choice wiring (Any / Today / Tomorrow / Weekend / Date) for every event list that renders `EventDiscoveryPanel` -- home,
 * feed, favorites and the account page (URL state `?temporal=`, null = Any; labels from the `DiscoveryPage` namespace). Spread
 * `panelProps` onto the panel and feed `temporalFilter` (as `headerTime`) into the page's own query condition / query key / pagination
 * `filterKey`. The days are the viewer's (FR140).
 *
 * Legacy and bad links: `?temporal=NEXT_7_DAYS` (the removed choice), `UPCOMING`, an impossible or past date or any other unknown value
 * opens as Any and the key is dropped from the URL with `history: 'replace'`, so Back leaves the page instead of returning to the old
 * value. That rewrite is not a user change: no analytics event, and it moves neither focus nor scroll.
 */
export function useTemporalFilter() {
  const t = useTranslations("DiscoveryPage")
  const posthog = usePostHog()
  const [rawTemporal, setRawTemporal] = useQueryState("temporal", parseAsString)
  const { todayISO, settled } = useViewerToday()
  const { value: temporalFilter, drop } = resolveTemporalUrlValue(rawTemporal, todayISO, settled)

  useEffect(() => {
    if (drop) setRawTemporal(null, { history: "replace" })
  }, [drop, setRawTemporal])

  const onTemporalFilterChange = useMemo(
    () => (value: TemporalFilterValue | null) => {
      // A user's own choice adds a history entry (Back undoes it); only the bad-link rewrite replaces.
      setRawTemporal(value)
      posthog.capture("temporal_filter_changed", { value: analyticsValue(value) })
    },
    [setRawTemporal, posthog]
  )

  const temporalFilterLabels = useMemo(
    () => ({
      anytime: t("temporalFilterAnytimeLabel"),
      today: t("temporalFilterTodayLabel"),
      tomorrow: t("temporalFilterTomorrowLabel"),
      weekend: t("temporalFilterWeekendLabel"),
      date: t("temporalFilterDateLabel"),
      dateInputLabel: t("temporalFilterDateInputLabel"),
      pastDateNotice: t("temporalFilterPastDateNotice"),
      groupLabel: t("temporalFilterGroupLabel"),
      caption: t("temporalFilterCaption"),
    }),
    [t]
  )

  return {
    temporalFilter,
    panelProps: { temporalFilter, onTemporalFilterChange, temporalFilterLabels, temporalTodayISO: todayISO },
  }
}
