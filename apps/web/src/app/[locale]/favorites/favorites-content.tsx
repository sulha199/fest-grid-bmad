"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslations, useLocale } from "next-intl"
import { useInfiniteQuery, useQuery, InfiniteData, useQueryClient } from "@tanstack/react-query"
import {
  EventListView,
  useInfiniteScroll,
  EventDiscoveryPanel,
  DiscoveryTitleRow,
  DiscoveryEmptyState,
  PageContainer,
  AIFilterOverlay,
  BlockingLoader,
  formatLocalizedNearbyBadgeDistance,
  useListPaginationController,
  usePrefersReducedMotion,
} from "@festgrid/ui"
import { EventCategory, EventType, withoutHeldInputValues } from "@festgrid/shared-types"
import {
  EventQueryConditionInput,
  GetEventsDocument,
  GetEventsQuery,
  GetFavoritedEventIdsDocument,
  GetFavoritedEventIdsQuery,
  useToggleFavoriteMutation,
} from "@/generated/graphql"
import { toast } from "sonner"
import { graphqlClient } from "@/lib/graphql-client"
import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs"
import { usePostHog } from "@festgrid/analytics"
import { useRouter } from "@/i18n/navigation"
import { useSearchParams } from "next/navigation"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { buildEventsQueryCondition, EventFilterInput, NearbyFilterInput, DayOfWeek as DomainDayOfWeek } from "@festgrid/domain/events"
import type { FilterNode } from "@festgrid/domain/ai-event-filters"
import { useAIFilter } from "@/features/events/use-ai-filter"
import { useTemporalFilter } from "@/features/events/use-temporal-filter"
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone"
import { useNearbyFilter } from "../use-nearby-filter"
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping"
import { buildDummyDateCardLabel } from '@/features/events/dummy-date-card-label'
import { buildMonthDateCardLabels } from '@/features/events/month-date-card-label'

const PAGE_SIZE = 10

function buildEnumLabels(values: string[], translate: (key: string) => string) {
  return Object.fromEntries(
    values.map((value) => {
      try {
        return [value, translate(value)]
      } catch {
        return [value, value]
      }
    })
  )
}

function buildFavoritesQueryCondition(
  q: string,
  types: string[],
  categories: string[],
  filter?: EventFilterInput | null,
  nearby?: NearbyFilterInput,
  temporalFilter?: "TODAY" | "NEXT_7_DAYS" | null,
  expression?: FilterNode | null,
  timezone?: string | null
): EventQueryConditionInput {
  const dynamicQuery = (expression
    ? buildEventsQueryCondition({ expression, search: q, temporalFilter, timezone })
    : filter
      ? buildEventsQueryCondition({ filter: { ...filter, temporalFilter: temporalFilter ?? filter.temporalFilter }, timezone })
      : buildEventsQueryCondition({ search: q, types, categories, nearby, temporalFilter, timezone })) as
    | EventQueryConditionInput
    | undefined

  if (!dynamicQuery) {
    return {
      field: "isFavorited",
      operator: "eq",
      value: true,
    }
  }

  return {
    operator: "and",
    conditions: [
      {
        field: "isFavorited",
        operator: "eq",
        value: true,
      },
      dynamicQuery,
    ],
  }
}

export function FavoritesContent() {
  const t = useTranslations("FavoritesPage")
  const tCategory = useTranslations("EventCategory")
  const tType = useTranslations("EventType")
  const tDayOfWeek = useTranslations("DayOfWeek")
  const tFilterHub = useTranslations("FilterHub")
  const tNearby = useTranslations("NearbyFilter")
  const tEventCard = useTranslations("EventCard")
  const tHeader = useTranslations("DiscoveryHeader")
  const locale = useLocale()
  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""))
  const [types] = useQueryState("types", parseAsArrayOf(parseAsString).withDefault([]))
  const [categories] = useQueryState("categories", parseAsArrayOf(parseAsString).withDefault([]))
  const posthog = usePostHog()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { session, isLoading } = useAuthSession()
  const aiFilter = useAIFilter()
  const nearbyFilter = useNearbyFilter()
  const resolvedNearby = nearbyFilter.resolvedFilter
  const [unfavoritedIds, setUnfavoritedIds] = useState<Set<string>>(new Set())
  const { mutateAsync: toggleFavoriteAsync } = useToggleFavoriteMutation(graphqlClient)
  const queryClient = useQueryClient()

  const categoryLabels = useMemo(
    () => buildEnumLabels(Object.values(EventCategory), tCategory),
    [tCategory]
  )
  const typeLabels = useMemo(() => buildEnumLabels(Object.values(EventType), tType), [tType])
  // Story 1.3k Task 8 (AC9) — DayOfWeek i18n namespace, passed through to EventListView/EventCard
  // as `dayOfWeekLabels`.
  const dayOfWeekLabels = useMemo(
    () => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek),
    [tDayOfWeek]
  )

  const filterLabels = useMemo(
    () => ({
      typeLabel: tFilterHub("typeLabel"),
      categoryLabel: tFilterHub("categoryLabel"),
      clearLabel: tFilterHub("clearLabel"),
      allCategoriesLabel: tFilterHub("allCategoriesLabel"),
      locationDialogLabels: {
        caption: tFilterHub("locationCaption"),
        title: tFilterHub("locationDialogTitle"),
        allHint: tFilterHub("locationAllHint"),
        currentHint: tFilterHub("locationCurrentHint"),
        reset: tFilterHub("locationReset"),
        close: tFilterHub("locationClose"),
      },
      aiTriggerTooltip: tFilterHub("aiTriggerTooltip"),
      aiClearLabel: tFilterHub("aiClearLabel"),
      aiExpandLabel: tFilterHub("aiExpandLabel"),
      aiSummaryShowMoreLabel: tFilterHub("aiSummaryShowMoreLabel"),
      aiSummaryShowLessLabel: tFilterHub("aiSummaryShowLessLabel"),
      locationFilterLabels: {
        filterLabel: tNearby("filterLabel"),
        offOptionLabel: tNearby("offOptionLabel"),
        currentLocationOptionLabel: tNearby("currentLocationOptionLabel"),
        radiusLabel: tNearby("radiusLabel"),
        radiusUnit: (count: number) => tNearby("radiusUnit", { count }),
        detectingLocationLabel: tNearby("detectingLocationLabel"),
        permissionDeniedLabel: tNearby("permissionDeniedLabel"),
        unavailableLabel: tNearby("unavailableLabel"),
        locationsErrorLabel: tNearby("locationsErrorLabel"),
        noSavedLocationsHint: tNearby("noSavedLocationsHint"),
      },
    }),
    [tFilterHub, tNearby]
  )

  const typesOptions = useMemo(
    () =>
      withoutHeldInputValues(Object.values(EventType)).map((value) => ({
        value,
        label: typeLabels[value] || value,
      })),
    [typeLabels]
  )

  const categoriesOptions = useMemo(
    () =>
      withoutHeldInputValues(Object.values(EventCategory)).map((value) => ({
        value,
        label: categoryLabels[value] || value,
      })),
    [categoryLabels]
  )

  const { temporalFilter, panelProps: temporalFilterPanelProps } = useTemporalFilter()
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession()

  const prefersReducedMotion = usePrefersReducedMotion()
  const pagination = useListPaginationController({
    // Deliberately keyed on the same {q, types, categories, nearby, aiFilter} snapshot
    // idSnapshotData itself uses, NOT on frozenIds (a derived value) -- see Dev Notes
    // "Why the controller's filterKey deliberately excludes frozenIds (Favorites)".
    filterKey: { q, types, categories, nearby: resolvedNearby, aiFilter: aiFilter.activeFilter, expression: aiFilter.activeExpression, temporalFilter, timezone },
    initialCursor: 0,
    onReset: () => {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
      }
    },
  })

  // AC3/Task 3: the controller's resetToken is now the single source of truth for "a filter
  // change happened" -- replaces the previous previousSnapshotKeyRef/snapshotQueryKey-comparison
  // effect. A filter-driven reset finalizes any pending removal immediately (no blocking/
  // deferring the undo window), per the user's AskUserQuestion decision recorded in AC3.
  useEffect(() => {
    setUnfavoritedIds(new Set())
  }, [pagination.resetToken])

  const {
    data: idSnapshotData,
    status: idSnapshotStatus,
    error: idSnapshotError,
  } = useQuery<GetFavoritedEventIdsQuery, Error>({
    queryKey: ["favoriteIds", { q, types, categories, filter: aiFilter.activeFilter, expression: aiFilter.activeExpression, nearby: resolvedNearby, temporalFilter, timezone }],
    queryFn: async () => {
      return graphqlClient.request<GetFavoritedEventIdsQuery>(GetFavoritedEventIdsDocument, {
        // Built per request, not memoized: `now` and `today` must be the clock of the fetch.
        query: buildFavoritesQueryCondition(q, types, categories, aiFilter.activeFilter ?? undefined, resolvedNearby, temporalFilter, aiFilter.activeExpression ?? undefined, timezone),
        timezone,
      })
    },
    enabled: !!session && !isLoading && timezoneSettled,
    gcTime: 0,
  })

  const frozenIds = useMemo(
    () => idSnapshotData?.events.items.map((item) => item.id) ?? [],
    [idSnapshotData]
  )

  const reportedSnapshotRef = useRef<string>("")
  useEffect(() => {
    if (idSnapshotStatus !== "success") {
      return
    }

    const token = frozenIds.join(",")
    if (reportedSnapshotRef.current === token) {
      return
    }
    reportedSnapshotRef.current = token

    posthog.capture("favorites_page_viewed", {
      favoritedCount: idSnapshotData?.events.totalCount ?? frozenIds.length,
    })
  }, [idSnapshotStatus, frozenIds, idSnapshotData, posthog])

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    status,
    error,
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ["favoriteEvents", { ids: frozenIds, q, types, categories, filter: aiFilter.activeFilter, expression: aiFilter.activeExpression, nearby: resolvedNearby, temporalFilter, timezone }, pagination.resetToken],
    queryFn: async ({ pageParam }) => {
      const start = pageParam as number
      const batchIds = frozenIds.slice(start, start + PAGE_SIZE)

      if (batchIds.length === 0) {
        return {
          events: {
            items: [],
            hasMore: false,
            totalCount: frozenIds.length,
          },
        } as GetEventsQuery
      }

      const conditions: EventQueryConditionInput[] = [{
        field: "id",
        operator: "in",
        value: batchIds,
      }]

      const filterCondition = (aiFilter.activeExpression
        ? buildEventsQueryCondition({ expression: aiFilter.activeExpression, search: q, temporalFilter, timezone })
        : aiFilter.activeFilter
          ? buildEventsQueryCondition({ filter: { ...aiFilter.activeFilter, temporalFilter: temporalFilter ?? aiFilter.activeFilter.temporalFilter }, timezone })
          : buildEventsQueryCondition({ search: q, types, categories, nearby: resolvedNearby, temporalFilter, timezone })) as
        | EventQueryConditionInput
        | undefined

      if (filterCondition) {
        conditions.push(filterCondition)
      }

      const response = await graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: batchIds.length,
        offset: 0,
        query: {
          operator: "and",
          conditions,
        },
        timezone,
      })

      const orderMap = new Map(batchIds.map((id, index) => [id, index]))
      const orderedItems = [...response.events.items].sort((a, b) => {
        const aIndex = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER
        const bIndex = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER
        return aIndex - bIndex
      })

      return {
        events: {
          ...response.events,
          items: orderedItems,
          hasMore: start + PAGE_SIZE < frozenIds.length,
          totalCount: frozenIds.length,
        },
      }
    },
    initialPageParam: 0,
    // Story 1.3j (AC6, FIND-028) — cut refetch volume on remount/window-refocus without
    // materially staling Favorites data. (The separate `GetFavoritedEventIdsQuery` hook above
    // does not call GetEventsDocument, so it is intentionally left untouched.)
    staleTime: 30_000,
    getNextPageParam: (_lastPage, allPages) => {
      const nextOffset = allPages.length * PAGE_SIZE
      return nextOffset < frozenIds.length ? nextOffset : undefined
    },
    enabled: !!session && !isLoading && idSnapshotStatus === "success" && frozenIds.length > 0,
  })

  type EventItem = GetEventsQuery["events"]["items"][number]
  // Story 1.3k Task 9 — map each schedule's GraphQL-typed `applicableDaysOfWeek` to the domain
  // enum (AD-19 Rule 2/3), consumed by `EventListView`'s repeat badge.
  const events = ((data?.pages || []).flatMap((page: GetEventsQuery) => page.events.items) ?? []).map(
    (event: EventItem) => ({
      ...event,
      schedules: (event.schedules ?? []).map((schedule) => ({
        ...schedule,
        applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule.applicableDaysOfWeek),
      })),
    })
  )

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    progressKey: events.length,
  })

  const handleSearchSubmit = useMemo(
    () => (searchQuery: string) => {
      setQ(searchQuery || "")
    },
    [setQ]
  )

  if (!session) {
    return null
  }

  const listStatus =
    isLoading ||
    idSnapshotStatus === "pending" ||
    (idSnapshotStatus === "success" && frozenIds.length > 0 && status === "pending")
      ? "loading"
      : idSnapshotStatus === "error" || (frozenIds.length > 0 && status === "error")
      ? "error"
      : "success"

  // The title row's pill and summary (owner prototype, frame `grid-favorit-tab`): how many favorites match, and how many filters narrow them.
  const matchingCount = idSnapshotStatus === "success" ? idSnapshotData?.events.totalCount : undefined
  const activeFilterCount =
    (q.trim() ? 1 : 0) +
    (types.length > 0 ? 1 : 0) +
    (categories.length > 0 ? 1 : 0) +
    (temporalFilter ? 1 : 0) +
    (resolvedNearby ? 1 : 0) +
    (aiFilter.activeFilter || aiFilter.activeExpression ? 1 : 0)

  return (
    <PageContainer>
      <EventDiscoveryPanel
        {...temporalFilterPanelProps}
        pageHeading={
          <DiscoveryTitleRow
            title={t("title")}
            count={matchingCount}
            countLabel={matchingCount === undefined ? undefined : t("eventCount", { count: matchingCount })}
            summary={activeFilterCount > 0 ? t("activeFilters", { count: activeFilterCount }) : t("savedEvents")}
          />
        }
        query={q}
        onSearchSubmit={handleSearchSubmit}
        searchPlaceholder={t("searchPlaceholder")}
        searchClearLabel={t("searchClearLabel")}
        showFiltersLabel={t("showFiltersLabel")}
        headerLabels={{
          filterBarSummary: tHeader("filterBarSummary"),
          columnsSwitchToOne: tHeader("columnsSwitchToOne"),
          columnsSwitchToTwo: tHeader("columnsSwitchToTwo"),
          columnsToastOne: tHeader("columnsToastOne"),
          columnsToastTwo: tHeader("columnsToastTwo"),
          resetFilters: tHeader("resetFilters"),
          activeFilters: (count: number) => tHeader("activeFilters", { count }),
        }}
        filterLabels={filterLabels}
        types={typesOptions}
        categories={categoriesOptions}
        isAuthenticated={nearbyFilter.isAuthenticated}
        isLoadingLocations={nearbyFilter.isLoadingLocations}
        locationsError={nearbyFilter.locationsError}
        savedLocations={nearbyFilter.savedLocations}
        selectedValue={nearbyFilter.selectedValue}
        radiusKm={nearbyFilter.radiusKm}
        isCapturingCurrentLocation={nearbyFilter.isCapturingCurrentLocation}
        currentLocationError={nearbyFilter.currentLocationError}
        onSelectLocation={nearbyFilter.onSelectLocation}
        onRadiusChange={nearbyFilter.onRadiusChange}
        isSelectedLocationPending={nearbyFilter.isActiveFilterCoordPending}
        showAITrigger={aiFilter.filterHubProps.showAITrigger}
        onAITriggerClick={aiFilter.filterHubProps.onAITriggerClick}
        aiFilterSummary={aiFilter.filterHubProps.aiFilterSummary}
        aiCaveatsText={aiFilter.filterHubProps.aiCaveatsText}
        onAIClear={aiFilter.filterHubProps.onAIClear}
        onAIExpand={aiFilter.filterHubProps.onAIExpand}
        aiComingSoon={aiFilter.filterHubProps.aiComingSoon}
        views={[
          {
            id: "card",
            label: "Card View",
            content: (
                <EventListView
                  status={listStatus}
                  viewerTimezone={timezone}
                events={events}
                errorMessage={t("errorState")}
                errorDetail={idSnapshotError?.message || error?.message || "Unknown error"}
                emptyState={
                  <DiscoveryEmptyState
                    title={t("emptyTitle")}
                    message={activeFilterCount > 0 ? t("emptyHint") : t("emptyState")}
                    resetLabel={t("emptyReset")}
                  />
                }
                cardLabels={{
                  // Deliberately NOT tEventCard("favoriteToggle")'s generic "Toggle favorite" --
                  // every card on this page is by definition already favorited, so this page's
                  // own "Remove from Favorites" ("Hapus dari Favorit") is the more accurate,
                  // actionable label, especially for screen-reader users. User-directed exception
                  // to Story 1.i1o's otherwise-uniform wording (2026-09-27).
                  favoriteToggle: t("favoriteButtonLabel"),
                  priceFrom: t("priceFrom"),
                  categoryLabels,
                  typeLabels,
                  dayOfWeekLabels,
                  tillLabel: tEventCard("tillLabel"),
                  statusEnded: tEventCard("statusEnded"),
                  statusHappeningNow: tEventCard("statusHappeningNow"),
                  statusEndsToday: tEventCard("statusEndsToday"),
                  statusEndsAt: tEventCard.raw("statusEndsAt"),
                  statusInHours: tEventCard.raw("statusInHours"),
                  statusInDays: tEventCard.raw("statusInDays"),
                  statusUpcoming: tEventCard("statusUpcoming"),
                  dummyDateLabel: buildDummyDateCardLabel(tEventCard),
                  ...buildMonthDateCardLabels(tEventCard),
                  tomorrow: tEventCard("tomorrow"),
                  nearbyBadge: (distanceKm: number) => formatLocalizedNearbyBadgeDistance(locale, distanceKm),
                }}
                getCardProps={(event) => {
                  const isOptimisticallyUnfavorited = unfavoritedIds.has(event.id)
                  const isCardFavorited = event.isFavorited && !isOptimisticallyUnfavorited
                  const isCardGreyedOut = !event.isFavorited || isOptimisticallyUnfavorited
                  const displayFavoriteCount = Math.max(
                    0,
                    (event.favoriteCount ?? 0) +
                      (isCardFavorited === event.isFavorited ? 0 : isCardFavorited ? 1 : -1)
                  )

                  const handleToggle = async (forceFavorited?: boolean) => {
                    const targetFavorited = forceFavorited !== undefined ? forceFavorited : isOptimisticallyUnfavorited

                    // Optimistic update
                    setUnfavoritedIds((prev) => {
                      const next = new Set(prev)
                      if (targetFavorited) {
                        next.delete(event.id)
                      } else {
                        next.add(event.id)
                      }
                      return next
                    })

                    try {
                      const mutation = await toggleFavoriteAsync({ eventId: event.id })
                      const isFavoritedOnServer = mutation.toggleFavorite.isFavorited
                      
                      posthog.capture(isFavoritedOnServer ? "event_favorited" : "event_unfavorited", {
                        eventId: event.id,
                        eventName: event.eventName,
                      })

                      // Align state with server
                      setUnfavoritedIds((prev) => {
                        const next = new Set(prev)
                        if (isFavoritedOnServer) {
                          next.delete(event.id)
                        } else {
                          next.add(event.id)
                        }
                        return next
                      })

                      // Adjust favoriteCount in cache using server's confirmed result
                      queryClient.setQueriesData({ queryKey: ["favoriteEvents"] }, (old: any) => {
                        if (!old) return old
                        return {
                          ...old,
                          pages: old.pages.map((page: any) => ({
                            ...page,
                            events: {
                              ...page.events,
                              items: page.events.items.map((item: any) =>
                                item.id === event.id
                                  ? {
                                      ...item,
                                      isFavorited: isFavoritedOnServer,
                                      favoriteCount: Math.max(0, (item.favoriteCount ?? 0) + (isFavoritedOnServer ? 1 : -1))
                                    }
                                  : item
                              ),
                            },
                          })),
                        }
                      })

                      if (!isFavoritedOnServer) {
                        toast(t("pendingRemovalToastMessage"), {
                          action: {
                            label: t("undoLabel"),
                            onClick: () => {
                              // Trigger re-favorite (force favorited)
                              handleToggle(true)
                            },
                          },
                        })
                      }
                    } catch (err) {
                      console.error("handleToggle caught error:", err)
                      // Rollback on error
                      setUnfavoritedIds((prev) => {
                        const next = new Set(prev)
                        if (targetFavorited) {
                          next.add(event.id)
                        } else {
                          next.delete(event.id)
                        }
                        return next
                      })
                      toast.error("Failed to update favorite status")
                    }
                  }

                  return {
                    isGreyedOut: isCardGreyedOut,
                    isFavorited: isCardFavorited,
                    favoriteCount: displayFavoriteCount,
                    pendingRemoval: isOptimisticallyUnfavorited,
                    onFavoriteToggle: () => {
                      if (isOptimisticallyUnfavorited) {
                        handleToggle(true)
                      } else {
                        handleToggle()
                      }
                    },
                    onClick: () => {
                      const params = new URLSearchParams(searchParams.toString())
                      params.set("fromList", "favorites")
                      params.set("favoriteIds", frozenIds.join(","))
                      router.push(`/events/${event.slug}?${params.toString()}`)
                    },
                  }
                }}
                sentinelRef={sentinelRef}
                isFetchingNextPage={isFetchingNextPage}
                hasNextPage={hasNextPage}
                loadingMoreLabel={t("loadingMore")}
                endOfListLabel={t("endOfList")}
              />
            )
          }
        ]}
      />

      <AIFilterOverlay {...aiFilter.overlayProps} />
      <BlockingLoader active={aiFilter.isLoading} />
    </PageContainer>
  )
}