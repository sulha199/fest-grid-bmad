"use client"

import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs"
import { DiscoveryList } from "@/generated/graphql"
import { useViewerToday, resolveTemporalUrlValue, type TemporalFilterValue } from "@/features/events/use-temporal-filter"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useViewerLocationStore } from "@/lib/state/viewer-location-store"
import { isNearbyFilterActive } from "@/features/events/nearby-filter-active"

/**
 * The time choice (`null` = Any) as the Discovery bucket it reads (Story 15.7 AC 3; Story 18.2 AC 10), never by an implicit cast. Only Any
 * and Today read a bucket; Tomorrow, Weekend and a date are not buckets (the page shows the date-ordered list, see `isDiscoveryList`).
 * The server still builds the Next 7 days bucket for older clients, but no web value asks for it.
 */
export function discoveryListForTemporalFilter(temporalFilter: TemporalFilterValue | null): DiscoveryList {
  return temporalFilter === "TODAY" ? DiscoveryList.Today : DiscoveryList.Anytime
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
  /**
   * The raw `temporal` URL value. Only TODAY reads a bucket; TOMORROW, WEEKEND and a well-formed date take the filtered list; anything else
   * (including NEXT_7_DAYS) is Any. `todayISO` and `settled` decide whether a date is still valid, as the time hook does.
   */
  temporal: string | null
  todayISO: string
  settled: boolean
}

/**
 * True only with no search text, no type, no category, no location filter, no AI filter and no Tomorrow, Weekend or date choice; Any and Today are allowed and choose the
 * list. Reads known URL keys only (never "any key": the query string is a shared namespace, see `frontend-ui.md` "Explicit Query
 * Parameter Validation").
 */
export function resolveDiscoveryListMode(inputs: DiscoveryModeInputs): { isDiscoveryList: boolean; list: DiscoveryList } {
  const temporal = resolveTemporalUrlValue(inputs.temporal, inputs.todayISO, inputs.settled).value
  const isDiscoveryList =
    (temporal === null || temporal === "TODAY") &&
    inputs.q.trim() === "" &&
    inputs.types.length === 0 &&
    inputs.categories.length === 0 &&
    !inputs.locationFilterActive &&
    !inputs.aiFilter &&
    !inputs.aiExpression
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
  const { todayISO, settled } = useViewerToday()
  const { session } = useAuthSession()
  const hasCoordinate = useViewerLocationStore((state) => state.coordinate !== null)
  const locationFilterActive = isNearbyFilterActive({ signedIn: !!session, nearby, hasCoordinate })
  return resolveDiscoveryListMode({ q, types, categories, locationFilterActive, aiFilter, aiExpression, temporal, todayISO, settled })
}
