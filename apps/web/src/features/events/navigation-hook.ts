import { useQueryState, parseAsString, parseAsArrayOf } from "nuqs"
import { useInfiniteQuery, InfiniteData } from "@tanstack/react-query"
import { GetEventsDocument, GetEventsQuery, EventQueryConditionInput } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useContextAwareListNavigation } from "@festgrid/ui"
import { useSearchParams } from "next/navigation"
import { useMemo } from "react"
import { buildEventsQueryCondition, resolveTodayISO } from "@festgrid/domain/events"
import { useViewerTimezone } from "@/features/events/use-viewer-timezone"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { selectHistoryEntriesFor, useHistoryOrderStore } from "@/features/history/history-order-store"
import { useDiscoveryEvents, asEventListItems } from "@/features/discovery/use-discovery-events"
import { useScoutListNavigation } from "@/features/scout/use-scout-list-navigation"
import { asScoutEventItems } from "@/features/scout/scout-list-requests"
import { scoutEventsInDayOrder } from "@/features/scout/scout-day-events"
import { discoveryViewerKey, selectPinnedList, useDiscoveryListStore } from "@/lib/state/discovery-list-store"

const FAVORITES_PAGE_SIZE = 10;
// Story 3.6x (AC5) -- same page size convention as the favorites branch; the Post Collection
// Page's own event-count cap (AD-30 Rule 5, default 10) means this frozen list almost always fits
// in a single batch anyway.
const POST_PAGE_SIZE = 10;

// The History list in memory is what Next and Previous walk; there is no further page to fetch from the detail page.
const noopFetchNextPage = async () => undefined;

export function useListNavigationForEvent(currentEventId: string, isModal: boolean) {
  const searchParams = useSearchParams()
  const timezone = useViewerTimezone()
  const [q] = useQueryState('q', parseAsString.withDefault(''))
  const [types] = useQueryState('types', parseAsArrayOf(parseAsString).withDefault([]))
  const [categories] = useQueryState('categories', parseAsArrayOf(parseAsString).withDefault([]))
  const fromList = searchParams.get('fromList');
  const isFavoritesContext = fromList === 'favorites';
  // Story 3.6x (AC5) -- structural sibling of the 'favorites' branch above: the Post Collection
  // Page freezes its already-fetched event ids into a `postEventIds` URL param (mirroring
  // `favoriteIds`), so Next/Previous here re-batches over the exact same frozen list rather than
  // re-resolving the post's identity and re-running `relatedEventIds(postId) -> events` itself.
  const isPostContext = fromList === 'post';
  // Story 15.3 (AC 9): the History page freezes the order it showed into an in-memory store (never a URL: no event id in any URL), so
  // Next and Previous walk exactly that list. The store holds one user's list; another user (or nobody) gets no list context.
  const isHistoryContext = fromList === 'history';
  // Story 15.7 (AC 9, AD-65 rule 5): the Discovery page's pinned list. The link carries nothing but `fromList=discovery`; the order is in the
  // store and the cards in the query cache, read here through the same hook as the page (`enabled: false`: no request on mount).
  const isDiscoveryContext = fromList === 'discovery';
  // Story 16.10 (AC 16, AD-72 rule 9): the Scout page's pinned list. The link carries nothing but `fromList=scout`; the cards are in the
  // query cache and the request in the store (16.9), read through `useScoutListNavigation`, enabled only in this context (no request on
  // mount for any other list). After a full reload the store is empty, so there are no events and no list context.
  const isScoutContext = fromList === 'scout';
  const scout = useScoutListNavigation(isScoutContext);
  const { session } = useAuthSession();
  const discovery = useDiscoveryEvents({ enabled: false });
  const hasPinnedDiscoveryList = useDiscoveryListStore((state) =>
    state.currentList ? selectPinnedList(state, state.currentList, discoveryViewerKey(session)) !== null : false,
  );
  const historyUserId = session?.user?.id;
  const historyEntries = useHistoryOrderStore((state) => selectHistoryEntriesFor(state, historyUserId));

  const frozenFavoriteIds = useMemo(() => {
    const value = searchParams.get('favoriteIds');
    if (!value) {
      return [] as string[];
    }
    return value.split(',').map((id) => id.trim()).filter(Boolean);
  }, [searchParams]);

  const frozenPostEventIds = useMemo(() => {
    const value = searchParams.get('postEventIds');
    if (!value) {
      return [] as string[];
    }
    return value.split(',').map((id) => id.trim()).filter(Boolean);
  }, [searchParams]);

  // URL context explicitly requires actual filter parameters, not just any query string (like tracking params)
  const hasUrlFilters = searchParams.has('q') || searchParams.has('types') || searchParams.has('categories');

  // We only fetch if we are actually requesting list context on a full-page load.
  // (In the modal, the underlying list already fetches, so we don't strictly need to enable this query,
  // but it's safe to do so. We disable it on full-page loads without filters to avoid unnecessary fetches.)
  const shouldFetchList = isModal || hasUrlFilters;
  const shouldFetchFavoritesList = isFavoritesContext && frozenFavoriteIds.length > 0;
  const shouldFetchPostList = isPostContext && frozenPostEventIds.length > 0;

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ['events', { q, types, categories, timezone }],
    queryFn: async ({ pageParam }) => {
      return graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: 10,
        offset: pageParam as number,
        query: buildEventsQueryCondition({ search: q, types, categories }) as EventQueryConditionInput | undefined,
        timezone
      })
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.events.hasMore ? allPages.length * 10 : undefined
    },
    enabled: shouldFetchList && !isFavoritesContext && !isHistoryContext && !isDiscoveryContext && !isScoutContext,
  })

  const {
    data: favoritesData,
    fetchNextPage: fetchNextFavoritePage,
    hasNextPage: hasNextFavoritePage,
    isFetchingNextPage: isFetchingNextFavoritePage,
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ['favorites-navigation-events', { ids: frozenFavoriteIds }],
    queryFn: async ({ pageParam }) => {
      const offset = pageParam as number;
      const batchIds = frozenFavoriteIds.slice(offset, offset + FAVORITES_PAGE_SIZE);

      if (batchIds.length === 0) {
        return {
          events: {
            items: [],
            hasMore: false,
            totalCount: frozenFavoriteIds.length,
          },
        } as GetEventsQuery;
      }

      const response = await graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: batchIds.length,
        offset: 0,
        query: {
          operator: 'and',
          conditions: [{ field: 'id', operator: 'in', value: batchIds }],
        },
        timezone,
      });

      const indexMap = new Map(batchIds.map((id, index) => [id, index]));
      const orderedItems = [...response.events.items].sort((a, b) => {
        const aIndex = indexMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const bIndex = indexMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        return aIndex - bIndex;
      });

      return {
        events: {
          ...response.events,
          items: orderedItems,
          hasMore: offset + FAVORITES_PAGE_SIZE < frozenFavoriteIds.length,
          totalCount: frozenFavoriteIds.length,
        },
      };
    },
    initialPageParam: 0,
    getNextPageParam: (_lastPage, allPages) => {
      const nextOffset = allPages.length * FAVORITES_PAGE_SIZE;
      return nextOffset < frozenFavoriteIds.length ? nextOffset : undefined;
    },
    enabled: shouldFetchFavoritesList,
  })

  // Story 3.6x (AC5) -- structural sibling of the `favoritesData` query above, batching over
  // `frozenPostEventIds` instead of `frozenFavoriteIds`.
  const {
    data: postData,
    fetchNextPage: fetchNextPostPage,
    hasNextPage: hasNextPostPage,
    isFetchingNextPage: isFetchingNextPostPage,
  } = useInfiniteQuery<GetEventsQuery, Error, InfiniteData<GetEventsQuery>, any[], number>({
    queryKey: ['post-navigation-events', { ids: frozenPostEventIds }],
    queryFn: async ({ pageParam }) => {
      const offset = pageParam as number;
      const batchIds = frozenPostEventIds.slice(offset, offset + POST_PAGE_SIZE);

      if (batchIds.length === 0) {
        return {
          events: {
            items: [],
            hasMore: false,
            totalCount: frozenPostEventIds.length,
          },
        } as GetEventsQuery;
      }

      const response = await graphqlClient.request<GetEventsQuery>(GetEventsDocument, {
        limit: batchIds.length,
        offset: 0,
        query: {
          operator: 'and',
          conditions: [{ field: 'id', operator: 'in', value: batchIds }],
        },
        timezone,
      });

      const indexMap = new Map(batchIds.map((id, index) => [id, index]));
      const orderedItems = [...response.events.items].sort((a, b) => {
        const aIndex = indexMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const bIndex = indexMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        return aIndex - bIndex;
      });

      return {
        events: {
          ...response.events,
          items: orderedItems,
          hasMore: offset + POST_PAGE_SIZE < frozenPostEventIds.length,
          totalCount: frozenPostEventIds.length,
        },
      };
    },
    initialPageParam: 0,
    getNextPageParam: (_lastPage, allPages) => {
      const nextOffset = allPages.length * POST_PAGE_SIZE;
      return nextOffset < frozenPostEventIds.length ? nextOffset : undefined;
    },
    enabled: shouldFetchPostList,
  })

  // The Scout day order is read with ONE clock per data and per viewer day (review round 2), the rule the Scout page groups by: never a fresh
  // `new Date()` on every render, which could regroup differently from the screen right after midnight.
  const scoutViewerDay = resolveTodayISO(new Date(), timezone)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the viewer's day is the reason to read the clock again
  const scoutNow = useMemo(() => new Date(), [scout.events, timezone, scoutViewerDay])
  const scoutItems = useMemo(() => asScoutEventItems(scoutEventsInDayOrder(scout.events, scoutNow, timezone)), [scout.events, scoutNow, timezone])

  type EventItem = GetEventsQuery['events']['items'][number];
  const items: EventItem[] = isScoutContext
    ? scoutItems
    : isDiscoveryContext
    ? asEventListItems(discovery.items)
    : isHistoryContext
    ? historyEntries
    : isFavoritesContext
    ? (favoritesData?.pages || []).flatMap((page: GetEventsQuery) => page.events.items) ?? []
    : isPostContext
    ? (postData?.pages || []).flatMap((page: GetEventsQuery) => page.events.items) ?? []
    : (data?.pages || []).flatMap((page: GetEventsQuery) => page.events.items) ?? []

  const nav = useContextAwareListNavigation({
    items,
    currentId: currentEventId,
    hasNextPage: isScoutContext ? scout.hasNextPage : isDiscoveryContext ? !!discovery.hasNextPage : isHistoryContext ? false : isFavoritesContext ? !!hasNextFavoritePage : isPostContext ? !!hasNextPostPage : !!hasNextPage,
    isFetchingNextPage: isScoutContext ? scout.isFetchingNextPage : isDiscoveryContext ? discovery.isFetchingNextPage : isHistoryContext ? false : isFavoritesContext ? isFetchingNextFavoritePage : isPostContext ? isFetchingNextPostPage : isFetchingNextPage,
    fetchNextPage: isScoutContext ? scout.fetchNextPage : isDiscoveryContext ? discovery.fetchNextPage : isHistoryContext ? noopFetchNextPage : isFavoritesContext ? fetchNextFavoritePage : isPostContext ? fetchNextPostPage : fetchNextPage,
  })

  // We explicitly declare list context exists ONLY if:
  // 1. We are in the modal (always has list context) OR the URL carries filter context
  // AND
  // 2. The item was actually found in the list (nav.hasContext)
  const isContextValidForRoute = isScoutContext
    ? scout.events.length > 0
    : isDiscoveryContext
    ? hasPinnedDiscoveryList
    : isHistoryContext
    ? historyEntries.length > 0
    : isFavoritesContext
    ? frozenFavoriteIds.length > 0
    : isPostContext
    ? frozenPostEventIds.length > 0
    : (isModal || hasUrlFilters);

  return {
    ...nav,
    hasListContext: isContextValidForRoute && nav.hasContext,
  }
}
