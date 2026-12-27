"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { useFeatureFlagVariant } from "@festgrid/analytics"
import {
  GetDiscoveryDocument,
  useGetMySettingsQuery,
  useRefreshDiscoveryBucketMutation,
  DiscoveryList,
  DiscoverySource,
  type GetDiscoveryQuery,
  type GetEventsQuery,
  type RefreshDiscoveryBucketMutation,
} from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone"
import { useViewerLocationStore } from "@/lib/state/viewer-location-store"
import {
  discoveryViewerKey,
  selectPinnedList,
  selectShownIds,
  useDiscoveryListStore,
} from "@/lib/state/discovery-list-store"

/** The web always sends `limit` (never the server's default of 50): a card counts as discovered when it is returned (PRD FR152). */
export const DISCOVERY_PAGE_SIZE = 10
export const DISCOVERY_FLAG_KEY = "discovery-personalization"
export const DISCOVERY_FLAG_TIMEOUT_MS = 1000

/** The three kinds of request of one list: the first answer, a slice of the pinned ids, the date-order continuation. */
export type DiscoveryPageParam =
  | { kind: "first" }
  | { kind: "ids"; from: number }
  | { kind: "continuation"; offset: number; excludeIds: string[] }

type RefreshOutcome = "changed" | "unchanged" | "failed" | "skipped"

interface LoaderContext {
  list: DiscoveryList
  personalized: boolean
  timezone: string
  viewer: string
  day: string
  coordinate: { latitude: number; longitude: number } | null
}

// ---- per visit state (a full page load starts a new visit and resets both) ----
let visitDay: string | null = null
let rebuildAskedFor: string | null = null

/** For tests only: a new visit. */
export function resetDiscoveryVisitForTests(): void {
  visitDay = null
  rebuildAskedFor = null
}

/** The viewer day of the page load, frozen for the visit (it is part of the cache key). */
function getVisitDay(timezone: string): string {
  if (!visitDay) {
    try {
      visitDay = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date())
    } catch {
      visitDay = new Date().toISOString().slice(0, 10)
    }
  }
  return visitDay
}

const BUCKET_FIELD = {
  [DiscoveryList.Anytime]: "anytime",
  [DiscoveryList.Today]: "today",
  [DiscoveryList.Next_7Days]: "next7",
} as const

const EMPTY_PAGE: GetDiscoveryQuery = { events: { items: [], hasMore: false, totalCount: 0, discovery: null } } as unknown as GetDiscoveryQuery

/** One request of a list; it also keeps the pinned store in step with what it returned (AD-65 rule 4). */
async function loadPage(ctx: LoaderContext, param: DiscoveryPageParam): Promise<GetDiscoveryQuery> {
  const store = useDiscoveryListStore.getState()
  const { list } = ctx

  if (param.kind === "first") {
    const response = await graphqlClient.request<GetDiscoveryQuery>(GetDiscoveryDocument, {
      input: {
        list,
        personalized: ctx.personalized,
        ...(ctx.coordinate ? { latitude: ctx.coordinate.latitude, longitude: ctx.coordinate.longitude } : {}),
      },
      limit: DISCOVERY_PAGE_SIZE,
      offset: 0,
      timezone: ctx.timezone,
    })
    const info = response.events.discovery
    const ids = info && info.source !== DiscoverySource.Date ? info.ids : []
    store.pin(
      list,
      { ids, source: info?.source ?? DiscoverySource.Date, generatedAt: info?.generatedAt ?? null },
      { viewer: ctx.viewer, day: ctx.day, personalized: ctx.personalized },
    )
    if (ids.length > 0) {
      store.markRequested(list, Math.min(DISCOVERY_PAGE_SIZE, ids.length))
    } else {
      // A date-order answer is the first page of the continuation: `entries` stays empty.
      store.appendContinuation(list, response.events.items.map((item) => item.id))
    }
    return response
  }

  if (param.kind === "ids") {
    const pinned = selectPinnedList(store, list, ctx.viewer)
    const slice = pinned?.entries.slice(param.from, param.from + DISCOVERY_PAGE_SIZE).map((entry) => entry.id) ?? []
    if (slice.length === 0) return EMPTY_PAGE
    const response = await graphqlClient.request<GetDiscoveryQuery>(GetDiscoveryDocument, {
      input: { list, ids: slice },
      limit: DISCOVERY_PAGE_SIZE,
      offset: 0,
      timezone: ctx.timezone,
    })
    // The client advances by the ids sent, not by the events returned: a short page is normal (AD-65 rule 2).
    useDiscoveryListStore.getState().markRequested(list, param.from + slice.length)
    return response
  }

  const response = await graphqlClient.request<GetDiscoveryQuery>(GetDiscoveryDocument, {
    input: { list, ...(param.excludeIds.length > 0 ? { excludeIds: param.excludeIds } : {}) },
    limit: DISCOVERY_PAGE_SIZE,
    offset: param.offset,
    timezone: ctx.timezone,
  })
  useDiscoveryListStore.getState().appendContinuation(list, response.events.items.map((item) => item.id))
  return response
}

function nextPageParam(
  list: DiscoveryList,
  viewer: string,
  lastPage: GetDiscoveryQuery,
  lastParam: DiscoveryPageParam,
): DiscoveryPageParam | undefined {
  const pinned = selectPinnedList(useDiscoveryListStore.getState(), list, viewer)
  if (!pinned) return undefined
  // `hasMore` is read from continuation answers only; a first page or an ids slice from a bucket says false and is ignored.
  if (lastParam.kind === "continuation") {
    return lastPage.events.hasMore
      ? { kind: "continuation", offset: lastParam.offset + DISCOVERY_PAGE_SIZE, excludeIds: lastParam.excludeIds }
      : undefined
  }
  if (pinned.entries.length === 0) {
    // The date-order first page is the first page of the continuation.
    return lastPage.events.hasMore ? { kind: "continuation", offset: DISCOVERY_PAGE_SIZE, excludeIds: [] } : undefined
  }
  if (pinned.requestedCount < pinned.entries.length) return { kind: "ids", from: pinned.requestedCount }
  // The continuation starts: `excludeIds` is the pinned entries, frozen now and copied to every later page.
  return { kind: "continuation", offset: pinned.continuation.length, excludeIds: pinned.entries.map((entry) => entry.id) }
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/**
 * The Discovery cards have the item fields of `getEvents` (a test pins the two selections), so one list view takes both. This function
 * compiles only while the two types stay structurally the same: no `as any`, no cast.
 */
export function asEventListItems(items: GetDiscoveryQuery["events"]["items"]): GetEventsQuery["events"]["items"] {
  return items
}

export interface UseDiscoveryEventsOptions {
  /** The list to read; from `useDiscoveryListMode().list`. When omitted the pinned store's `currentList` is read. */
  list?: DiscoveryList
  /** The page passes true. The detail page's Next and Previous pass false: they read the same cache with no new request on mount. */
  enabled?: boolean
}

/**
 * Story 15.7 AC 3 (contracts 4.1, 4.2), the shared contract of Stories 15.8 to 15.10: the one reader of the Discovery list. The page and the
 * detail page's Next and Previous both call it. Cards live in React Query under `['discovery', { viewer, list, day, timezone, personalized }]`
 * (never under `['events']`); the order lives in the pinned store.
 *
 * Frozen visit: no automatic refetch (`staleTime: Infinity`); the list refetches only on a user refresh, a full page load, a user change or
 * a change of the list.
 */
export function useDiscoveryEvents({ list: listOption, enabled = true }: UseDiscoveryEventsOptions = {}) {
  const queryClient = useQueryClient()
  const { session, isLoading: authLoading } = useAuthSession()
  const signedIn = !!session
  const viewer = discoveryViewerKey(session)
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()

  const storeDay = useDiscoveryListStore((state) => state.day)
  const storeCurrentList = useDiscoveryListStore((state) => state.currentList)
  const storePersonalized = useDiscoveryListStore((state) => state.personalized)
  const list: DiscoveryList = listOption ?? (!enabled ? storeCurrentList : null) ?? DiscoveryList.Anytime

  // Location only while the browser already granted it; the page never asks for the position here, and it is not stored or logged.
  const coordinate = useViewerLocationStore((state) => (state.permissionStatus === "granted" ? state.coordinate : null))

  // ---- the control arm (AD-69 rule 2): read only for a signed-in viewer while personalization is available ----
  const settingsQuery = useGetMySettingsQuery(graphqlClient, undefined, { enabled: enabled && signedIn })
  const settingsSettled = !enabled || !signedIn || settingsQuery.status !== "pending"
  const personalizationAvailable = settingsQuery.data?.mySettings?.personalizationAvailable === true
  const flagWanted = enabled && signedIn && settingsSettled && personalizationAvailable
  const flag = useFeatureFlagVariant(DISCOVERY_FLAG_KEY, { timeoutMs: DISCOVERY_FLAG_TIMEOUT_MS, enabled: flagWanted })
  const ready = enabled && !authLoading && timezoneSettled && settingsSettled && flag.settled
  // `control`, or no answer in time, sends personalized: false; `test` sends the default.
  const personalizedNow = flagWanted ? flag.variant === "test" : true
  // Frozen for the visit once the flag settles: a late answer must not refetch the list mid-visit.
  const [frozen, setFrozen] = useState<{ viewer: string; value: boolean } | null>(null)
  if (ready && (!frozen || frozen.viewer !== viewer)) setFrozen({ viewer, value: personalizedNow })
  const personalized = !enabled ? (storePersonalized ?? true) : frozen?.viewer === viewer ? frozen.value : personalizedNow

  const day = !enabled ? (storeDay ?? getVisitDay(timezone)) : getVisitDay(timezone)
  const queryKey = useMemo(
    () => ["discovery", { viewer, list, day, timezone, personalized }] as const,
    [viewer, list, day, timezone, personalized],
  )

  const loaderContext = useRef<LoaderContext>({ list, personalized, timezone, viewer, day, coordinate })
  loaderContext.current = { list, personalized, timezone, viewer, day, coordinate }

  const query = useInfiniteQuery<
    GetDiscoveryQuery,
    Error,
    InfiniteData<GetDiscoveryQuery, DiscoveryPageParam>,
    readonly unknown[],
    DiscoveryPageParam
  >({
    queryKey,
    queryFn: ({ pageParam }) => loadPage(loaderContext.current, pageParam),
    initialPageParam: { kind: "first" },
    getNextPageParam: (lastPage, _allPages, lastParam) => nextPageParam(list, viewer, lastPage, lastParam),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    enabled: ready,
  })

  // Which list the page shows: the detail page reads it to know which pinned list to walk (the link carries nothing else).
  useEffect(() => {
    if (enabled) useDiscoveryListStore.getState().setCurrentList(list)
  }, [enabled, list])

  // ---- a rebuild asked for by the client: once per visit on a stale first answer (AD-65 rule 4, AD-66 rule 5) ----
  const refreshMutation = useRefreshDiscoveryBucketMutation(graphqlClient)
  const [isRebuilding, setIsRebuilding] = useState(false)
  const firstStale = query.data?.pages[0]?.events.discovery?.stale === true
  const mutate = refreshMutation.mutateAsync
  useEffect(() => {
    if (!enabled || !firstStale || !signedIn || !personalizationAvailable || !personalized) return
    if (rebuildAskedFor === viewer) return
    rebuildAskedFor = viewer
    let cancelled = false
    setIsRebuilding(true)
    mutate({
      timezone,
      ...(coordinate ? { latitude: coordinate.latitude, longitude: coordinate.longitude } : {}),
    })
      .then((result: RefreshDiscoveryBucketMutation) => {
        const store = useDiscoveryListStore.getState()
        for (const pinnedList of Object.keys(store.lists) as DiscoveryList[]) {
          const info = result.refreshDiscoveryBucket[BUCKET_FIELD[pinnedList]]
          // A refusal or a DATE answer leaves the list as it is (silent: old list or date order, no error page).
          if (info.source !== DiscoverySource.Date && info.ids.length > 0) {
            store.replaceUpcoming(pinnedList, { ids: info.ids, source: info.source, generatedAt: info.generatedAt })
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsRebuilding(false)
      })
    return () => {
      cancelled = true
    }
    // `coordinate` is read at the moment of the call only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, firstStale, signedIn, personalizationAvailable, personalized, viewer, mutate, timezone])

  // ---- the user's refresh: pull and "Segarkan" run this one function (AC 6) ----
  const refreshing = useRef(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const refreshDiscovery = useCallback(async (): Promise<RefreshOutcome> => {
    if (!enabled || !ready || refreshing.current) return "skipped"
    refreshing.current = true
    setIsRefreshing(true)
    try {
      const before = useDiscoveryListStore.getState()
      const pinnedBefore = selectPinnedList(before, list, viewer)
      const shownBefore = selectShownIds(before, list, viewer)
      // The bucket part that was shown, or for a date-order list its first page.
      const compareCount =
        pinnedBefore && pinnedBefore.entries.length > 0
          ? pinnedBefore.requestedCount
          : Math.min(DISCOVERY_PAGE_SIZE, shownBefore.length)

      if (signedIn && personalizationAvailable && personalized) {
        // A user's own refresh is its own ask; it does not change the once-per-visit accounting of the stale rebuild.
        await mutate({
          timezone,
          ...(coordinate ? { latitude: coordinate.latitude, longitude: coordinate.longitude } : {}),
        })
      }
      // The new ids are applied from the top by the first call that follows (it reads the list the mutation just stored and pins it with
      // `requestedCount: 0` and an empty continuation); nothing is pinned before it succeeds, so a failure keeps the list as it was.
      const page = await loadPage({ ...loaderContext.current }, { kind: "first" })
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<InfiniteData<GetDiscoveryQuery, DiscoveryPageParam>>(queryKey, {
        pages: [page],
        pageParams: [{ kind: "first" }],
      })
      const shownAfter = selectShownIds(useDiscoveryListStore.getState(), list, viewer)
      const same = compareCount > 0 && sameIds(shownBefore.slice(0, compareCount), shownAfter.slice(0, compareCount))
      return same ? "unchanged" : "changed"
    } catch {
      return "failed"
    } finally {
      refreshing.current = false
      setIsRefreshing(false)
    }
  }, [enabled, ready, list, viewer, signedIn, personalizationAvailable, personalized, mutate, timezone, coordinate, queryClient, queryKey])

  const pages = query.data?.pages
  const items = useMemo(() => (pages ?? []).flatMap((page) => page.events.items), [pages])

  return {
    queryKey,
    data: query.data,
    items,
    /** The count of the time window (the title row), from the first answer. */
    totalCount: pages?.[0]?.events.totalCount,
    status: query.status,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    /** "Menyusun daftar Anda…": a rebuild or a user refresh is running (old cards stay). */
    isBuilding: isRebuilding || isRefreshing,
    isRefreshing,
    refreshDiscovery,
  }
}
