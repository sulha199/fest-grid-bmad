"use client";

import { useMemo } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useInfiniteQuery, InfiniteData, useQueryClient } from "@tanstack/react-query";
import { EventListView, useInfiniteScroll, EventDiscoveryPanel, PageContainer, AIFilterOverlay, BlockingLoader, formatLocalizedNearbyBadgeDistance, useListPaginationController, usePrefersReducedMotion } from "@festgrid/ui";
import { EventCategory, EventType, withoutHeldInputValues } from "@festgrid/shared-types";
import { confirmFavorite } from "@/features/discovery/favorite-cache";
import { GetEventsDocument, GetEventsQuery, EventQueryConditionInput, useToggleFavoriteMutation, useGetMySubscriptionsQuery, useMeQuery } from "@/generated/graphql";
import { graphqlClient } from "@/lib/graphql-client";
import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs";
import { usePostHog } from "@festgrid/analytics";
import { useRouter, Link } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useAuthSession } from "@/components/providers/auth-session-provider";
import { useTemporalFilter } from "@/features/events/use-temporal-filter";
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone";
import { buildFeedQueryCondition } from "@festgrid/domain/events";
import { FeedCalendarView } from "./FeedCalendarView";
import { SubscriptionPicker } from "@festgrid/ui";
import { useAIFilter } from "@/features/events/use-ai-filter";
import { useNearbyFilter } from "../use-nearby-filter";
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping";
import { DayOfWeek as DomainDayOfWeek } from "@festgrid/domain/events";
import { buildDummyDateCardLabel } from '@/features/events/dummy-date-card-label'
import { buildMonthDateCardLabels } from '@/features/events/month-date-card-label'

function buildEnumLabels(values: string[], translate: (key: string) => string) {
  return Object.fromEntries(
    values.map((value) => {
      try {
        return [value, translate(value)];
      } catch {
        return [value, value];
      }
    })
  );
}

export function FeedContent() {
  const t = useTranslations("FeedPage");
  const tCategory = useTranslations("EventCategory");
  const tType = useTranslations("EventType");
  const tDayOfWeek = useTranslations("DayOfWeek");
  const tFilterHub = useTranslations("FilterHub");
  const tNearby = useTranslations("NearbyFilter");
  const tEventCard = useTranslations("EventCard");
  const tHeader = useTranslations("DiscoveryHeader");
  const locale = useLocale();
  const posthog = usePostHog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, isLoading } = useAuthSession();
  const queryClient = useQueryClient();
  const aiFilter = useAIFilter();
  const nearbyFilter = useNearbyFilter();

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [types] = useQueryState("types", parseAsArrayOf(parseAsString).withDefault([]));
  const [categories] = useQueryState("categories", parseAsArrayOf(parseAsString).withDefault([]));
  const [view] = useQueryState("view", parseAsString.withDefault("card"));
  const [subscriptionsQuery, setSubscriptionsQuery] = useQueryState(
    "subscriptions",
    parseAsArrayOf(parseAsString, ",").withDefault([])
  );

  const { data: subData } = useGetMySubscriptionsQuery(
    graphqlClient,
    undefined,
    {
      enabled: !!session && !isLoading,
    }
  );

  const showSubscriptionPicker = (subData?.mySubscriptions?.length ?? 0) > 1;

  // Only moderators follow accounts, so only they are asked to when the feed is empty.
  // Not dead since Story 16.12: these reads pick the empty-state text and link. The moderator-only guarantee is NOT here, it is the
  // page's `ModeratorGate` (page.tsx, AD-75 rule 2); the viewer branches stay for a direct mount and are covered by feed-content.test.tsx.
  const { data: meData } = useMeQuery(graphqlClient, undefined, { enabled: !!session && !isLoading });
  const isModerator = meData?.me?.role === "moderator";
  const isRoleKnown = !!meData?.me;

  // The page's ModeratorGate (Story 16.12) owns the sign-in popup and the redirect; this content mounts for a moderator only.

  const categoryLabels = useMemo(
    () => buildEnumLabels(Object.values(EventCategory), tCategory),
    [tCategory]
  );
  const typeLabels = useMemo(() => buildEnumLabels(Object.values(EventType), tType), [tType]);
  // Story 1.3k Task 8 (AC9) — DayOfWeek i18n namespace, passed through to EventListView/EventCard
  // as `dayOfWeekLabels`.
  const dayOfWeekLabels = useMemo(
    () => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek),
    [tDayOfWeek]
  );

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
  );

  const typesOptions = useMemo(
    () =>
      withoutHeldInputValues(Object.values(EventType)).map((value) => ({
        value,
        label: typeLabels[value] || value,
      })),
    [typeLabels]
  );

  const categoriesOptions = useMemo(
    () =>
      withoutHeldInputValues(Object.values(EventCategory)).map((value) => ({
        value,
        label: categoryLabels[value] || value,
      })),
    [categoryLabels]
  );

  const resolvedNearby = nearbyFilter.resolvedFilter;
  const { temporalFilter, panelProps: temporalFilterPanelProps } = useTemporalFilter();
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState();

  const prefersReducedMotion = usePrefersReducedMotion();
  const pagination = useListPaginationController({
    filterKey: { q, types, categories, subscriptions: subscriptionsQuery, nearby: resolvedNearby, aiFilter: aiFilter.activeFilter, aiExpression: aiFilter.activeExpression, temporalFilter, timezone },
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
    status: listStatus,
    error,
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ["events", "feed", { q, types, categories, subscriptions: subscriptionsQuery, nearby: resolvedNearby, aiFilter: aiFilter.activeFilter, aiExpression: aiFilter.activeExpression, temporalFilter, timezone }, pagination.resetToken],
    queryFn: async ({ pageParam }) => {
      return graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: 10,
        offset: pageParam as number,
        // Built per request, not memoized: `now` and `today` must be the clock of the fetch, so a tab
        // left open past midnight does not page with yesterday's day.
        query: buildFeedQueryCondition({
          search: q,
          types,
          categories,
          subscriptions: subscriptionsQuery,
          nearby: resolvedNearby,
          filter: aiFilter.activeExpression ? undefined : aiFilter.activeFilter ?? undefined,
          expression: aiFilter.activeExpression ?? undefined,
          headerTime: temporalFilter,
          timezone,
        }),
        timezone,
      });
    },
    initialPageParam: 0,
    // Story 1.3j (AC6, FIND-028) — cut refetch volume on remount/window-refocus without
    // materially staling Feed data.
    staleTime: 30_000,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.events.hasMore ? allPages.length * 10 : undefined;
    },
    enabled: !!session && !isLoading && timezoneSettled,
  });

  const { mutate: toggleFavorite } = useToggleFavoriteMutation(graphqlClient, {
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["events", "feed"] });
      // AC6 extension (readiness correction 2026-09-30): snapshot every cached feed page-set
      // under the ["events", "feed"] prefix rather than a single exact-key lookup. The prior
      // exact-key getQueryData/setQueryData pair used a stale 4-field key shape ({ q, types,
      // categories, subscriptions }) that stopped matching once Story 1.3l added `nearby`/
      // `aiFilter` to the live queryKey, so `previousData` was always undefined and onError's
      // rollback silently no-op'd. A prefix-matched getQueriesData snapshot is resilient to any
      // further queryKey shape changes (including this story's own resetToken append).
      const previous = queryClient.getQueriesData({ queryKey: ["events", "feed"] });

      queryClient.setQueriesData({ queryKey: ["events", "feed"] }, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page: any) => ({
            ...page,
            events: {
              ...page.events,
              items: page.events.items.map((item: any) =>
                item.id === variables.eventId
                  ? {
                      ...item,
                      isFavorited: !item.isFavorited,
                      favoriteCount: Math.max(0, (item.favoriteCount ?? 0) + (item.isFavorited ? -1 : 1)),
                    }
                  : item
              ),
            },
          })),
        };
      });

      return { previous };
    },
    onError: (err, variables, context) => {
      context?.previous?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSuccess: (data, variables) => {
      // The Discovery cards (frozen for the visit) and every other card cache say what the server says (`favorite-cache.ts`).
      confirmFavorite(queryClient, String(variables.eventId), data.toggleFavorite.isFavorited)
      posthog.capture(data.toggleFavorite.isFavorited ? "event_favorited" : "event_unfavorited", {
        eventId: variables.eventId,
      });
    },
  });

  type EventItem = GetEventsQuery["events"]["items"][number];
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
  );

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    progressKey: events.length,
  });

  const handleSearchSubmit = useMemo(
    () => (searchQuery: string) => {
      setQ(searchQuery || "");
    },
    [setQ]
  );

  // Return empty list if unauthenticated or loading session
  if (isLoading || !session) {
    return null;
  }

  return (
    <PageContainer>
      <EventDiscoveryPanel
        pageHeading={
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h1 className="text-3xl font-bold">{t("title")}</h1>
            </div>

            {showSubscriptionPicker && subData?.mySubscriptions && (
              <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200/60 dark:border-slate-800">
                <SubscriptionPicker
                  facetLabel={t("subscriptionFilterLabel")}
                  subscriptions={subData.mySubscriptions as any}
                  value={subscriptionsQuery}
                  onChange={setSubscriptionsQuery}
                  labels={{ clearLabel: tFilterHub("clearLabel") }}
                />
              </div>
            )}
          </div>
        }
        {...temporalFilterPanelProps}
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
                status={listStatus === "pending" ? "loading" : listStatus}
                viewerTimezone={timezone}
                events={events}
                errorMessage={t("errorState")}
                errorDetail={error?.message || "Unknown error"}
                emptyState={
                  <div className="text-center py-10 space-y-4">
                    <p className="text-muted-foreground">
                      {q.trim() || types.length > 0 || categories.length > 0
                        ? t("searchEmptyState")
                        : t(isModerator ? "emptyState" : "emptyStateViewer")}
                    </p>
                    {isRoleKnown && !(q.trim() || types.length > 0 || categories.length > 0) && (
                      <Link
                        href={isModerator ? "/settings/account" : "/"}
                        className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
                      >
                        {t(isModerator ? "emptyStateCta" : "emptyStateViewerCta")}
                      </Link>
                    )}
                  </div>
                }
                cardLabels={{
                  // Deliberately NOT tEventCard("favoriteToggle")'s generic "Toggle favorite" --
                  // every card on this page is by definition already favorited, so this page's
                  // own "Remove from Favorites" ("Hapus dari Favorit") is the more accurate,
                  // actionable label, especially for screen-reader users. User-directed exception
                  // to Story 1.i1o's otherwise-uniform wording (2026-09-27).
                  favoriteToggle: t("favoriteButtonLabel"),
                  priceFrom: t("priceFrom") || "From",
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
                getCardProps={(event) => ({
                  isFavorited: event.isFavorited,
                  favoriteCount: event.favoriteCount,
                  onFavoriteToggle: () => toggleFavorite({ eventId: event.id }),
                  onClick: () => {
                    const params = new URLSearchParams(searchParams.toString());
                    params.set("fromList", "feed");
                    router.push(`/events/${event.slug}?${params.toString()}`);
                  },
                })}
                sentinelRef={sentinelRef}
                isFetchingNextPage={isFetchingNextPage}
                hasNextPage={hasNextPage}
                loadingMoreLabel={t("loadingMore")}
                endOfListLabel={t("endOfList")}
              />
            ),
          },
          {
            id: "calendar",
            label: "Calendar View",
            content: (
              <FeedCalendarView q={q} types={types} categories={categories} subscriptions={subscriptionsQuery} onFavoriteToggle={(eventId) => toggleFavorite({ eventId })} />
            ),
          },
        ]}
      />

      <AIFilterOverlay {...aiFilter.overlayProps} />
      <BlockingLoader active={aiFilter.isLoading} />

    </PageContainer>
  );
}
