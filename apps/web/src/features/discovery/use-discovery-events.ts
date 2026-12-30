"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { useFeatureFlagVariant } from "@festgrid/analytics"
import { ClientError } from "graphql-request"
import {
  GetDiscoveryDocument,
  useGetMySettingsQuery,
  useNextDiscoveryBatchMutation,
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
import { readSeenKeys, recordSeenIds } from "@/lib/state/discovery-seen"
import {
  batchGuard,
  bumpListEpoch,
  claimRebuildAsk,
  discoveryViewerKey,
  dismissedContinuationCount,
  freezePersonalized,
  getFrozenPersonalized,
  getVisitDay,
  listEpoch,
  MAX_NEXT_BATCH_CALLS,
  MAX_PINNED_ENTRIES,
  peekVisitDay,
  selectPinnedList,
  selectShownIds,
  useDiscoveryListStore,
  visitGeneration,
} from "@/lib/state/discovery-list-store"

/** The web always sends `limit` (never the server's default of 50): a card counts as discovered when it is returned (PRD FR152). */
export const DISCOVERY_PAGE_SIZE = 10
export const DISCOVERY_FLAG_KEY = "discovery-personalization"
export const DISCOVERY_FLAG_TIMEOUT_MS = 1000
/** A signed-in viewer's first request waits for `getMySettings` (owner, 2026-12-27); a read that stays pending (offline, paused) ends this wait. */
export const DISCOVERY_SETTINGS_TIMEOUT_MS = 3000
/** Story 15.9 AC 17: the next batch is asked for when this many bucket cards or fewer remain (PRD: "about 20"; an untested start value). */
export const NEXT_BATCH_REMAINING_THRESHOLD = 20

/** The three kinds of request of one list: the first answer, a slice of the pinned ids, the date-order continuation. */
export type DiscoveryPageParam =
  | { kind: "first" }
  | { kind: "ids"; from: number }
  | { kind: "continuation"; offset: number; excludeIds: string[] }

/**
 * `unchangedCollapsed`: the order is what was on screen, but the loaded pages shrank to the first one (the page scrolls back up).
 * `skipped`: it could not start (a refresh or the rebuild runs, or the first load is not done): the page says so.
 * `abandoned`: the visit ended while it ran (a sign-out, an account switch or a reset) or the user moved to another list: nothing is shown for it.
 */
export type RefreshOutcome = "changed" | "unchanged" | "unchangedCollapsed" | "failed" | "skipped" | "abandoned"

interface LoaderContext {
  list: DiscoveryList
  personalized: boolean
  timezone: string
  viewer: string
  day: string
  coordinate: { latitude: number; longitude: number } | null
  /** False for a signed-in viewer known to be on their own list: the shown keys are only for the shared one (FR154). */
  sendSeen: boolean
}

// The visit's state lives in the pinned store module (`visitGeneration`, the visit day, the rebuild ask, the frozen arm and the per-list
// order epochs) and is emptied by its `clear()`: sign-out, an account switch and the reset all start a new visit.

/** For tests only: a new visit (the same as the store's `clear()`). */
export function resetDiscoveryVisitForTests(): void {
  useDiscoveryListStore.getState().clear()
}

/** What a request answers when it began under an order that has since been replaced: no cards, nothing counted (see `loadPage`). */
type DiscoveryPage = GetDiscoveryQuery & { staleRequest?: true }
const staleRequestPage = (): DiscoveryPage =>
  ({ events: { items: [], hasMore: false, totalCount: 0, discovery: null }, staleRequest: true }) as unknown as DiscoveryPage

const BUCKET_FIELD = {
  [DiscoveryList.Anytime]: "anytime",
  [DiscoveryList.Today]: "today",
  [DiscoveryList.Next_7Days]: "next7",
} as const

const EMPTY_PAGE: GetDiscoveryQuery = { events: { items: [], hasMore: false, totalCount: 0, discovery: null } } as unknown as GetDiscoveryQuery

/** The pinned list of this viewer is the shared one (signed out, or not personalized): its cards are remembered on the device. */
function isSharedList(list: DiscoveryList, viewer: string): boolean {
  return selectPinnedList(useDiscoveryListStore.getState(), list, viewer)?.entries[0]?.source === DiscoverySource.Anonymous
}

const recordShown = (response: GetDiscoveryQuery) => recordSeenIds(response.events.items.map((item) => item.id))

/**
 * The web is deployed a few minutes before the API, and an API can be rolled back: one that does not know `DiscoveryInput.seen` refuses the whole
 * request. Only that refusal; every other error is the request's own.
 */
function isSeenUnknownToApi(error: unknown): boolean {
  return error instanceof ClientError && (error.response.errors ?? []).some((e) => e.message.includes('Field "seen" is not defined by type "DiscoveryInput"'))
}

/**
 * One request of a list; it also keeps the pinned store in step with what it returned (AD-65 rule 4).
 *
 * A request writes its counts (`markRequested`, `appendContinuation`) only while the order it began under is still the pinned one: the order
 * epoch of its own list (a user refresh or a rebuild replaced it) and the visit (`clear()`) must be unchanged. Otherwise it answers no cards
 * (`staleRequest`) and counts nothing; `nextPageParam` then asks again from the current order, so no card is lost or doubled.
 * `supersede` is the user's refresh: it is the one that replaces the order, so it bumps the epoch instead of checking it.
 */
async function loadPage(ctx: LoaderContext, param: DiscoveryPageParam, supersede = false): Promise<GetDiscoveryQuery> {
  const store = useDiscoveryListStore.getState()
  const { list, viewer } = ctx
  const generation = visitGeneration()
  const epoch = listEpoch(viewer, list)
  const sameVisit = () => generation === visitGeneration()
  const stale = () => !sameVisit() || (!supersede && epoch !== listEpoch(viewer, list))

  if (param.kind === "first") {
    // FR154: what this device has been shown goes with the first call only; the server orders the shared list with it and stores nothing.
    const seen = ctx.personalized && ctx.sendSeen ? readSeenKeys() : []
    const askFirst = (keys: string[]) =>
      graphqlClient.request<GetDiscoveryQuery>(GetDiscoveryDocument, {
        input: {
          list,
          personalized: ctx.personalized,
          ...(keys.length > 0 ? { seen: keys } : {}),
          ...(ctx.coordinate ? { latitude: ctx.coordinate.latitude, longitude: ctx.coordinate.longitude } : {}),
        },
        limit: DISCOVERY_PAGE_SIZE,
        offset: 0,
        timezone: ctx.timezone,
      })
    let response: GetDiscoveryQuery
    try {
      response = await askFirst(seen)
    } catch (error) {
      if (seen.length === 0 || !isSeenUnknownToApi(error)) throw error
      response = await askFirst([])
    }
    // A stale first request answers no cards, like the other two kinds: `nextPageParam` then asks again from the order that is pinned now.
    if (stale()) return staleRequestPage()
    if (supersede) bumpListEpoch(viewer, list)
    const info = response.events.discovery
    const ids = info && info.source !== DiscoverySource.Date ? info.ids : []
    store.pin(
      list,
      { ids, source: info?.source ?? DiscoverySource.Date, generatedAt: info?.generatedAt ?? null },
      { viewer: ctx.viewer, day: ctx.day, personalized: ctx.personalized, timezone: ctx.timezone },
    )
    if (ids.length > 0) {
      store.markRequested(list, Math.min(DISCOVERY_PAGE_SIZE, ids.length))
    } else {
      // A date-order answer is the first page of the continuation: `entries` stays empty.
      store.appendContinuation(list, response.events.items.map((item) => item.id))
    }
    if (info?.source === DiscoverySource.Anonymous) recordShown(response)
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
    if (stale()) return staleRequestPage()
    // The client advances by the ids sent, not by the events returned: a short page is normal (AD-65 rule 2).
    useDiscoveryListStore.getState().markRequested(list, param.from + slice.length)
    if (isSharedList(list, viewer)) recordShown(response)
    return response
  }

  const response = await graphqlClient.request<GetDiscoveryQuery>(GetDiscoveryDocument, {
    input: { list, ...(param.excludeIds.length > 0 ? { excludeIds: param.excludeIds } : {}) },
    limit: DISCOVERY_PAGE_SIZE,
    offset: param.offset,
    timezone: ctx.timezone,
  })
  if (stale()) return staleRequestPage()
  useDiscoveryListStore.getState().appendContinuation(list, response.events.items.map((item) => item.id))
  if (isSharedList(list, viewer)) recordShown(response)
  return response
}

function nextPageParam(
  list: DiscoveryList,
  viewer: string,
  lastPage: GetDiscoveryQuery,
  lastParam: DiscoveryPageParam,
): DiscoveryPageParam | undefined {
  const pinned = selectPinnedList(useDiscoveryListStore.getState(), list, viewer)
  // A first request that went stale before anything was pinned asks for a first answer again.
  if (!pinned) return (lastPage as DiscoveryPage).staleRequest === true && lastParam.kind === "first" ? { kind: "first" } : undefined
  // A request that began under an older order answered no cards and counted nothing: ask again from the order that is pinned now.
  const wasStale = (lastPage as DiscoveryPage).staleRequest === true
  // `hasMore` is read from continuation answers only; a first page or an ids slice from a bucket says false and is ignored.
  // Story 15.8: a dismissed continuation card has left the server's date order, so the offset is lowered by one for each (Undo raises it).
  const dismissedInContinuation = dismissedContinuationCount(useDiscoveryListStore.getState(), list, viewer)
  if (lastParam.kind === "continuation" && !wasStale) {
    return lastPage.events.hasMore
      ? {
          kind: "continuation",
          // The continuation cards loaded so far, less those that left the server's order (a dismissed card; Undo puts it back). Not
          // `lastParam.offset + 10`: it would keep the correction of a card whose Undo came later.
          offset: Math.max(0, pinned.continuation.length - dismissedInContinuation),
          excludeIds: lastParam.excludeIds,
        }
      : undefined
  }
  if (pinned.entries.length === 0) {
    // The date-order first page is the first page of the continuation.
    if (wasStale) return { kind: "continuation", offset: Math.max(0, pinned.continuation.length - dismissedInContinuation), excludeIds: [] }
    return lastPage.events.hasMore
      ? {
          kind: "continuation",
          offset: dismissedInContinuation === 0 ? DISCOVERY_PAGE_SIZE : Math.max(0, pinned.continuation.length - dismissedInContinuation),
          excludeIds: [],
        }
      : undefined
  }
  if (pinned.requestedCount < pinned.entries.length) return { kind: "ids", from: pinned.requestedCount }
  // The continuation starts: `excludeIds` is the pinned entries, frozen now and copied to every later page.
  return {
    kind: "continuation",
    offset: Math.max(0, pinned.continuation.length - dismissedInContinuation),
    excludeIds: pinned.entries.map((entry) => entry.id),
  }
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
  /** How long a signed-in viewer's first request waits for `getMySettings` (default `DISCOVERY_SETTINGS_TIMEOUT_MS`); tests pass a short one. */
  settingsTimeoutMs?: number
}

/**
 * Story 15.7 AC 3 (contracts 4.1, 4.2), the shared contract of Stories 15.8 to 15.10: the one reader of the Discovery list. The page and the
 * detail page's Next and Previous both call it. Cards live in React Query under `['discovery', { viewer, list, day, timezone, personalized }]`
 * (never under `['events']`); the order lives in the pinned store.
 *
 * Frozen visit: no automatic refetch (`staleTime: Infinity`); the list refetches only on a user refresh, a full page load, a user change or
 * a change of the list.
 */
export function useDiscoveryEvents({ list: listOption, enabled = true, settingsTimeoutMs = DISCOVERY_SETTINGS_TIMEOUT_MS }: UseDiscoveryEventsOptions = {}) {
  const queryClient = useQueryClient()
  const { session, isLoading: authLoading } = useAuthSession()
  const signedIn = !!session
  const viewer = discoveryViewerKey(session)
  const { timezone: viewerTimezone, settled: timezoneSettled } = useViewerTimezoneState()
  // The detail page (`enabled: false`) takes the zone of the visit from the pinned store, so its key is the page's key even when its own zone
  // settles differently or later.
  const storeTimezone = useDiscoveryListStore((state) => state.timezone)
  const timezone = !enabled ? (storeTimezone ?? viewerTimezone) : viewerTimezone

  const storeDay = useDiscoveryListStore((state) => state.day)
  const storeCurrentList = useDiscoveryListStore((state) => state.currentList)
  const storePersonalized = useDiscoveryListStore((state) => state.personalized)
  const list: DiscoveryList = listOption ?? (!enabled ? storeCurrentList : null) ?? DiscoveryList.Anytime

  // Location only while the browser already granted it; the page never asks for the position here, and it is not stored or logged.
  const coordinate = useViewerLocationStore((state) => (state.permissionStatus === "granted" ? state.coordinate : null))

  // ---- the control arm (AD-69 rule 2): read only for a signed-in viewer while personalization is available ----
  // A signed-in viewer's first request waits for the settings answer (owner, 2026-12-27, AC 12 amended): it says whether a control arm exists, so
  // with the switch off it still costs one serial request. The wait has an end: a read that stays pending (offline, paused) is treated as
  // "not available" after `settingsTimeoutMs`. A signed-out visitor never waits.
  const settingsQuery = useGetMySettingsQuery(graphqlClient, undefined, { enabled: enabled && signedIn })
  const [settingsGaveUp, setSettingsGaveUp] = useState(false)
  const storeViewer = useDiscoveryListStore((state) => state.viewer)
  const visitStarted = enabled && storeViewer === viewer && storePersonalized != null
  // A cached "opted out" that is being read again before a visit starts (right after the consent screen) is not an answer yet: taking it would
  // skip the flag for a viewer who has just opted in. `enabled` comes first so a hook that is off (the detail page) does not subscribe to `isFetching`.
  const rereadingOptOut = enabled && !visitStarted && settingsQuery.isFetching && settingsQuery.data?.mySettings?.personalizationEnabled === false
  const settingsPending = enabled && signedIn && (settingsQuery.status === "pending" || rereadingOptOut)
  useEffect(() => {
    if (!settingsPending) {
      setSettingsGaveUp(false)
      return undefined
    }
    const timer = setTimeout(() => setSettingsGaveUp(true), settingsTimeoutMs)
    return () => clearTimeout(timer)
  }, [settingsPending, settingsTimeoutMs])
  const settingsSettled = !settingsPending || settingsGaveUp
  const personalizationAvailable = settingsQuery.data?.mySettings?.personalizationAvailable === true
  // A visit whose first request has been sent (the store holds this viewer's pin and its arm) keeps that arm for the whole visit: a settings
  // answer that comes after the wait neither reads the flag nor changes the key (15.7: the visit is frozen; review 2 item 1).
  // The flag read stays on once it began before the visit started (a flag that is still being read keeps its settled state); it is never begun
  // after the first request has gone.
  const flagLatch = useRef<string | null>(null)
  const latchKey = `${viewer}:${visitGeneration()}`
  // A viewer who is opted out has no personal order to compare with: the flag is not read, and they get the shared list (FR154).
  const personalizationSetting = settingsQuery.data?.mySettings?.personalizationEnabled
  const flagWanted =
    enabled && signedIn && settingsSettled && personalizationAvailable && personalizationSetting !== false && (!visitStarted || flagLatch.current === latchKey)
  if (flagWanted) flagLatch.current = latchKey
  const flag = useFeatureFlagVariant(DISCOVERY_FLAG_KEY, { timeoutMs: DISCOVERY_FLAG_TIMEOUT_MS, enabled: flagWanted })
  // Frozen for the visit (kept with the pinned store's visit state, emptied by its `clear()`): a late flag answer must not refetch the list
  // mid-visit, and leaving Discovery and coming back must not either (AC 12, AC 10). Once frozen, nothing waits for the flag again.
  const frozenPersonalized = getFrozenPersonalized(viewer)
  const ready = enabled && !authLoading && timezoneSettled && settingsSettled && (flag.settled || frozenPersonalized !== undefined || visitStarted)
  // Only the answer `control` sends personalized: false (date order). `test`, and no answer in time (`variant: null`, a timeout), send the default:
  // an opted-in user stays on the personal order when the flag does not load (Story 17.1a AC 14, AD-69 rule 2 amended).
  const personalizedNow = flagWanted ? flag.variant !== "control" : true
  // The arm is frozen once the first request may go (also when the wait ended by timeout: a late answer then changes nothing for this visit),
  // but not from a settings read that ended in an error: that visit sends the test arm without freezing it. Frozen in an effect (a render that is discarded must not freeze it), together with the visit day.
  const settingsAnswered = !signedIn || settingsQuery.status !== "error"
  // A `clear()` with the page mounted and the viewer unchanged (personalization switched off or on, a reset on the Privacy page) starts a new visit:
  // the generation is a dependency of both freezing effects, so the arm and the day are frozen again and a late flag or the midnight change cannot
  // alter the query key mid-visit. The store's `clear()` also sets state, which re-renders this hook, so the value is read fresh.
  const generation = visitGeneration()
  useEffect(() => {
    if (ready && settingsAnswered && getFrozenPersonalized(viewer) === undefined) freezePersonalized(viewer, personalizedNow)
  }, [ready, settingsAnswered, viewer, personalizedNow, generation])
  const personalized = !enabled ? (storePersonalized ?? true) : (frozenPersonalized ?? (visitStarted ? storePersonalized : personalizedNow))

  // The day is frozen only once the viewer's zone has settled (before that the zone is a guess); the query is off until then.
  const day = !enabled ? (storeDay ?? (timezoneSettled ? peekVisitDay(timezone) : "")) : timezoneSettled ? peekVisitDay(timezone) : ""
  useEffect(() => {
    if (enabled && timezoneSettled) getVisitDay(timezone)
  }, [enabled, timezoneSettled, timezone, generation])
  const queryKey = useMemo(
    () => ["discovery", { viewer, list, day, timezone, personalized }] as const,
    [viewer, list, day, timezone, personalized],
  )

  // Unknown settings (still pending, failed) may send the keys: the server ignores them for an own list and stores nothing.
  const sendSeen = !(signedIn && personalizationAvailable && personalizationSetting === true)
  const loaderContext = useRef<LoaderContext>({ list, personalized, timezone, viewer, day, coordinate, sendSeen })
  loaderContext.current = { list, personalized, timezone, viewer, day, coordinate, sendSeen }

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
  // It runs again when the store's value changes: a `clear()` (sign-out, account switch, reset) empties it while the page stays mounted.
  useEffect(() => {
    if (enabled && storeCurrentList !== list) useDiscoveryListStore.getState().setCurrentList(list)
  }, [enabled, list, storeCurrentList])

  // ---- a rebuild asked for by the client: once per visit on a stale first answer (AD-65 rule 4, AD-66 rule 5) ----
  // The guard is per visit and viewer, not per list: one mutation rebuilds all three buckets, and a user refresh never counts against it.
  const refreshing = useRef(false)
  const refreshMutation = useRefreshDiscoveryBucketMutation(graphqlClient)
  const [isRebuilding, setIsRebuilding] = useState(false)
  const rebuilding = useRef(false)
  const firstStale = query.data?.pages[0]?.events.discovery?.stale === true
  const mutate = refreshMutation.mutateAsync
  useEffect(() => {
    if (!enabled || !firstStale || !signedIn || !personalizationAvailable || !personalized) return
    // A user refresh runs: it has its own ask, and the rebuild would be a second `refreshDiscoveryBucket` beside it.
    if (refreshing.current) return
    if (!claimRebuildAsk(viewer)) return
    rebuilding.current = true
    setIsRebuilding(true)
    // What the order was when the rebuild was asked for: its answer is applied only to a list whose order is still that one.
    const generation = visitGeneration()
    const startEpochs = new Map(
      (Object.keys(useDiscoveryListStore.getState().lists) as DiscoveryList[]).map((pinnedList) => [pinnedList, listEpoch(viewer, pinnedList)]),
    )
    mutate({
      timezone,
      ...(coordinate ? { latitude: coordinate.latitude, longitude: coordinate.longitude } : {}),
    })
      .then((result: RefreshDiscoveryBucketMutation) => {
        // The visit ended (sign-out, account switch, reset) or the store belongs to another viewer now: the answer is not for these lists.
        if (generation !== visitGeneration()) return
        const store = useDiscoveryListStore.getState()
        if (store.viewer !== viewer) return
        for (const pinnedList of Object.keys(store.lists) as DiscoveryList[]) {
          // A user refresh pinned a newer order of this list meanwhile.
          if (listEpoch(viewer, pinnedList) !== (startEpochs.get(pinnedList) ?? 0)) continue
          const info = result.refreshDiscoveryBucket[BUCKET_FIELD[pinnedList]]
          // A refusal or a DATE answer leaves the list as it is (silent: old list or date order, no error page).
          if (info.source === DiscoverySource.Date || info.ids.length === 0) continue
          const canReplace = (selectPinnedList(store, pinnedList, viewer)?.continuation.length ?? 0) === 0
          store.replaceUpcoming(pinnedList, { ids: info.ids, source: info.source, generatedAt: info.generatedAt })
          // The upcoming ids changed: a slice or continuation request still in flight began under the old ones and must not count itself.
          if (canReplace) bumpListEpoch(viewer, pinnedList)
        }
      })
      .catch(() => undefined)
      .finally(() => {
        // Always cleared: a dependency change or a StrictMode double run must not leave the chip up and the pull off.
        rebuilding.current = false
        setIsRebuilding(false)
      })
    // `coordinate` is read at the moment of the call only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, firstStale, signedIn, personalizationAvailable, personalized, viewer, mutate, timezone])

  // ---- the user's refresh: pull and "Segarkan" run this one function (AC 6) ----
  const [isRefreshing, setIsRefreshing] = useState(false)
  const latestKeyId = useRef("")
  latestKeyId.current = JSON.stringify(queryKey)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const firstLoaded = query.status === "success"
  const refreshDiscovery = useCallback(async (): Promise<RefreshOutcome> => {
    // A second refresh cannot start while one runs or while the automatic rebuild of a stale list runs (AC 6).
    if (!enabled || !ready || !firstLoaded || refreshing.current || rebuilding.current) return "skipped"
    refreshing.current = true
    setIsRefreshing(true)
    // Everything the refresh works on is captured now, before any `await`: the list, the viewer, the cache key and the visit. A time filter that
    // changes or a sign-out that happens while the mutation runs must not pin another list or write into another key.
    const context: LoaderContext = { ...loaderContext.current }
    const keyAtStart = queryKey
    const keyIdAtStart = JSON.stringify(queryKey)
    const generation = visitGeneration()
    try {
      const before = useDiscoveryListStore.getState()
      const pinnedBefore = selectPinnedList(before, list, viewer)
      const shownBefore = selectShownIds(before, list, viewer)
      // The bucket part that was shown, or for a date-order list its first page.
      // `requestedCount` counts dismissed entries too, while `shownBefore` and `shownAfter` leave them out: cap it by what was shown.
      const compareCount = Math.min(
        pinnedBefore && pinnedBefore.entries.length > 0 ? pinnedBefore.requestedCount : DISCOVERY_PAGE_SIZE,
        shownBefore.length,
      )

      if (signedIn && personalizationAvailable && personalized) {
        // A user's own refresh is its own ask; it does not change the once-per-visit accounting of the stale rebuild.
        await mutate({
          timezone,
          ...(coordinate ? { latitude: coordinate.latitude, longitude: coordinate.longitude } : {}),
        })
        if (generation !== visitGeneration()) return "abandoned"
      }
      // The new ids are applied from the top by the first call that follows (it reads the list the mutation just stored and pins it with
      // `requestedCount: 0` and an empty continuation); nothing is pinned before it succeeds, so a failure keeps the list as it was.
      const pagesBefore = queryClient.getQueryData<InfiniteData<GetDiscoveryQuery, DiscoveryPageParam>>(keyAtStart)?.pages.length ?? 0
      const page = await loadPage(context, { kind: "first" }, true)
      // `loadPage` writes nothing once the visit has ended; then the cache is left alone too.
      if (generation !== visitGeneration()) return "abandoned"
      await queryClient.cancelQueries({ queryKey: keyAtStart })
      if (generation !== visitGeneration()) return "abandoned"
      queryClient.setQueryData<InfiniteData<GetDiscoveryQuery, DiscoveryPageParam>>(keyAtStart, {
        pages: [page],
        pageParams: [{ kind: "first" }],
      })
      // The user moved to another list while it ran: the list they left is refreshed consistently (order and cards together), but no toast or
      // scroll belongs to the page they are on now.
      // The list mode turned off (a filter was typed) meanwhile: the key does not change then, but no toast or scroll belongs to the page.
      if (latestKeyId.current !== keyIdAtStart || !enabledRef.current) return "abandoned"
      const shownAfter = selectShownIds(useDiscoveryListStore.getState(), list, viewer)
      // Two empty lists are unchanged; a non-empty list is compared over the part that was on screen.
      const same =
        compareCount > 0
          ? sameIds(shownBefore.slice(0, compareCount), shownAfter.slice(0, compareCount))
          : shownBefore.length === 0 && shownAfter.length === 0
      if (!same) return "changed"
      return pagesBefore > 1 ? "unchangedCollapsed" : "unchanged"
    } catch {
      return "failed"
    } finally {
      refreshing.current = false
      setIsRefreshing(false)
    }
  }, [enabled, ready, firstLoaded, list, viewer, signedIn, personalizationAvailable, personalized, mutate, timezone, coordinate, queryClient, queryKey])

  // ---- the next batch (Story 15.9, AD-66 rule 8): once per crossing of "about 20 bucket cards remain", twice per visit and list ----
  // The counter and the give-up last for the visit and list: a user refresh does not give two more calls (owner 2026-12-27).
  // Non-Blocking: no overlay, no toast, no error. A refused, empty or failed answer appends nothing and is not asked again in this visit; the
  // list then goes on in date order (the continuation freezes `excludeIds`).
  const batchRemaining = useDiscoveryListStore((state) => {
    const pinned = selectPinnedList(state, list, viewer)
    return pinned && pinned.entries.length > 0 && pinned.continuation.length === 0 ? pinned.entries.length - pinned.requestedCount : null
  })
  const batchCalls = useDiscoveryListStore((state) => selectPinnedList(state, list, viewer)?.nextBatchCalls ?? 0)
  const batchMutation = useNextDiscoveryBatchMutation(graphqlClient)
  const batchMutate = batchMutation.mutateAsync
  const batchReady = enabled && ready && signedIn && personalizationAvailable && personalized && query.status === "success"
  const batchBusy = isRebuilding || isRefreshing
  // Changes when a call ends: the effect has no other input that does (review round 2), so a call that was refused for an earlier call still
  // in flight, or the end of a rebuild, would otherwise never ask again.
  const [batchTick, setBatchTick] = useState(0)
  useEffect(() => {
    // The rebuild and the user refresh are ordered before a batch: the refs are set by the effects above in this same commit, before the
    // state that mirrors them is, so a batch cannot start beside them and have its answer bump the epoch under their result.
    if (!batchReady || batchBusy || rebuilding.current || refreshing.current) return
    // The remaining count is above the threshold again (or the list has no bucket part): the next crossing may ask.
    if (batchRemaining === null || batchRemaining > NEXT_BATCH_REMAINING_THRESHOLD) {
      batchGuard.resetCrossing(viewer, list)
      return
    }
    // Once per crossing: a small answer that leaves the count at or under the threshold is not a new crossing.
    if (batchGuard.crossingUsed(viewer, list) || batchCalls >= MAX_NEXT_BATCH_CALLS || batchGuard.hasGivenUp(viewer, list)) return
    const store = useDiscoveryListStore.getState()
    const pinned = selectPinnedList(store, list, viewer)
    // Nothing can be added past the cut, and the shared list has no next batch (it already holds every event): no call is spent.
    if (!pinned || pinned.entries.length >= MAX_PINNED_ENTRIES || isSharedList(list, viewer)) return
    if (!batchGuard.begin(viewer, list)) return
    if (!store.claimNextBatchCall(list)) {
      batchGuard.release(viewer, list)
      return
    }
    batchGuard.useCrossing(viewer, list)
    const generation = visitGeneration()
    const epoch = listEpoch(viewer, list)
    const coordinate = loaderContext.current.coordinate
    batchMutate({
      list,
      timezone,
      excludeIds: pinned.entries.map((entry) => entry.id),
      ...(coordinate ? { latitude: coordinate.latitude, longitude: coordinate.longitude } : {}),
    })
      .then((result) => {
        // The visit ended, the store belongs to another viewer now, or the order was replaced meanwhile: the answer is not for this list any
        // more. The call is spent and stays counted; the crossing is opened again so the new order may use the call that is left (an answer
        // that is lost is not the visit's give-up).
        if (generation !== visitGeneration()) return
        if (useDiscoveryListStore.getState().viewer !== viewer || epoch !== listEpoch(viewer, list)) {
          batchGuard.resetCrossing(viewer, list)
          return
        }
        const before = selectPinnedList(useDiscoveryListStore.getState(), list, viewer)?.entries.length ?? 0
        useDiscoveryListStore.getState().appendBatch(list, result.nextDiscoveryBatch)
        const after = selectPinnedList(useDiscoveryListStore.getState(), list, viewer)?.entries.length ?? 0
        if (after === before) batchGuard.giveUp(viewer, list)
        // The entries grew: a slice or continuation request still in flight began under the old ones (a continuation would freeze `excludeIds`
        // without the new ids) and must not count itself; `nextPageParam` asks again from the order that is pinned now.
        else bumpListEpoch(viewer, list)
      })
      .catch(() => {
        if (generation === visitGeneration()) batchGuard.giveUp(viewer, list)
      })
      .finally(() => {
        if (generation === visitGeneration()) {
          batchGuard.release(viewer, list)
          setBatchTick((tick) => tick + 1)
        }
      })
  }, [batchReady, batchBusy, batchRemaining, batchCalls, batchTick, viewer, list, batchMutate, timezone, rebuilding, refreshing])

  // Story 15.8: a dismissed card leaves the list at once (the id stays pinned, so Undo puts it back in place); the server drops it on every read.
  const dismissedIds = useDiscoveryListStore((state) => state.dismissedIds)
  const pages = query.data?.pages
  // One card per id, first one kept: a page fetched while a dismissal was not yet stored can answer the card that was last shown once more (the
  // continuation `offset` is lowered at once by `dismiss()`, the server's order changes only when the save lands), and the flat map of pages
  // would show it twice (review 2026-12-27).
  const allItems = useMemo(() => {
    const seen = new Set<string>()
    return (pages ?? []).flatMap((page) => page.events.items).filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)))
  }, [pages])
  const items = useMemo(
    () => (dismissedIds.length === 0 ? allItems : allItems.filter((item) => !dismissedIds.includes(item.id))),
    [allItems, dismissedIds],
  )
  const dismissedShown = allItems.length - items.length

  // Every loaded card is dismissed but more pages exist: the list view would draw the empty state and no sentinel, so nothing would ask for the
  // next page. Ask for it here (one at a time; `isFetchingNextPage` holds the next ask until this one is answered).
  const { fetchNextPage: loadMore, hasNextPage: moreAvailable, isFetchingNextPage: loadingMore } = query
  const nothingLeftToShow = items.length === 0 && allItems.length > 0
  // The ask is made again only after the last one added a card (a new id): a failed or empty answer, or one that only repeats dismissed cards
  // (the saves are still in flight), must not start a loop. A failed fetch also stops it (`isFetchNextPageError`).
  const lastAskedAt = useRef(-1)
  const loadMoreFailed = query.isFetchNextPageError
  useEffect(() => {
    if (!nothingLeftToShow) {
      lastAskedAt.current = -1
      return
    }
    if (enabled && moreAvailable && !loadingMore && !loadMoreFailed && lastAskedAt.current !== allItems.length) {
      lastAskedAt.current = allItems.length
      void loadMore()
    }
  }, [enabled, nothingLeftToShow, moreAvailable, loadingMore, loadMoreFailed, loadMore, allItems.length])

  return {
    queryKey,
    data: query.data,
    items,
    /** The count of the time window (the title row), from the first answer. */
    totalCount: pages?.[0]?.events.totalCount === undefined ? undefined : Math.max(0, pages[0]!.events.totalCount - dismissedShown),
    status: query.status,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    /** "Menyusun daftar Anda…": a rebuild or a user refresh is running (old cards stay). */
    isBuilding: isRebuilding || isRefreshing,
    isRefreshing,
    refreshDiscovery,
    /** Story 15.8: the server switch (AD-69 rule 1) as `getMySettings` says it; false for a signed-out viewer and while the read is pending. */
    personalizationAvailable,
  }
}
