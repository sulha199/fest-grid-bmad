'use client'

import { useMemo } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { SCOUT_CARD_PAGE_SIZE } from '@festgrid/domain/scout'
import { scoutListGeneration, useScoutListStore } from '@/lib/state/scout-list-store'
import { readScoutCardPage, readScoutIdBlock, type ScoutEventItem } from './scout-list-requests'

// Story 16.9 (contracts 8.1 and 8.2): the card pages of the Scout list, shared by `useScoutList` and `useScoutListNavigation`. Both read the
// same store and the same query key, so a detail page's Next and Previous walk the cards the list page loaded.

/** The shape the favorite updates of `EventDetailWrapper.tsx` patch (`patchListCache`): they only need the prefix `['scout']` (Story 16.10). */
export interface ScoutListPage {
  events: { items: ScoutEventItem[] }
  /** Where the slice after this page starts, when empty slices were passed over; absent = `pageParam + SCOUT_CARD_PAGE_SIZE`. */
  nextFrom?: number
}

export interface ScoutListPages {
  events: ScoutEventItem[]
  hasNextPage: boolean
  isFetchingNextPage: boolean
  /**
   * The last read of a next page threw (`hasNextPage` stays true: the cards are still there to be read). A scroll sentinel must not call
   * `fetchNextPage` again by itself while this is set; only an explicit retry does, and the flag is false while that retry runs.
   */
  nextPageError: boolean
  fetchNextPage(): Promise<unknown>
  /** The card the last replacement kept in place: set for the render of the swap, cleared at the next change (the page keeps it on screen). */
  anchorEventId: string | null
}

/** `['scout', { userId, listVersion }]`: holds no filter, place or keyword (AD-73 rule 10). */
export function scoutListQueryKey(userId: string | null, listVersion: number) {
  return ['scout', { userId, listVersion }] as const
}

export const EMPTY_SCOUT_PAGE: ScoutListPage = { events: { items: [] } }

/** The most slices one page read passes over when they come back with no card at all (every id of them ended, hidden or no longer matching). */
export const MAX_EMPTY_SLICES = 5

/**
 * One slice of cards by ids sent. `pageParam` is the index into the held ids. When the slice starts after the last held id and the server has
 * more, the next ID block is read first and its ids join the held list (`appendIds`), then its first slice is read. A slice that comes back with
 * no card is passed over (at most `MAX_EMPTY_SLICES`): the next one is read in the same call, and the page says where the one after starts
 * (`nextFrom`), so a scroll sentinel already in view is not left waiting for a card that never comes. A card read or block that reports
 * another catalogue version only flags the list (`markReplaceOnReturn`): no card moves, repeats or is skipped, and no search starts.
 */
async function loadScoutPage(from: number): Promise<ScoutListPage> {
  const store = useScoutListStore.getState
  const started = store()
  const { request, listVersion } = started
  const generation = scoutListGeneration()
  if (request === null) return EMPTY_SCOUT_PAGE
  // A sign-out or a replacement that happened during a read: the answer belongs to a list that is gone and writes nothing.
  const stale = () => scoutListGeneration() !== generation || store().listVersion !== listVersion
  let cursor = from
  for (let passedOver = 0; ; passedOver += 1) {
    if (cursor >= store().ids.length && store().hasMore) {
      const held = store().ids
      const block = await readScoutIdBlock({ request, heldIds: held, now: new Date() })
      if (stale()) return EMPTY_SCOUT_PAGE
      if (block !== null) {
        store().appendIds(block.ids, block.hasMore)
        if (block.catalogueVersion === null || block.catalogueVersion !== started.catalogueVersion) store().markReplaceOnReturn()
      } else {
        store().appendIds([], false)
      }
    }
    if (cursor >= store().ids.length) return { events: { items: [] }, nextFrom: cursor } // nothing left: no next page
    const page = await readScoutCardPage({ request, ids: store().ids, from: cursor, now: new Date() })
    if (stale()) return EMPTY_SCOUT_PAGE
    if (page === null) {
      // No filter can be used any more (nothing to ask): the list ends here. A page with no end signal would keep `hasNextPage` true, and a
      // scroll sentinel in view would call again at once and get the same answer without any wait.
      store().appendIds([], false)
      return { events: { items: [] }, nextFrom: store().ids.length }
    }
    if (page.catalogueVersion === null || page.catalogueVersion !== started.catalogueVersion) store().markReplaceOnReturn()
    cursor += SCOUT_CARD_PAGE_SIZE
    if (page.items.length > 0 || passedOver + 1 >= MAX_EMPTY_SLICES) return { events: { items: page.items }, nextFrom: cursor }
  }
}

export function useScoutListPages(args: { userId: string | null; enabled: boolean }): { pages: Omit<ScoutListPages, 'anchorEventId'>; ownList: boolean } {
  const listVersion = useScoutListStore((state) => state.listVersion)
  const storeUser = useScoutListStore((state) => state.userId)
  const holdsIds = useScoutListStore((state) => state.ids.length > 0)
  const ownList = args.userId !== null && storeUser === args.userId
  const query = useInfiniteQuery({
    queryKey: scoutListQueryKey(args.userId, listVersion),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadScoutPage(pageParam),
    getNextPageParam: (last, _all, lastParam) => {
      const state = useScoutListStore.getState()
      const next = last.nextFrom ?? lastParam + SCOUT_CARD_PAGE_SIZE
      return next < state.ids.length || state.hasMore ? next : undefined
    },
    // The list page (`useScoutList`) seeds the cache itself; a second request on mount would double-send. The checks are ours, not the library's.
    enabled: args.enabled && ownList && holdsIds,
    staleTime: Infinity,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const data = ownList ? query.data : undefined
  const events = useMemo(() => (data ? data.pages.flatMap((page) => page.events.items) : []), [data])
  return {
    ownList,
    pages: {
      events,
      hasNextPage: ownList && query.hasNextPage,
      isFetchingNextPage: ownList && query.isFetchingNextPage,
      nextPageError: ownList && query.isFetchNextPageError && !query.isFetchingNextPage,
      fetchNextPage: () => (ownList ? query.fetchNextPage() : Promise.resolve()),
    },
  }
}
