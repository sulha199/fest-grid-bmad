"use client"

import { useEffect, useMemo } from "react"
import { useQueryState, parseAsString } from "nuqs"
import { useTranslations } from "next-intl"
import { usePostHog } from "@festgrid/analytics"

export type TemporalFilterValue = "TODAY" | "NEXT_7_DAYS"

function toTemporalFilterValue(raw: string | null): TemporalFilterValue | null {
  return raw === "TODAY" || raw === "NEXT_7_DAYS" ? raw : null
}

/**
 * Shared time-dropdown wiring (Anytime / Next 7 days / Today) for every event list that renders
 * `EventDiscoveryPanel` -- home, feed, favorites and the account page (URL state `?temporal=`,
 * null = Anytime; labels from the `DiscoveryPage` namespace). Spread `panelProps` onto the panel
 * and feed `temporalFilter` into the page's own query condition / query key / pagination `filterKey`.
 *
 * Legacy links: `?temporal=UPCOMING` (the removed option) or any other unknown value opens as
 * Anytime and the key is dropped from the URL with `history: 'replace'`, so Back leaves the page
 * instead of returning to the old value. That rewrite is not a user change: no analytics event.
 */
export function useTemporalFilter() {
  const t = useTranslations("DiscoveryPage")
  const posthog = usePostHog()
  const [rawTemporal, setRawTemporal] = useQueryState("temporal", parseAsString)
  const temporalFilter = toTemporalFilterValue(rawTemporal)

  useEffect(() => {
    if (rawTemporal !== null && temporalFilter === null) {
      setRawTemporal(null, { history: "replace" })
    }
  }, [rawTemporal, temporalFilter, setRawTemporal])

  const onTemporalFilterChange = useMemo(
    () => (value: TemporalFilterValue | null) => {
      // A user's own choice adds a history entry (Back undoes it); only the legacy-link rewrite replaces.
      setRawTemporal(value)
      posthog.capture("temporal_filter_changed", { value: value ?? "ALL" })
    },
    [setRawTemporal, posthog]
  )

  const temporalFilterLabels = useMemo(
    () => ({
      anytime: t("temporalFilterAnytimeLabel"),
      next7Days: t("temporalFilterNext7DaysLabel"),
      today: t("temporalFilterTodayLabel"),
      groupLabel: t("temporalFilterGroupLabel"),
      caption: t("temporalFilterCaption"),
    }),
    [t]
  )

  return {
    temporalFilter,
    panelProps: { temporalFilter, onTemporalFilterChange, temporalFilterLabels },
  }
}
