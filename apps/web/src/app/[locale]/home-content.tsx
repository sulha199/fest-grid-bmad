"use client"

import { useCallback, useMemo, useState, useEffect } from "react"
import { useTranslations, useLocale } from "next-intl"
import { useInfiniteQuery, InfiniteData, useQueryClient } from "@tanstack/react-query"
import { DiscoveryTitleRow, DiscoveryEmptyState, EventListView, useInfiniteScroll, EventDiscoveryPanel, PageContainer, AIFilterOverlay, BlockingLoader, useListPaginationController, usePrefersReducedMotion, formatLocalizedNearbyBadgeDistance, EventActionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS, PullToRefreshIndicator, usePullToRefresh, isOverlayOpenOrTouched } from "@festgrid/ui"
import { EventCategory, EventType, withoutHeldInputValues } from "@festgrid/shared-types"
import { applyOptimisticFavorite, confirmFavorite, rollbackFavorite } from "@/features/discovery/favorite-cache"
import { GetEventsDocument, GetEventsQuery, EventQueryConditionInput, useToggleFavoriteMutation } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useTemporalFilter } from "@/features/events/use-temporal-filter"
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone"
import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs"
import { usePostHog } from "@festgrid/analytics"
import { toast } from "sonner"
import { useRouter } from "@/i18n/navigation"
import { useDiscoveryEvents, asEventListItems } from "@/features/discovery/use-discovery-events"
import { useDiscoveryListMode } from "@/features/discovery/use-discovery-list-mode"
import { DiscoveryImpressionCard } from "@/features/discovery/DiscoveryImpressionCard"
import { useNotInterested } from "@/features/discovery/use-not-interested"
import { findDismissedCardSlot, findOpenMenuCard, focusAfterDismiss } from "@/features/discovery/focus-after-dismiss"
import { discoveryCardAnalytics } from "@/features/discovery/discovery-card-analytics"
import { useSearchParams } from "next/navigation"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { CalendarDays, LayoutGrid } from "lucide-react"
import { buildEventsQueryCondition } from "@festgrid/domain/events"
import { CalendarView } from "@/features/events/CalendarView"
import { useLoginPrompt } from "@/components/providers/login-prompt-provider"
import { useNearbyFilter } from "./use-nearby-filter"
import { useAIFilter } from "@/features/events/use-ai-filter"
import { computeDistanceKm } from "@festgrid/domain/geolocation"
import { selectCardDisplaySchedule } from "@festgrid/domain/events"
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping"
import { DayOfWeek as DomainDayOfWeek } from "@festgrid/domain/events"
import { buildDummyDateCardLabel } from '@/features/events/dummy-date-card-label'
import { buildMonthDateCardLabels } from '@/features/events/month-date-card-label'

// Falls back to the raw enum value if a translation key is missing, so a
// locale file drifting out of sync with the enum degrades gracefully instead
// of throwing on every render.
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

const DEFAULT_NEARBY_BADGE_THRESHOLD_KM = 8

/**
 * Story 1.i1f review finding 7 — the previous
 * `Number(process.env.NEXT_PUBLIC_NEARBY_BADGE_DISTANCE_KM) || 8` silently
 * discarded an intentionally-configured `0` (falsy) and passed `NaN`/negative
 * values straight through into the badge gate. Parse explicitly instead:
 * absent, blank, non-numeric, non-finite or negative falls back to the default;
 * `0` is honoured as a real (if strict) override.
 */
export function parseNearbyBadgeThreshold(raw: string | undefined): number {
  if (raw == null || raw.trim() === '') return DEFAULT_NEARBY_BADGE_THRESHOLD_KM

  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_NEARBY_BADGE_THRESHOLD_KM

  return parsed
}

export function HomeContent() {
  const t = useTranslations('DiscoveryPage')
  const posthog = usePostHog()
  const tNearby = useTranslations('NearbyFilter')
  const { session } = useAuthSession()
  const nearbyFilter = useNearbyFilter()
  // Env-configurable nearby-badge threshold (km); NEXT_PUBLIC_ is required for
  // client-side availability in Next.js. Falls back to EventCard's own default (8)
  // when unset or invalid — see `parseNearbyBadgeThreshold`. Documented in the
  // repo-root `.env.example`.
  const nearbyBadgeThreshold = parseNearbyBadgeThreshold(
    process.env.NEXT_PUBLIC_NEARBY_BADGE_DISTANCE_KM
  )
  const aiFilter = useAIFilter()
  const [q, setQ] = useQueryState('q', parseAsString.withDefault(''))
  const [types] = useQueryState('types', parseAsArrayOf(parseAsString).withDefault([]))
  const [categories] = useQueryState('categories', parseAsArrayOf(parseAsString).withDefault([]))
  // Story 11.22: the time dropdown's URL state, labels and analytics live in one hook shared
  // with feed, favorites and account (no private copy of `?temporal=` here).
  const { temporalFilter, panelProps: temporalFilterPanelProps } = useTemporalFilter()
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()
  const queryClient = useQueryClient()
  const { requestLogin } = useLoginPrompt()
  // Story 15.7: the default list (no search, type, category, location or AI filter; the time filter is allowed) reads `Query.discovery`
  // through the pinned list; every other state keeps the `['events', ...]` query below, unchanged. Both hooks run on every render (the
  // hook order must not depend on the mode); `enabled` switches them.
  const { isDiscoveryList, list: discoveryList } = useDiscoveryListMode()
  const discovery = useDiscoveryEvents({ list: discoveryList, enabled: isDiscoveryList })
  const tRefresh = useTranslations('DiscoveryRefresh')
  const tNotInterested = useTranslations('NotInterested')
  const { markNotInterested } = useNotInterested()
  const [menuOpenRaw, setMenuOpen] = useState(false)
  const menuOpen = isDiscoveryList && menuOpenRaw
  const [drawerOpen, setDrawerOpen] = useState(false)

  const [view] = useQueryState('view', parseAsString.withDefault('card'))
  const [liveMessage, setLiveMessage] = useState("")

  useEffect(() => {
    if (view) {
      const viewLabel = view === 'calendar' ? t('viewSwitcherCalendarLabel') : t('viewSwitcherCardLabel')
      setLiveMessage(t('viewSwitcherAnnouncement', { view: viewLabel }))
      posthog.capture('view_switched', { view })
    }
  }, [view, t, posthog])

  const { mutate: toggleFavorite } = useToggleFavoriteMutation(graphqlClient, {
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ['events'] })
      // `['discovery']` is not cancelled: a cancelled `fetchNextPage` loses its page while its `queryFn` has already advanced `requestedCount`
      // (the pinned list would then skip that page). The optimistic patch below needs no cancel; a page that lands later is fresh server data.
      // The flip and its rollback are per card (`favorite-cache.ts`): a whole-cache snapshot would drop pages that landed meanwhile and
      // would put a signed-out viewer's cards back in memory.
      return { previousFavorited: applyOptimisticFavorite(queryClient, String(variables.eventId)) }
    },
    onError: (err, variables, context) => {
      rollbackFavorite(queryClient, String(variables.eventId), context?.previousFavorited)
    },
    onSuccess: (data, variables) => {
      confirmFavorite(queryClient, String(variables.eventId), data.toggleFavorite.isFavorited)
      posthog.capture(data.toggleFavorite.isFavorited ? "event_favorited" : "event_unfavorited", {
        eventId: variables.eventId,
        // Story 15.7: position and source, only on the default Discovery list, for an event in the viewer's pinned list.
        ...discoveryCardAnalytics(String(variables.eventId), session, isDiscoveryList),
      })
    }
  })
  
  const tCategory = useTranslations('EventCategory')
  const tType = useTranslations('EventType')
  const tDayOfWeek = useTranslations('DayOfWeek')
  const tFilterHub = useTranslations('FilterHub')
  const tEventCard = useTranslations('EventCard')
  const tHeader = useTranslations('DiscoveryHeader')
  const locale = useLocale()

  const categoryLabels = useMemo(
    () => buildEnumLabels(Object.values(EventCategory), tCategory),
    [tCategory]
  )
  const typeLabels = useMemo(
    () => buildEnumLabels(Object.values(EventType), tType),
    [tType]
  )
  // Story 1.3k Task 8 (AC9) — DayOfWeek i18n namespace, passed through to EventListView/EventCard
  // as `dayOfWeekLabels`.
  const dayOfWeekLabels = useMemo(
    () => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek),
    [tDayOfWeek]
  )

  const router = useRouter()
  const searchParams = useSearchParams()

  const filterLabels = useMemo(() => ({
    typeLabel: tFilterHub('typeLabel'),
    categoryLabel: tFilterHub('categoryLabel'),
    clearLabel: tFilterHub('clearLabel'),
    allCategoriesLabel: tFilterHub('allCategoriesLabel'),
    locationDialogLabels: {
      caption: tFilterHub('locationCaption'),
      title: tFilterHub('locationDialogTitle'),
      allHint: tFilterHub('locationAllHint'),
      currentHint: tFilterHub('locationCurrentHint'),
      reset: tFilterHub('locationReset'),
      close: tFilterHub('locationClose'),
      loginHint: tFilterHub('locationLoginHint'),
    },
    aiTriggerTooltip: tFilterHub('aiTriggerTooltip'),
    aiClearLabel: tFilterHub('aiClearLabel'),
    aiExpandLabel: tFilterHub('aiExpandLabel'),
    aiSummaryShowMoreLabel: tFilterHub('aiSummaryShowMoreLabel'),
    aiSummaryShowLessLabel: tFilterHub('aiSummaryShowLessLabel'),
    locationFilterLabels: {
      filterLabel: tNearby('filterLabel'),
      offOptionLabel: tNearby('offOptionLabel'),
      currentLocationOptionLabel: tNearby('currentLocationOptionLabel'),
      radiusLabel: tNearby('radiusLabel'),
      radiusUnit: (count: number) => tNearby('radiusUnit', { count }),
      detectingLocationLabel: tNearby('detectingLocationLabel'),
      permissionDeniedLabel: tNearby('permissionDeniedLabel'),
      unavailableLabel: tNearby('unavailableLabel'),
      locationsErrorLabel: tNearby('locationsErrorLabel'),
      noSavedLocationsHint: tNearby('noSavedLocationsHint'),
    }
  }), [tFilterHub, tNearby])

  const typesOptions = useMemo(() => withoutHeldInputValues(Object.values(EventType)).map(value => ({
    value,
    label: typeLabels[value] || value
  })), [typeLabels])

  const categoriesOptions = useMemo(() => withoutHeldInputValues(Object.values(EventCategory)).map(value => ({
    value,
    label: categoryLabels[value] || value
  })), [categoryLabels])

  const handleFilterChange = (newTypes: string[], newCategories: string[]) => {
    posthog.capture('filter_applied', { types: newTypes, categories: newCategories })
  }

  const resolvedNearby = nearbyFilter.resolvedFilter;

  const prefersReducedMotion = usePrefersReducedMotion();
  const pagination = useListPaginationController({
    filterKey: { q, types, categories, nearby: resolvedNearby, aiFilter: aiFilter.activeFilter, aiExpression: aiFilter.activeExpression, temporalFilter, timezone },
    initialCursor: 0,
    onReset: () => {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      }
    },
  });

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    status,
    error
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ['events', { q, types, categories, nearby: resolvedNearby, aiFilter: aiFilter.activeFilter, aiExpression: aiFilter.activeExpression, temporalFilter, timezone }, pagination.resetToken],
    queryFn: async ({ pageParam }) => {
      const condition = aiFilter.activeExpression
        ? buildEventsQueryCondition({ expression: aiFilter.activeExpression, search: q, temporalFilter, timezone })
        : aiFilter.activeFilter
          ? buildEventsQueryCondition({ filter: { ...aiFilter.activeFilter, temporalFilter: temporalFilter ?? aiFilter.activeFilter.temporalFilter }, timezone })
          : buildEventsQueryCondition({ search: q, types, categories, nearby: resolvedNearby, temporalFilter, timezone });
      return graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: 10,
        offset: pageParam as number,
        query: condition as EventQueryConditionInput | undefined,
        timezone
      })
    },
    initialPageParam: 0,
    // Story 1.3j (AC6, FIND-028) — cut refetch volume on remount/window-refocus without
    // materially staling Discovery data.
    staleTime: 30_000,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.events.hasMore ? allPages.length * 10 : undefined
    },
    // Wait for the viewer's stored zone: no request with the browser zone that is then repeated. Story 15.7: off while the Discovery list is shown.
    enabled: timezoneSettled && !isDiscoveryList,
  })

  // The list the page draws: the pinned Discovery list on the default list, else the filtered `['events']` list.
  const listStatus = isDiscoveryList ? discovery.status : status
  const listError = isDiscoveryList ? discovery.error : error
  const listHasNextPage = isDiscoveryList ? discovery.hasNextPage : hasNextPage
  const listIsFetchingNextPage = isDiscoveryList ? discovery.isFetchingNextPage : isFetchingNextPage

  type EventItem = GetEventsQuery['events']['items'][number];
  // Story 1.3k Task 9 (AC2/AC3 end-to-end) — maps every schedule's GraphQL-typed
  // `applicableDaysOfWeek` to the domain enum `EventListView`/`EventCard` consume for the repeat
  // badge (AD-19 Rule 2/3 — never an implicit cast on the raw GQL enum array).
  const sourceItems: EventItem[] = isDiscoveryList
    ? asEventListItems(discovery.items)
    : ((data?.pages || []).flatMap((page: GetEventsQuery) => page.events.items) ?? [])
  const events = sourceItems.map(
    (event: EventItem) => ({
      ...event,
      schedules: (event.schedules ?? []).map((schedule) => ({
        ...schedule,
        applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule.applicableDaysOfWeek),
      })),
    })
  )

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: !!listHasNextPage,
    isFetchingNextPage: listIsFetchingNextPage,
    fetchNextPage: isDiscoveryList ? discovery.fetchNextPage : fetchNextPage,
    progressKey: events.length,
  })

  // The title row's pill and summary (owner prototype 2026-12-22): how many events match, and how many filters narrow them.
  const matchingCount = isDiscoveryList ? discovery.totalCount : data?.pages?.[0]?.events.totalCount
  const activeFilterCount =
    (q.trim() ? 1 : 0) +
    (types.length > 0 ? 1 : 0) +
    (categories.length > 0 ? 1 : 0) +
    (temporalFilter ? 1 : 0) +
    (resolvedNearby ? 1 : 0) +
    (aiFilter.activeFilter || aiFilter.activeExpression ? 1 : 0)

  // Story 15.7 AC 6: pull-to-refresh and the title-row "Segarkan" run this one function. It always applies the list the server returns from the
  // top; the toast shows only when it equals what was on screen, a failure keeps the list and says so.
  const { refreshDiscovery } = discovery
  const handleRefresh = useCallback(async () => {
    const outcome = await refreshDiscovery()
    // A refresh that ends behind the event modal or a dialog says and scrolls nothing (the modal is not the page); a failure is still told.
    if ((outcome === 'changed' || outcome === 'unchanged' || outcome === 'unchangedCollapsed') && isOverlayOpenOrTouched(null)) return
    if (outcome === 'skipped') {
      // It could not start (a refresh or the rebuild runs, or the first load is not done): say so, as the pull indicator does ("Menyusun daftar
      // Anda…"), through the toast live region; the menu is the only non-touch way to refresh and every action has feedback.
      toast(tRefresh('building'))
    } else if (outcome === 'unchanged' || outcome === 'unchangedCollapsed') {
      toast(tRefresh('nothingNew'))
      // The loaded pages shrank to the first one: bring the viewer back to the top of what is left.
      if (outcome === 'unchangedCollapsed') window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    } else if (outcome === 'failed') {
      toast.error(tRefresh('refreshFailed'))
    } else if (outcome === 'changed') {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    }
  }, [refreshDiscovery, tRefresh, prefersReducedMotion])

  // Off while a menu or the filter drawer is open, on the filtered list, and while a refresh or a rebuild runs.
  const pull = usePullToRefresh({
    // `menuOpen` is ignored outside the list mode: the menu is not rendered there, so a stale `true` must not outlive it.
    enabled: isDiscoveryList && !menuOpen && !drawerOpen && !discovery.isBuilding,
    onRefresh: () => {
      void handleRefresh()
    },
  })

  // The browser's own pull-to-refresh is off while Discovery is mounted, and given back when it is left (also when a filter turns the mode off).
  useEffect(() => {
    if (!isDiscoveryList) return undefined
    const root = document.documentElement
    const previous = root.style.overscrollBehaviorY
    root.style.overscrollBehaviorY = 'contain'
    return () => {
      root.style.overscrollBehaviorY = previous
    }
  }, [isDiscoveryList])

  const handleSearchSubmit = useMemo(() => (searchQuery: string) => {
    setQ(searchQuery || '')
  }, [setQ]);

  const handleSearchEnter = useMemo(() => (searchQuery: string) => {
    if (searchQuery.trim()) {
      posthog.capture('search_submitted', { query: searchQuery })
    }
  }, [posthog]);

  return (
    <PageContainer>
      <EventDiscoveryPanel
        pageHeading={
          <DiscoveryTitleRow
            title={t('title')}
            count={listStatus === 'success' ? matchingCount : undefined}
            countLabel={matchingCount === undefined ? undefined : t('eventCount', { count: matchingCount })}
            summary={activeFilterCount > 0 ? t('activeFilters', { count: activeFilterCount }) : t('allEvents')}
            actions={
              isDiscoveryList ? (
                <EventActionsMenu
                  items={[{ label: tRefresh('refreshItem'), onClick: () => void handleRefresh(), brand: true }]}
                  triggerLabel={tRefresh('listMenuLabel')}
                  triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS}
                  onOpenChange={setMenuOpen}
                />
              ) : undefined
            }
          />
        }
        query={q}
        onSearchSubmit={handleSearchSubmit}
        onSearchEnter={handleSearchEnter}
        searchPlaceholder={t('searchPlaceholder')}
        searchClearLabel={t('searchClearLabel')}
        showFiltersLabel={t('showFiltersLabel')}
        headerLabels={{
          filterBarSummary: tHeader('filterBarSummary'),
          columnsSwitchToOne: tHeader('columnsSwitchToOne'),
          columnsSwitchToTwo: tHeader('columnsSwitchToTwo'),
          columnsToastOne: tHeader('columnsToastOne'),
          columnsToastTwo: tHeader('columnsToastTwo'),
          resetFilters: tHeader('resetFilters'),
          activeFilters: (count: number) => tHeader('activeFilters', { count }),
        }}
        filterLabels={filterLabels}
        types={typesOptions}
        categories={categoriesOptions}
        onFilterChange={handleFilterChange}
        isAuthenticated={nearbyFilter.isAuthenticated}
        onLoginRequest={requestLogin}
        isLoadingLocations={nearbyFilter.isLoadingLocations}
        locationsError={nearbyFilter.locationsError}
        savedLocations={nearbyFilter.savedLocations}
        selectedValue={nearbyFilter.selectedValue}
        radiusKm={nearbyFilter.radiusKm}
        isCapturingCurrentLocation={nearbyFilter.isCapturingCurrentLocation}
        currentLocationError={nearbyFilter.currentLocationError}
        onSelectLocation={nearbyFilter.onSelectLocation}
        onRadiusChange={nearbyFilter.onRadiusChange}
        // FIND-045 — distinguishes "the selected saved location is still resolving" from
        // "you have no saved locations", so the panel's empty-state hint stays honest.
        isSelectedLocationPending={nearbyFilter.isActiveFilterCoordPending}
        showAITrigger={aiFilter.filterHubProps.showAITrigger}
        onAITriggerClick={aiFilter.filterHubProps.onAITriggerClick}
        aiFilterSummary={aiFilter.filterHubProps.aiFilterSummary}
        aiCaveatsText={aiFilter.filterHubProps.aiCaveatsText}
        onAIClear={aiFilter.filterHubProps.onAIClear}
        onAIExpand={aiFilter.filterHubProps.onAIExpand}
        aiComingSoon={aiFilter.filterHubProps.aiComingSoon}
        {...temporalFilterPanelProps}
        views={[
          {
            id: 'card',
            label: t('viewSwitcherCardLabel'),
            icon: <LayoutGrid className="w-4 h-4" />,
            content: (
              <EventListView
                status={listStatus === 'pending' ? 'loading' : listStatus}
                viewerTimezone={timezone}
                events={events}
                errorMessage={t('errorState')}
                errorDetail={listError?.message || JSON.stringify(listError)}
                emptyState={
                  <DiscoveryEmptyState
                    title={t('emptyTitle')}
                    message={activeFilterCount > 0 ? t('emptyHint') : t('emptyState')}
                    resetLabel={t('emptyReset')}
                  />
                }
                cardLabels={{
                  priceFrom: t('priceFrom'),
                  categoryLabels,
                  typeLabels,
                  dayOfWeekLabels,
                  favoriteToggle: tEventCard('favoriteToggle'),
                  notInterestedMenuItem: tNotInterested('menuItem'),
                  notInterestedCardMenuLabel: tNotInterested('cardMenuLabel'),
                  tillLabel: tEventCard('tillLabel'),
                  statusEnded: tEventCard('statusEnded'),
                  statusHappeningNow: tEventCard('statusHappeningNow'),
                  statusEndsToday: tEventCard('statusEndsToday'),
                  statusEndsAt: tEventCard.raw('statusEndsAt'),
                  statusInHours: tEventCard.raw('statusInHours'),
                  statusInDays: tEventCard.raw('statusInDays'),
                  statusUpcoming: tEventCard('statusUpcoming'),
                  dummyDateLabel: buildDummyDateCardLabel(tEventCard),
                  ...buildMonthDateCardLabels(tEventCard),
                  tomorrow: tEventCard('tomorrow'),
                  nearbyBadge: (distanceKm: number) => formatLocalizedNearbyBadgeDistance(locale, distanceKm),
                }}
                // Story 1.i1f AC5-9: distanceKm is computed only on this (Discovery) page.
                // feed-content.tsx/favorites-content.tsx are deliberately left unwired here —
                // both hardcode isAuthenticated={false}/savedLocations={[]} and never render
                // the Location filter button (pre-existing BUG-025, tracked separately).
                getCardProps={(event) => {
                  // Story 11.14: the distance comes from the row the card shows, so it is picked as `EventListView` picks it.
                  // Story 16.2: with the viewer's zone, the same one the list passes to `EventListView` (`viewerTimezone`).
                  const displaySchedule = selectCardDisplaySchedule(event.schedules ?? [], new Date(), timezone);
                  const coords = displaySchedule?.locationDetails?.coordinates;
                  let distanceKm: number | null = null;
                  if (coords && nearbyFilter.activeFilterCoord) {
                    distanceKm = computeDistanceKm(nearbyFilter.activeFilterCoord, {
                      latitude: coords.lat,
                      longitude: coords.lng,
                    });
                  }

                  return {
                    distanceKm,
                    nearbyBadgeThreshold,
                    isFavorited: event.isFavorited,
                    favoriteCount: event.favoriteCount,
                    onFavoriteToggle: () => {
                      if (!session) {
                        void requestLogin()
                        return
                      }
                      toggleFavorite({ eventId: event.id })
                    },
                    // Story 15.8 AC 13: only a signed-in viewer on the default list while the server switch is on (contracts 4.5 "control hidden").
                    onNotInterested:
                      isDiscoveryList && session && discovery.personalizationAvailable
                        ? () => {
                            // Read before the menu closes and the card leaves: where the focus goes next.
                            const slot = findDismissedCardSlot(findOpenMenuCard())
                            let toastTestId: string | undefined
                            void markNotInterested(event.id, (id) => { toastTestId = id })
                            // The toast of this dismissal (set synchronously above); a repeated call makes none, and focus then has no Tab shim.
                            focusAfterDismiss(slot, toastTestId)
                          }
                        : undefined,
                    onClick: () => {
                      if (isDiscoveryList) {
                        // Story 15.7: nothing but `fromList=discovery` (no id, no filters); the order is in the pinned store.
                        router.push(`/events/${event.slug}?fromList=discovery`)
                        return
                      }
                      const paramsStr = searchParams.toString()
                      const url = `/events/${event.slug}?fromList=true${paramsStr ? `&${paramsStr}` : ''}`
                      router.push(url)
                    },
                  };
                }}
                cardWrapper={
                  isDiscoveryList
                    ? (event, card) => <DiscoveryImpressionCard eventId={event.id}>{card}</DiscoveryImpressionCard>
                    : undefined
                }
                sentinelRef={sentinelRef}
                isFetchingNextPage={listIsFetchingNextPage}
                hasNextPage={listHasNextPage}
                loadingMoreLabel={t('loadingMore')}
                endOfListLabel={t('endOfList')}
              />
            )
          },
          {
            id: 'calendar',
            label: t('viewSwitcherCalendarLabel'),
            icon: <CalendarDays className="w-4 h-4" />,
            content: <CalendarView q={q} types={types} categories={categories} nearby={resolvedNearby} viewerCoord={nearbyFilter.activeFilterCoord} nearbyBadgeThreshold={nearbyBadgeThreshold} onFavoriteToggle={(eventId) => {
              if (!session) {
                void requestLogin();
                return;
              }
              toggleFavorite({ eventId });
            }} />
          }
        ]}
        hideViewSwitcher
        onFilterDrawerOpenChange={setDrawerOpen}
      />

      {isDiscoveryList && (
        <PullToRefreshIndicator
          phase={discovery.isBuilding ? 'building' : pull.phase}
          progress={pull.progress}
          offsetPx={pull.offsetPx}
          labels={{
            pullStart: tRefresh('pullStart'),
            pullArmed: tRefresh('pullArmed'),
            pullCancelHint: tRefresh('pullCancelHint'),
            building: tRefresh('building'),
          }}
        />
      )}

      <div aria-live="polite" className="sr-only">
        {liveMessage}
      </div>

      <AIFilterOverlay {...aiFilter.overlayProps} />
      <BlockingLoader active={aiFilter.isLoading} />

    </PageContainer>
  )
}
