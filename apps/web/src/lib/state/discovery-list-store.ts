import { create } from 'zustand'
import { DiscoverySource, type DiscoveryList } from '@/generated/graphql'

/** `entries` never passes this: it is the limit of `excludeIds` (contracts 4.2). A cut event comes back in the date continuation. */
export const MAX_PINNED_ENTRIES = 1000

/** The viewer key of a signed-out visitor. */
export const ANONYMOUS_VIEWER = 'anonymous'

/** The viewer key of a session (`null` = signed out). One function, so the hook, the selectors' callers and the analytics agree. */
export function discoveryViewerKey(session: { user?: { id?: string | null } | null } | null | undefined): string {
  return session ? (session.user?.id ?? 'signed-in') : ANONYMOUS_VIEWER
}

export interface PinnedDiscoveryEntry {
  id: string
  /** The source of the answer that gave this id (a batch answer is `OWN`; an `ids` call is never read for it). */
  source: DiscoverySource
}

export interface PinnedDiscoveryList {
  /** Bucket ids in shown order; at most 1,000. */
  entries: PinnedDiscoveryEntry[]
  /** How many entries were already loaded as cards. */
  requestedCount: number
  /** Date-order cards after the entries, source `DATE`. */
  continuation: PinnedDiscoveryEntry[]
  generatedAt: string | null
  /** Story 15.9 (contracts 4.2): `nextDiscoveryBatch` calls of this visit and list, 0 to 2, counted whatever the answer; a refresh carries it over. */
  nextBatchCalls: number
}

/** AD-66 rule 8: at most two batch calls per visit and list. */
export const MAX_NEXT_BATCH_CALLS = 2

export interface PinInfo {
  ids: string[]
  source: DiscoverySource
  generatedAt: string | null
}

/** Who the pinned lists belong to and which day the visit started: set by the first pin of a visit, frozen after. */
export interface PinScope {
  viewer: string
  day: string
  /** The `personalized` the first call of this visit sent (the control arm sends false); the detail page needs it to find the same cache key. */
  personalized?: boolean
  /** The viewer zone of the visit's first call (part of the cache key), so the detail page builds the page's key. */
  timezone?: string
}

export interface DiscoveryListState {
  /** User id or `'anonymous'`; null until the first pin of a visit. */
  viewer: string | null
  /** Viewer day of the page load, frozen for the visit. */
  day: string | null
  /** `personalized` of the visit's first call (part of the cache key); null until the first pin. */
  personalized: boolean | null
  /** The zone of the visit's first call (part of the cache key); null until the first pin. */
  timezone: string | null
  /** Which list the page shows, so the detail page knows which pinned list to walk (the link carries nothing else). */
  currentList: DiscoveryList | null
  lists: Partial<Record<DiscoveryList, PinnedDiscoveryList>>
  /** Story 15.8 (contracts 4.2): events the user marked Not interested in this visit, one set for all lists. They stay in `entries`/`continuation`. */
  dismissedIds: string[]
}

export interface DiscoveryListActions {
  /** First call and user refresh. `scope` sets `viewer` and `day` on the first pin of a visit (or when the viewer changed). */
  pin: (list: DiscoveryList, info: PinInfo, scope?: PinScope) => void
  markRequested: (list: DiscoveryList, count: number) => void
  /** A background rebuild: cards already shown never move. */
  replaceUpcoming: (list: DiscoveryList, info: PinInfo) => void
  appendContinuation: (list: DiscoveryList, ids: string[]) => void
  /** Story 15.9: counts one batch call (whatever the answer). Returns false, and counts nothing, when the list already had two. */
  claimNextBatchCall: (list: DiscoveryList) => boolean
  /** Story 15.9: a batch answer joins the entries with source `OWN`; ids already known are skipped, entries stop at 1,000. Nothing shown moves. */
  appendBatch: (list: DiscoveryList, ids: string[]) => void
  setCurrentList: (list: DiscoveryList | null) => void
  /** Story 15.8: the card leaves at once. The id stays in `entries`, so Undo puts it back in place and later slices do not shift. */
  dismiss: (eventId: string) => void
  /** Story 15.8: Undo. A no-op for an id that is not dismissed. */
  restore: (eventId: string) => void
  /** Sign-out, an account switch (and Story 15.10's off and reset). */
  clear: () => void
}

/**
 * Cards whose impression was already counted in this visit (in memory, never sent anywhere; scrolling back never counts again). Not part of the
 * React state, but emptied by `clear()` with it: a user switch, a sign-out and a reset of the Discovery state start a new count.
 */
const countedImpressions = new Set<string>()

export function hasCountedImpression(eventId: string): boolean {
  return countedImpressions.has(eventId)
}

export function markImpressionCounted(eventId: string): void {
  countedImpressions.add(eventId)
}

/**
 * The rest of the visit's state that is not React state (Story 15.7 review round 2). Everything here is emptied by `clear()` together with the
 * store: sign-out, an account switch and Story 15.10's reset all start a new visit.
 */
const visit = {
  /** Bumped by every `clear()`: a request that began in an earlier visit never writes into this one. */
  generation: 0,
  /** The viewer day of the visit (part of the cache key), frozen from the first settled zone. */
  day: null as string | null,
  /** The viewer the automatic stale rebuild was already asked for: once per visit and viewer, one mutation for all three lists. */
  rebuildAskedFor: null as string | null,
  /** The `personalized` the control arm settled on (frozen for the visit, also when the page is left and entered again). */
  frozenPersonalized: null as { viewer: string; value: boolean } | null,
  /** Per `viewer + list`: bumped when a user refresh pins a new order or a rebuild replaces the upcoming ids. */
  epochs: new Map<string, number>(),
  /** Story 15.9 review: `viewer:list` keys whose last batch answer added nothing or failed: not asked again until the list is pinned anew. */
  batchGaveUp: new Set<string>(),
  /** `viewer:list` keys with a batch call in flight (one at a time, whatever the number of hook instances). */
  batchInFlight: new Set<string>(),
  /** `viewer:list` keys whose current crossing of the threshold already sent its call; cleared when the remaining count rises above it. */
  batchCrossingUsed: new Set<string>(),
}

/**
 * The batch rules of one list (Story 15.9, AC 17 and 18) are kept here, with the visit, not in a hook instance: leaving the page and coming
 * back, or a second hook instance, must not ask again. The counter (`nextBatchCalls`) and the give-up last for the visit and list: a new pin
 * of the list (a user refresh) keeps both; only the crossing may start over with the new order (review round 2, 2026-12-27, per visit).
 */
export const batchGuard = {
  hasGivenUp: (viewer: string, list: DiscoveryList) => visit.batchGaveUp.has(`${viewer}:${list}`),
  giveUp: (viewer: string, list: DiscoveryList) => void visit.batchGaveUp.add(`${viewer}:${list}`),
  /** True when no call of this list is in flight; the caller must `release` it. */
  begin: (viewer: string, list: DiscoveryList) => {
    const key = `${viewer}:${list}`
    if (visit.batchInFlight.has(key)) return false
    visit.batchInFlight.add(key)
    return true
  },
  release: (viewer: string, list: DiscoveryList) => void visit.batchInFlight.delete(`${viewer}:${list}`),
  crossingUsed: (viewer: string, list: DiscoveryList) => visit.batchCrossingUsed.has(`${viewer}:${list}`),
  useCrossing: (viewer: string, list: DiscoveryList) => void visit.batchCrossingUsed.add(`${viewer}:${list}`),
  /** The remaining count is above the threshold again: the next crossing may ask. */
  resetCrossing: (viewer: string, list: DiscoveryList) => void visit.batchCrossingUsed.delete(`${viewer}:${list}`),
}

export function visitGeneration(): number {
  return visit.generation
}

/** The viewer day of the visit, computed once from the zone given the first time (the caller passes it only once the zone has settled). */
export function getVisitDay(timezone: string): string {
  if (!visit.day) visit.day = computeDay(timezone)
  return visit.day
}

function computeDay(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

/** The same day as `getVisitDay` but it writes nothing: safe to call while rendering (a discarded render never freezes the day). */
export function peekVisitDay(timezone: string): string {
  return visit.day ?? computeDay(timezone)
}

/** True the first time it is asked for this viewer in this visit (the once-per-visit rebuild guard; per visit and viewer, not per list). */
export function claimRebuildAsk(viewer: string): boolean {
  if (visit.rebuildAskedFor === viewer) return false
  visit.rebuildAskedFor = viewer
  return true
}

export function getFrozenPersonalized(viewer: string): boolean | undefined {
  return visit.frozenPersonalized?.viewer === viewer ? visit.frozenPersonalized.value : undefined
}

export function freezePersonalized(viewer: string, value: boolean): void {
  visit.frozenPersonalized = { viewer, value }
}

const epochKey = (viewer: string, list: DiscoveryList) => `${viewer}:${list}`

/** The order epoch of one list of one viewer. A request that started at an earlier epoch must not write its counts onto the newer order. */
export function listEpoch(viewer: string, list: DiscoveryList): number {
  return visit.epochs.get(epochKey(viewer, list)) ?? 0
}

export function bumpListEpoch(viewer: string, list: DiscoveryList): number {
  const next = listEpoch(viewer, list) + 1
  visit.epochs.set(epochKey(viewer, list), next)
  return next
}

const EMPTY_STATE: DiscoveryListState = { viewer: null, day: null, personalized: null, timezone: null, currentList: null, lists: {}, dismissedIds: [] }

function toEntries(ids: string[], source: DiscoverySource, skip: Set<string> = new Set()): PinnedDiscoveryEntry[] {
  const seen = new Set(skip)
  const out: PinnedDiscoveryEntry[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    out.push({ id, source })
  }
  return out
}

/**
 * Story 15.7 (AD-65 rule 4, contracts 4.2): the order of the Discovery list, pinned for the visit. The order lives here, the card data in
 * React Query under `['discovery', ...]`. In memory only, never persisted; emptied by `clear()` on sign-out and an account switch
 * (`discardCache` in the auth provider). Story 15.8 added `dismissedIds`, `dismiss`, `restore`; Story 15.9 adds `nextBatchCalls`, `appendBatch`.
 */
export const useDiscoveryListStore = create<DiscoveryListState & DiscoveryListActions>()((set) => ({
  ...EMPTY_STATE,
  pin: (list, info, scope) =>
    set((state) => {
      const sameVisit = scope ? state.viewer === scope.viewer : state.viewer !== null
      const base = sameVisit ? state : { ...EMPTY_STATE, currentList: state.currentList }
      const viewer = base.viewer ?? scope?.viewer ?? null
      const day = base.day ?? scope?.day ?? null
      const personalized = base.personalized ?? (scope ? (scope.personalized ?? true) : null)
      const timezone = base.timezone ?? scope?.timezone ?? null
      // The batch counter and the give-up last for the visit and list (AC 18, AD-66 rule 8, owner 2026-12-27: per visit): a pin of the same
      // viewer and visit (a user refresh) carries `nextBatchCalls` over from the list it replaces and keeps the give-up. Only the crossing starts
      // over with the new order. A pin that begins another viewer's visit starts all three over (`clear()` does the same).
      if (viewer) {
        if (!sameVisit) visit.batchGaveUp.delete(`${viewer}:${list}`)
        visit.batchCrossingUsed.delete(`${viewer}:${list}`)
      }
      const carriedBatchCalls = sameVisit ? (state.lists[list]?.nextBatchCalls ?? 0) : 0
      return {
        viewer,
        day,
        personalized,
        timezone,
        currentList: base.currentList,
        dismissedIds: base.dismissedIds,
        lists: {
          ...base.lists,
          [list]: {
            entries: toEntries(info.ids, info.source).slice(0, MAX_PINNED_ENTRIES),
            requestedCount: 0,
            continuation: [],
            generatedAt: info.generatedAt,
            nextBatchCalls: carriedBatchCalls,
          },
        },
      }
    }),
  markRequested: (list, count) =>
    set((state) => {
      const pinned = state.lists[list]
      if (!pinned) return state
      const requestedCount = Math.max(0, Math.min(count, pinned.entries.length))
      return { lists: { ...state.lists, [list]: { ...pinned, requestedCount } } }
    }),
  replaceUpcoming: (list, info) =>
    set((state) => {
      const pinned = state.lists[list]
      if (!pinned) return state
      // Once the date continuation has begun, new entries would sit ahead of it in the shown order and move cards already shown.
      if (pinned.continuation.length > 0) return state
      const kept = pinned.entries.slice(0, pinned.requestedCount)
      const skip = new Set([...kept, ...pinned.continuation].map((entry) => entry.id))
      const rest = toEntries(info.ids, info.source, skip)
      return {
        lists: {
          ...state.lists,
          [list]: {
            ...pinned,
            entries: [...kept, ...rest].slice(0, MAX_PINNED_ENTRIES),
            generatedAt: info.generatedAt,
          },
        },
      }
    }),
  appendContinuation: (list, ids) =>
    set((state) => {
      const pinned = state.lists[list]
      if (!pinned) return state
      const skip = new Set([...pinned.entries, ...pinned.continuation].map((entry) => entry.id))
      const added = toEntries(ids, DiscoverySource.Date, skip)
      if (added.length === 0) return state
      return { lists: { ...state.lists, [list]: { ...pinned, continuation: [...pinned.continuation, ...added] } } }
    }),
  claimNextBatchCall: (list) => {
    const pinned = useDiscoveryListStore.getState().lists[list]
    if (!pinned || pinned.nextBatchCalls >= MAX_NEXT_BATCH_CALLS) return false
    set((state) => {
      const current = state.lists[list]
      return current ? { lists: { ...state.lists, [list]: { ...current, nextBatchCalls: current.nextBatchCalls + 1 } } } : state
    })
    return true
  },
  appendBatch: (list, ids) =>
    set((state) => {
      const pinned = state.lists[list]
      if (!pinned) return state
      // Once the date continuation has begun, new entries would sit ahead of it and move cards already shown.
      if (pinned.continuation.length > 0) return state
      const skip = new Set(pinned.entries.map((entry) => entry.id))
      const added = toEntries(ids, DiscoverySource.Own, skip)
      const entries = [...pinned.entries, ...added].slice(0, MAX_PINNED_ENTRIES)
      // Nothing added (no new id, or the 1,000 cut leaves the same entries): the same state object, so nothing re-renders.
      if (added.length === 0 || entries.length === pinned.entries.length) return state
      return { lists: { ...state.lists, [list]: { ...pinned, entries } } }
    }),
  setCurrentList: (list) => set({ currentList: list }),
  dismiss: (eventId) =>
    set((state) => (state.dismissedIds.includes(eventId) ? state : { dismissedIds: [...state.dismissedIds, eventId] })),
  restore: (eventId) =>
    set((state) => (state.dismissedIds.includes(eventId) ? { dismissedIds: state.dismissedIds.filter((id) => id !== eventId) } : state)),
  clear: () => {
    countedImpressions.clear()
    visit.generation += 1
    visit.day = null
    visit.rebuildAskedFor = null
    visit.frozenPersonalized = null
    visit.epochs.clear()
    visit.batchGaveUp.clear()
    visit.batchInFlight.clear()
    visit.batchCrossingUsed.clear()
    set({ ...EMPTY_STATE })
  },
}))

const NO_IDS: string[] = []

/** The pinned list, or nothing when the store holds another viewer's (or nobody's) lists. */
export function selectPinnedList(
  state: DiscoveryListState,
  list: DiscoveryList,
  viewer: string | null | undefined,
): PinnedDiscoveryList | null {
  if (!viewer || state.viewer !== viewer) return null
  return state.lists[list] ?? null
}

function shownEntries(pinned: PinnedDiscoveryList, dismissed: readonly string[] = []): PinnedDiscoveryEntry[] {
  const all = [...pinned.entries, ...pinned.continuation]
  return dismissed.length === 0 ? all : all.filter((entry) => !dismissed.includes(entry.id))
}

/**
 * Story 15.8 (contracts 4.2): how many cards of the date continuation are dismissed. A dismissed continuation card leaves the server's date
 * order, so the next continuation `offset` is lowered by this number (Undo raises it again, because the number falls).
 */
export function dismissedContinuationCount(state: DiscoveryListState, list: DiscoveryList, viewer: string | null | undefined): number {
  const pinned = selectPinnedList(state, list, viewer)
  if (!pinned || state.dismissedIds.length === 0) return 0
  return pinned.continuation.filter((entry) => state.dismissedIds.includes(entry.id)).length
}

/**
 * The ids in shown order: entries, then the continuation, without `dismissedIds` (Story 15.8). Returns a stable empty array for another
 * viewer's list. Not memoised: a selector that builds an array must be used with `useMemo` or a shallow comparison by the caller.
 */
export function selectShownIds(state: DiscoveryListState, list: DiscoveryList, viewer: string | null | undefined): string[] {
  const pinned = selectPinnedList(state, list, viewer)
  if (!pinned) return NO_IDS
  return shownEntries(pinned, state.dismissedIds).map((entry) => entry.id)
}

/** Position (from 1, in the shown order of `currentList`) and source of an event, or null outside the pinned list of this viewer. */
export function selectCardContext(
  state: DiscoveryListState,
  eventId: string,
  viewer: string | null | undefined,
): { position: number; source: DiscoverySource } | null {
  if (!state.currentList) return null
  const pinned = selectPinnedList(state, state.currentList, viewer)
  if (!pinned) return null
  const shown = shownEntries(pinned, state.dismissedIds)
  const index = shown.findIndex((entry) => entry.id === eventId)
  if (index < 0) return null
  return { position: index + 1, source: shown[index]!.source }
}
