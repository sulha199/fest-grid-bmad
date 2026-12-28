"use client"

import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs"
import { DiscoveryList } from "@/generated/graphql"
import type { TemporalFilterValue } from "@/features/events/use-temporal-filter"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useViewerLocationStore } from "@/lib/state/viewer-location-store"
import { isNearbyFilterActive } from "@/features/events/nearby-filter-active"

/** The temporal filter (`null` = Anytime) as the Discovery list it reads (Story 15.7 AC 3), never by an implicit cast. */
export function discoveryListForTemporalFilter(temporalFilter: TemporalFilterValue | null): DiscoveryList {
  switch (temporalFilter) {
    case "TODAY":
      return DiscoveryList.Today
    case "NEXT_7_DAYS":
      return DiscoveryList.Next_7Days
    default:
      return DiscoveryList.Anytime
  }
}

export interface DiscoveryModeInputs {
  q: string
  types: readonly string[]
  categories: readonly string[]
  /**
   * Whether a location filter is active: `isNearbyFilterActive`, the same predicate `resolvedFilter` of `use-nearby-filter.ts` uses for the
   * `['events']` query, so the mode and the real filter cannot disagree (`off`, a signed-out visitor, `current` with no coordinate: none).
   */
  locationFilterActive: boolean
  aiFilter: string | null
  aiExpression: string | null
  /** The raw `temporal` URL value; anything but TODAY and NEXT_7_DAYS is Anytime. */
  temporal: string | null
}

/**
 * True only with no search text, no type, no category, no location filter and no AI filter; the time filter is allowed and chooses the
 * list. Reads known URL keys only (never "any key": the query string is a shared namespace, see `frontend-ui.md` "Explicit Query
 * Parameter Validation").
 */
export function resolveDiscoveryListMode(inputs: DiscoveryModeInputs): { isDiscoveryList: boolean; list: DiscoveryList } {
  const isDiscoveryList =
    inputs.q.trim() === "" &&
    inputs.types.length === 0 &&
    inputs.categories.length === 0 &&
    !inputs.locationFilterActive &&
    !inputs.aiFilter &&
    !inputs.aiExpression
  const temporal: TemporalFilterValue | null =
    inputs.temporal === "TODAY" || inputs.temporal === "NEXT_7_DAYS" ? inputs.temporal : null
  return { isDiscoveryList, list: discoveryListForTemporalFilter(temporal) }
}

/** Story 15.7 AC 4 (contracts 4.1): decides the page's data source, the card menu (15.8), the refresh and the next batch (15.9). */
export function useDiscoveryListMode(): { isDiscoveryList: boolean; list: DiscoveryList } {
  const [q] = useQueryState("q", parseAsString.withDefault(""))
  const [types] = useQueryState("types", parseAsArrayOf(parseAsString).withDefault([]))
  const [categories] = useQueryState("categories", parseAsArrayOf(parseAsString).withDefault([]))
  const [nearby] = useQueryState("nearby", parseAsString)
  const [aiFilter] = useQueryState("ai_filter", parseAsString)
  const [aiExpression] = useQueryState("ai_expression", parseAsString)
  const [temporal] = useQueryState("temporal", parseAsString)
  const { session } = useAuthSession()
  const hasCoordinate = useViewerLocationStore((state) => state.coordinate !== null)
  const locationFilterActive = isNearbyFilterActive({ signedIn: !!session, nearby, hasCoordinate })
  return resolveDiscoveryListMode({ q, types, categories, locationFilterActive, aiFilter, aiExpression, temporal })
}
