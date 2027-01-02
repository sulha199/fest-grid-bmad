'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { resolveTodayISO } from '@festgrid/domain/events'
import {
  buildScoutListKey,
  canCheckScoutList,
  deriveScoutListInputs,
  evaluateScoutEntry,
  isHeldScoutListCurrent,
  isScoutPositionWaitOver,
  isUsableCoordinates,
  pickScoutAnchor,
  shouldRefreshDevicePosition,
  SCOUT_CARD_PAGE_SIZE,
  type ScoutFilterProblem,
  type ScoutListInputs,
  type ScoutPlaces,
} from '@festgrid/domain/scout'
import type { ScoutFilter } from '@festgrid/shared-types'
import { useAuthSession } from '@/components/providers/auth-session-provider'
import { useViewerTimezoneState } from '@/features/events/use-viewer-timezone'
import { useViewerLocation } from '@/lib/hooks/useViewerLocation'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import {
  hashScoutListKey,
  peekScoutListHash,
  readScoutListEntry,
  removeScoutListEntry,
  scoutListGeneration,
  useScoutListStore,
  type ScoutListRequest,
} from '@/lib/state/scout-list-store'
import { readScoutCardPage, readScoutIdBlock } from './scout-list-requests'
import { MAX_EMPTY_SLICES, scoutListQueryKey, useScoutListPages, type ScoutListPage, type ScoutListPages } from './use-scout-list-pages'

export type { ScoutListPages } from './use-scout-list-pages'

/**
 * How long a filter that waits for the device position waits before it counts as `DEVICE_POSITION_MISSING` (AC 16, AD-73 rule 3). The hook's own
 * time limit: a start value, untested on purpose.
 */
export const SCOUT_POSITION_WAIT_MS = 5000

/**
 * The longest one check may take (reads and position refresh together) before it is given up as failed and the next trigger may run. The hook's
 * own time limit: a start value, like the wait above.
 */
export const SCOUT_CHECK_TIMEOUT_MS = 30_000

/**
 * The longest a replacement spends loading card slices down to its anchor. Below `SCOUT_CHECK_TIMEOUT_MS`, so a deep anchor on a slow network
 * never makes the whole check time out: past it the swap goes ahead with the slices loaded so far and no anchor (the top of the new list).
 */
export const SCOUT_ANCHOR_LOAD_MS = 10_000

/** The most card slices a replacement loads to reach its anchor: ceil(1000 / 20). */
const MAX_ANCHOR_READS = 50

/** waiting: filters, zone or position not settled. */
export type ScoutListStatus = 'waiting' | 'loading' | 'ready' | 'error' | 'offline'

export interface UseScoutListInput {
  /** `null` = still loading. */
  filters: ScoutFilter[] | null
  /** The user's ACTIVE saved locations; `null` = still loading. */
  savedLocations: ScoutPlaces['savedLocations'] | null
  /**
   * Owner decision 2026-12-29 (contracts 8.2): the id of the topmost visible card, read when a background search replaces the list. A getter,
   * so the page does not re-render the hook as it scrolls.
   */
  getTopVisibleEventId?: () => string | null
  /**
   * Called just before the cards on screen are replaced (a background search, or a first slice read again), while the old ones are still
   * drawn, so the page can keep the card the user is looking at in place (Story 16.10, `useHoldCardsOnSwap`).
   */
  onBeforeSwap?: () => void
}

export type UseScoutListResult = ScoutListPages & {
  status: ScoutListStatus
  problems: ReadonlyMap<string, ScoutFilterProblem>
  retry(): void
}

type Trigger = 'open' | 'return' | 'online'

type Derived = ScoutListInputs<ScoutFilter>

const usesDevicePosition = (filters: readonly ScoutFilter[]) => filters.some((filter) => filter.location?.kind === 'CURRENT_POSITION')

/** Runs one check, giving it up after `ms`: a read or a position refresh that never answers must not keep every later trigger out. */
async function settleWithin(work: Promise<void>, ms: number): Promise<'done' | 'failed' | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms)
  })
  try {
    return await Promise.race([work.then(() => 'done' as const), limit])
  } catch {
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Story 16.9 (AD-72, contracts 8.2): the Scout list, kept on the device and re-checked. The page (Story 16.10) hands in the filters and saved
 * locations it loaded; the hook reads the zone and the device position itself. No analytics event, log line, URL or storage value holds a
 * filter, place, position, keyword or id list (AD-73 rule 10). The first slice of cards is both the draw and the check of a valid list.
 */
export function useScoutList(input: UseScoutListInput): UseScoutListResult {
  const { filters, savedLocations, getTopVisibleEventId, onBeforeSwap } = input
  const { session } = useAuthSession()
  const userId = session?.user?.id ?? null
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()
  const { captureExplicit } = useViewerLocation()
  const coordinate = useViewerLocationStore((state) => state.coordinate)
  const permission = useViewerLocationStore((state) => state.permissionStatus)
  const queryClient = useQueryClient()

  const [waitOver, setWaitOver] = useState(false)
  const derived = useMemo(
    () => (filters && savedLocations ? deriveScoutListInputs({ filters, savedLocations, coordinate, permission, waitOver }) : null),
    [filters, savedLocations, coordinate, permission, waitOver],
  )
  const waiting = derived !== null && derived.needsDevice && !waitOver

  // The wait for the device position ends at the hook's own limit (one timer, not a poll); it restarts only after nobody awaits a position.
  const waitStartedAt = useRef<number | null>(null)
  const needsDevice = derived?.needsDevice ?? false
  useEffect(() => {
    if (!needsDevice) {
      waitStartedAt.current = null
      setWaitOver(false)
      return
    }
    waitStartedAt.current ??= Date.now()
    const startedAt = waitStartedAt.current
    const now = Date.now()
    // The rule is the domain's (`isScoutPositionWaitOver`); this hook only sets the timer for what is left of it.
    if (isScoutPositionWaitOver({ waitStartedAt: startedAt, now, waitMs: SCOUT_POSITION_WAIT_MS })) {
      setWaitOver(true)
      return
    }
    // The delay is clamped to the limit, so a clock that moved back cannot stretch it; when the timer fires the wait is over, whatever the clock says now.
    const timer = setTimeout(() => setWaitOver(true), Math.min(SCOUT_POSITION_WAIT_MS, SCOUT_POSITION_WAIT_MS - (now - startedAt)))
    return () => clearTimeout(timer)
  }, [needsDevice])

  // The key text holds places: it stays in memory; only its SHA-256 can leave it (and then only into the entry on the device).
  const keyText = useMemo(
    () => (derived ? buildScoutListKey({ filters: derived.usable, places: derived.places, timezone }) : null),
    [derived, timezone],
  )
  const [hashed, setHashed] = useState<{ keyText: string; hash: string } | null>(null)
  useEffect(() => {
    if (keyText === null) return
    let current = true
    void hashScoutListKey(keyText).then((hash) => {
      if (current) setHashed({ keyText, hash })
    })
    return () => {
      current = false
    }
  }, [keyText])
  // Known at once when this tab hashed the same text before (a page back from a detail page); never for text it has not seen.
  const hash = hashed !== null && hashed.keyText === keyText ? hashed.hash : keyText !== null ? peekScoutListHash(keyText) : null

  const ready = userId !== null && derived !== null && timezoneSettled && !waiting && hash !== null
  const openKey = ready ? `${userId}|${hash}|${timezone}` : null

  // --- what the cards show ----------------------------------------------------------------------------------------------------------
  const [shown, setShownState] = useState(() => {
    const state = useScoutListStore.getState()
    // Back from a detail page: a list of this account, checked less than a minute ago, with its cards still in the cache, shows at once, but only
    // when it is still THIS list: the key (hash known here), the viewer day and the device must say so already at the first render.
    if (userId === null || derived === null || !timezoneSettled || hash === null) return false
    if (state.userId !== userId) return false // an empty list that is still this list shows as it is, too (AC 10)
    const now = Date.now()
    if (canCheckScoutList({ lastCheckedAt: state.lastCheckedAt, now })) return false
    if (queryClient.getQueryData(scoutListQueryKey(userId, state.listVersion)) === undefined) return false
    return isHeldScoutListCurrent({
      held: state,
      userId,
      filtersHash: hash,
      day: resolveTodayISO(new Date(now), timezone),
      devicePosition: derived.places.devicePosition,
      usableFilters: derived.usable,
    })
  })
  const shownRef = useRef(shown)
  const setShown = useCallback((value: boolean) => {
    shownRef.current = value
    setShownState(value)
  }, [])
  const [status, setStatus] = useState<ScoutListStatus>(shown ? 'ready' : 'loading')
  const [anchorEventId, setAnchorEventId] = useState<string | null>(null)

  const { pages } = useScoutListPages({ userId, enabled: false })

  // --- the engine -------------------------------------------------------------------------------------------------------------------
  const latest = useRef({ ready, userId, timezone, hash, derived, filters, savedLocations, captureExplicit, getTopVisibleEventId, onBeforeSwap })
  useEffect(() => {
    latest.current = { ready, userId, timezone, hash, derived, filters, savedLocations, captureExplicit, getTopVisibleEventId, onBeforeSwap }
  })
  const mounted = useRef(false)
  const epoch = useRef(0)
  const running = useRef(false)
  const queued = useRef<{ trigger: Trigger; force: boolean } | null>(null)

  const doCheck = useCallback(
    async (trigger: Trigger, force: boolean): Promise<void> => {
      const current = latest.current
      const { userId: viewer, timezone: zone, hash: filtersHash, derived: inputs } = current
      if (!current.ready || viewer === null || filtersHash === null || inputs === null || current.filters === null || current.savedLocations === null) return
      const store = useScoutListStore
      const myEpoch = epoch.current
      let generation = scoutListGeneration()
      const aborted = () => !mounted.current || epoch.current !== myEpoch || scoutListGeneration() !== generation
      setAnchorEventId(null)

      // No usable filter: nothing to ask, nothing to show, nothing to keep (AC 7 of the procedure, step 1).
      if (inputs.usable.length === 0) {
        if (store.getState().userId !== null) store.getState().clear()
        removeScoutListEntry() // an entry of this account on the disk goes too, even when memory holds nothing
        setShown(false)
        setStatus('ready')
        return
      }
      // Offline: no request and no retry loop; the `online` event resumes (AC 15).
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!shownRef.current) setStatus('offline')
        return
      }

      const fail = () => {
        if (aborted()) return
        // A failed check keeps the cards and the entry and stamps nothing; with no card to show it is an error (or offline).
        if (shownRef.current) return
        setStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error')
      }

      let now = Date.now()
      // The one-minute rule comes before anything asks the device (AC 10, 16): a list that is still this list and was checked less than a minute
      // ago is shown as it is, with no request and no position refresh.
      if (!force) {
        const held = store.getState()
        if (
          !canCheckScoutList({ lastCheckedAt: held.lastCheckedAt, now }) &&
          queryClient.getQueryData(scoutListQueryKey(viewer, held.listVersion)) !== undefined &&
          isHeldScoutListCurrent({
            held,
            userId: viewer,
            filtersHash,
            day: resolveTodayISO(new Date(now), zone),
            devicePosition: inputs.places.devicePosition,
            usableFilters: inputs.usable,
          })
        ) {
          setShown(true)
          setStatus('ready')
          return
        }
      }
      // A position older than 10 minutes is asked again, only when the permission is already granted (so it never prompts), as part of a check.
      if (usesDevicePosition(inputs.usable)) {
        const viewerLocation = useViewerLocationStore.getState()
        if (shouldRefreshDevicePosition({ capturedAt: viewerLocation.capturedAt, now, permission: viewerLocation.permissionStatus })) {
          try {
            await current.captureExplicit()
          } catch {
            // a failed refresh keeps the old position
          }
          if (aborted()) return
          now = Date.now()
        }
      }
      const fresh = deriveScoutListInputs({
        filters: current.filters,
        savedLocations: current.savedLocations,
        coordinate: useViewerLocationStore.getState().coordinate,
        permission: useViewerLocationStore.getState().permissionStatus,
        waitOver: true,
      })
      // The position changed which filters take part: the render that follows has another key and runs its own open, which stops this check. Should
      // that render keep the same key, the check ends as the other exits do, never as a `loading` that waits for the 30 s limit.
      if (fresh.usable.length !== inputs.usable.length) {
        fail()
        return
      }
      const places = fresh.places
      const request: ScoutListRequest = { filters: current.filters, places, timezone: zone }
      const usesDevice = usesDevicePosition(fresh.usable)
      const day = resolveTodayISO(new Date(now), zone)

      /** Replaces the list: one ID search, the card slices down to the anchor, then the swap in one step. */
      const rebuild = async (background: boolean): Promise<void> => {
        try {
          const block = await readScoutIdBlock({ request, heldIds: [], now: new Date() })
          if (aborted()) return
          if (block === null) {
            // No filter can be used after all: nothing to ask, nothing to show, nothing to keep (as with no usable filter above).
            if (store.getState().userId !== null) store.getState().clear()
            setShown(false)
            setStatus('ready')
            return
          }
          // The top card and the ids held are read again whenever they matter (each slice, and just before the swap): the user may scroll while
          // the reads run, and the swap must keep the card they are on now, not the one they were on when the search came back.
          const pickAnchor = () => (background ? pickScoutAnchor(current.getTopVisibleEventId?.() ?? null, store.getState().ids, block.ids) : null)
          const loaded: ScoutListPage[] = []
          const params: number[] = []
          let anchorId = pickAnchor()
          let picked = anchorId // what the picking said when the cards of the anchor were last loaded
          if (block.ids.length > 0) {
            const order = new Map(block.ids.map((id, index) => [id, index] as const))
            const loadStartedAt = Date.now()
            let runStart = 0 // the slice where the page being built starts (slices with no card are passed over into it)
            let passedOver = 0
            for (let from = 0; from < block.ids.length && loaded.length < MAX_ANCHOR_READS; from += SCOUT_CARD_PAGE_SIZE) {
              if (from > 0) anchorId = pickAnchor()
              const page = await readScoutCardPage({ request, ids: block.ids, from, now: new Date() })
              if (aborted()) return
              if (page === null) {
                fail() // a slice that cannot be read at all is a failed check, never a list with ids and no cards
                return
              }
              const items = page.items
              const next = from + SCOUT_CARD_PAGE_SIZE
              // No card in this slice (every id ended or was hidden between search and read): read on, bounded as `loadScoutPage` does, so a
              // list is never `ready` with no card and no scroll sentinel while later ids have cards.
              if (anchorId === null && items.length === 0 && next < block.ids.length && passedOver + 1 < MAX_EMPTY_SLICES) {
                passedOver += 1
                continue
              }
              loaded.push(runStart === from ? { events: { items } } : { events: { items }, nextFrom: next })
              params.push(runStart)
              runStart = next
              passedOver = 0
              anchorId = pickAnchor() // the user may have scrolled during this read
              picked = anchorId
              if (anchorId === null) break
              const anchorIndex = order.get(anchorId) ?? -1
              if (anchorIndex < next) {
                // The slice that holds the anchor (or comes after it): the anchor card, or the next card still present, is the anchor.
                const found = items.find((item) => (order.get(item.id) ?? -1) >= anchorIndex)
                if (found) {
                  anchorId = found.id
                  break
                }
              }
              const elapsed = Date.now() - loadStartedAt
              // A deep anchor on a slow network (or a clock that moved back) gives up the anchor, never the check: the top of the new list.
              if (next >= block.ids.length || loaded.length >= MAX_ANCHOR_READS || elapsed < 0 || elapsed > SCOUT_ANCHOR_LOAD_MS) {
                anchorId = null
                break
              }
            }
          } else {
            loaded.push({ events: { items: [] } })
            params.push(0)
            anchorId = null
          }
          if (aborted()) return
          // Once more just before the swap: a card the user has left is never the one kept in place; one not loaded gives the top of the list.
          if (anchorId !== null) {
            const latestAnchor = pickAnchor()
            const isLoaded = latestAnchor !== null && loaded.some((page) => page.events.items.some((item) => item.id === latestAnchor))
            // Unchanged since the slice was found (its card may have ended: then `anchorId` is the next card present); moved: the new one if loaded.
            anchorId = latestAnchor === picked ? anchorId : isLoaded ? latestAnchor : null
          }
          if (background) current.onBeforeSwap?.()
          // Warm the future key first, so the swap is one render: the new order from the top, the anchor present, nothing blank in between.
          queryClient.setQueryData<InfiniteData<ScoutListPage, number>>(scoutListQueryKey(viewer, store.getState().listVersion + 1), {
            pages: loaded,
            pageParams: params,
          })
          store.getState().replace({
            userId: viewer,
            filtersHash,
            day,
            catalogueVersion: block.catalogueVersion,
            ids: block.ids,
            hasMore: block.hasMore,
            devicePosition: usesDevice ? places.devicePosition : null,
            request,
          })
          store.getState().markChecked(Date.now())
          setAnchorEventId(anchorId)
          setShown(true)
          setStatus('ready')
        } catch {
          fail()
        }
      }

      // 1. The entry on the device, read once when memory holds nothing (never at module load: a server render has no storage).
      let state = store.getState()
      if (state.userId === null && state.ids.length === 0) {
        const entry = readScoutListEntry()
        if (entry !== null) {
          if (evaluateScoutEntry({ entry, userId: viewer, filtersHash, day }) === 'VALID') {
            store.getState().replace({
              userId: entry.userId,
              filtersHash: entry.filtersHash,
              day: entry.day,
              catalogueVersion: entry.catalogueVersion,
              ids: entry.ids,
              hasMore: entry.hasMore,
              devicePosition: null,
              request,
            })
          } else {
            removeScoutListEntry()
          }
        }
        state = store.getState()
      }

      // 2. Is the list held still this list? (account, filters, day, a device that did not move far)
      const valid =
        state.ids.length > 0 &&
        isHeldScoutListCurrent({ held: state, userId: viewer, filtersHash, day, devicePosition: places.devicePosition, usableFilters: fresh.usable })
      if (!valid) {
        // On return the old cards stay on screen until the new list is ready (the entry goes at once, memory is replaced by the swap);
        // on open nothing is shown, so memory and the entry are emptied and the open goes on as "no entry".
        const keepOnScreen = trigger !== 'open' && shownRef.current
        if (keepOnScreen) {
          removeScoutListEntry()
        } else {
          if (state.userId !== null || state.ids.length > 0) {
            store.getState().clear()
            generation = scoutListGeneration()
          }
          setShown(false)
        }
        setStatus(keepOnScreen ? 'ready' : 'loading')
        await rebuild(keepOnScreen)
        return
      }

      // 3. A valid list: shown at once when checked less than a minute ago, else one card read of the first slice (draw and check in one).
      const key = scoutListQueryKey(viewer, state.listVersion)
      const cached = queryClient.getQueryData<InfiniteData<ScoutListPage, number>>(key)
      if (!force && cached !== undefined && !canCheckScoutList({ lastCheckedAt: state.lastCheckedAt, now })) {
        setShown(true)
        setStatus('ready')
        return
      }
      if (trigger === 'open' && force) setShown(false)
      const background = shownRef.current && cached !== undefined
      setStatus(shownRef.current ? 'ready' : 'loading')
      // A card read while scrolling reported another version: the next return goes straight to the ID search.
      if (state.replaceOnReturn) {
        await rebuild(background)
        return
      }
      let page
      try {
        page = await readScoutCardPage({ request: state.request ?? request, ids: state.ids, from: 0, now: new Date() })
      } catch {
        fail()
        return
      }
      if (aborted()) return
      if (page === null) {
        fail()
        return
      }
      // `null` never equals: it means "rebuild" (AD-71 rule 7).
      if (page.catalogueVersion !== null && page.catalogueVersion === state.catalogueVersion) {
        // A first page built by passing over empty slices spans several slices (`nextFrom`): the check reads them all again, by the same rule,
        // so the cards of a later slice are not replaced by the empty first one, and the page keeps saying where the next page starts.
        const firstPage = cached?.pages[0]
        const spanEnd = firstPage?.nextFrom
        let items = page.items
        let sameVersion = true
        if (spanEnd !== undefined) {
          for (let from = SCOUT_CARD_PAGE_SIZE; from < spanEnd; from += SCOUT_CARD_PAGE_SIZE) {
            let more
            try {
              more = await readScoutCardPage({ request: state.request ?? request, ids: state.ids, from, now: new Date() })
            } catch {
              fail()
              return
            }
            if (aborted()) return
            if (more === null) {
              fail()
              return
            }
            if (more.catalogueVersion === null || more.catalogueVersion !== state.catalogueVersion) sameVersion = false
            items = [...items, ...more.items]
          }
        }
        if (sameVersion) {
          const first: ScoutListPage = spanEnd === undefined ? { events: { items } } : { events: { items }, nextFrom: spanEnd }
          if (shownRef.current) current.onBeforeSwap?.() // an event that ended since the last check leaves the slice
          queryClient.setQueryData<InfiniteData<ScoutListPage, number>>(key, {
            pages: cached ? [first, ...cached.pages.slice(1)] : [first],
            pageParams: cached ? cached.pageParams : [0],
          })
          store.getState().markChecked(Date.now())
          setShown(true)
          setStatus('ready')
          return
        }
      }
      // Another version: on open the old cards are never drawn and the search comes first; on return it runs in the background.
      if (trigger === 'open' && !background) setShown(false)
      await rebuild(background)
    },
    [queryClient, setShown],
  )

  const run = useCallback(
    async (trigger: Trigger, force = false): Promise<void> => {
      if (!latest.current.ready) return
      if (trigger === 'open') epoch.current += 1 // a check of other inputs, still running, stops without writing
      if (running.current) {
        // At most one check at a time; only an open (other inputs, or a retry) waits its turn.
        if (trigger === 'open') queued.current = { trigger, force }
        return
      }
      running.current = true
      try {
        let job: { trigger: Trigger; force: boolean } | null = { trigger, force }
        while (job) {
          queued.current = null
          const outcome = await settleWithin(doCheck(job.trigger, job.force), SCOUT_CHECK_TIMEOUT_MS)
          // A check that threw or never answered is a failed check (it keeps the cards and the entry and stamps nothing); one that never answered
          // is also stopped, so that if it does answer late it writes nothing, and the next trigger is not shut out.
          if (outcome === 'timeout') epoch.current += 1
          if (outcome !== 'done' && queued.current === null && mounted.current && !shownRef.current) {
            setStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error')
          }
          job = queued.current
        }
      } finally {
        running.current = false
      }
    },
    [doCheck],
  )

  const firstOpen = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      epoch.current += 1 // an unmount during a read stops it without writing
    }
  }, [])
  useEffect(() => {
    // Other inputs on a mounted hook (an edited filter, a key not known yet, a new position wait) are a new open, whatever `ready` says: a check of
    // the old inputs, still running, stops without writing, the old list is not shown for them, and the status says so with the cards.
    if (!firstOpen.current) {
      epoch.current += 1
      setShown(false)
      setStatus('loading')
    }
    if (openKey === null) return
    firstOpen.current = false
    void run('open')
  }, [openKey, run, setShown])

  // Return (the tab is visible again) and `online` run the same check; the one-minute rule is the check's own. No timer, no polling.
  useEffect(() => {
    if (openKey === null) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run('return')
    }
    const onOnline = () => void run('online')
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [openKey, run])

  const retry = useCallback(() => {
    setShown(false)
    void run('open', true) // ignores the one-minute limit
  }, [run, setShown])

  const problems = useMemo<ReadonlyMap<string, ScoutFilterProblem>>(() => derived?.problems ?? new Map(), [derived])
  const settledNow = openKey !== null

  return {
    events: shown ? pages.events : [],
    hasNextPage: shown && pages.hasNextPage,
    isFetchingNextPage: shown && pages.isFetchingNextPage,
    nextPageError: shown && pages.nextPageError,
    fetchNextPage: pages.fetchNextPage,
    anchorEventId: shown ? anchorEventId : null,
    status: settledNow || shown ? status : 'waiting',
    problems,
    retry,
  }
}
