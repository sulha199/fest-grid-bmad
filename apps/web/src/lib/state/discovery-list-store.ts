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
}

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
}

export interface DiscoveryListActions {
  /** First call and user refresh. `scope` sets `viewer` and `day` on the first pin of a visit (or when the viewer changed). */
  pin: (list: DiscoveryList, info: PinInfo, scope?: PinScope) => void
  markRequested: (list: DiscoveryList, count: number) => void
  /** A background rebuild: cards already shown never move. */
  replaceUpcoming: (list: DiscoveryList, info: PinInfo) => void
  appendContinuation: (list: DiscoveryList, ids: string[]) => void
  setCurrentList: (list: DiscoveryList | null) => void
  /** Sign-in, sign-out, an account switch (and Story 15.10's off and reset). */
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

const EMPTY_STATE: DiscoveryListState = { viewer: null, day: null, personalized: null, timezone: null, currentList: null, lists: {} }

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
 * React Query under `['discovery', ...]`. In memory only, never persisted; emptied by `clear()` on sign-in, sign-out and an account switch
 * (`discardCache` in the auth provider). Story 15.8 adds `dismissedIds`, `dismiss`, `restore`; Story 15.9 `nextBatchCalls`, `appendBatch`.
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
      return {
        viewer,
        day,
        personalized,
        timezone,
        currentList: base.currentList,
        lists: {
          ...base.lists,
          [list]: {
            entries: toEntries(info.ids, info.source).slice(0, MAX_PINNED_ENTRIES),
            requestedCount: 0,
            continuation: [],
            generatedAt: info.generatedAt,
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
  setCurrentList: (list) => set({ currentList: list }),
  clear: () => {
    countedImpressions.clear()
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

function shownEntries(pinned: PinnedDiscoveryList): PinnedDiscoveryEntry[] {
  return [...pinned.entries, ...pinned.continuation]
}

/**
 * The ids in shown order: entries, then the continuation (Story 15.8 skips `dismissedIds`). Returns a stable empty array for another
 * viewer's list. Not memoised: a selector that builds an array must be used with `useMemo` or a shallow comparison by the caller.
 */
export function selectShownIds(state: DiscoveryListState, list: DiscoveryList, viewer: string | null | undefined): string[] {
  const pinned = selectPinnedList(state, list, viewer)
  if (!pinned) return NO_IDS
  return shownEntries(pinned).map((entry) => entry.id)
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
  const index = shownEntries(pinned).findIndex((entry) => entry.id === eventId)
  if (index < 0) return null
  return { position: index + 1, source: shownEntries(pinned)[index]!.source }
}
