import type { QueryClient } from "@tanstack/react-query"

/**
 * The cards live under `['events']` (filtered lists, the calendar, the feed), `['discovery']` (the pinned list), `['favoriteEvents']` (the
 * Favorites page) and `['scout']` (the Scout list, Story 16.10: its pages have the same `{ events: { items } }` shape). This file is the one place that writes a favorite into them: the list page (optimistic flip, rollback, confirm) and the
 * detail page (`confirmFavorite`) both use it, so the two can never disagree about a card.
 */
const CARD_KEYS = [["events"], ["discovery"], ["favoriteEvents"], ["scout"]] as const

interface CardLike {
  id: string
  isFavorited?: boolean | null
  favoriteCount?: number | null
}

function mapCards(old: any, change: (item: CardLike) => CardLike): any {
  // `['events']` also holds non-paginated entries (the calendar's plain query, `{ events: { items } }`): handle both shapes.
  if (old?.pages) {
    return { ...old, pages: old.pages.map((page: any) => ({ ...page, events: { ...page.events, items: page.events.items.map(change) } })) }
  }
  if (old?.events?.items) return { ...old, events: { ...old.events, items: old.events.items.map(change) } }
  return old
}

function setFavorite(eventId: string, favorited: boolean, onlyWhen?: boolean, serverCount?: number) {
  return (item: CardLike): CardLike => {
    if (item.id !== eventId) return item
    if (serverCount !== undefined) return { ...item, isFavorited: favorited, favoriteCount: serverCount }
    const current = !!item.isFavorited
    if (current === favorited || (onlyWhen !== undefined && current !== onlyWhen)) return item
    return { ...item, isFavorited: favorited, favoriteCount: Math.max(0, (item.favoriteCount ?? 0) + (favorited ? 1 : -1)) }
  }
}

function firstState(queryClient: QueryClient, eventId: string): boolean | undefined {
  for (const key of CARD_KEYS) {
    for (const [, data] of queryClient.getQueriesData({ queryKey: key })) {
      const found = mapCardsFind(data, eventId)
      if (found !== undefined) return found
    }
  }
  return undefined
}

function mapCardsFind(data: any, eventId: string): boolean | undefined {
  const lists: any[][] = data?.pages ? data.pages.map((page: any) => page?.events?.items ?? []) : data?.events?.items ? [data.events.items] : []
  for (const items of lists) {
    const item = items.find((candidate: CardLike) => candidate.id === eventId)
    if (item) return !!item.isFavorited
  }
  return undefined
}

/** The optimistic flip. Returns the state the card had (undefined when no cached card shows this event), for `rollbackFavorite`. */
export function applyOptimisticFavorite(queryClient: QueryClient, eventId: string): boolean | undefined {
  const previous = firstState(queryClient, eventId)
  if (previous === undefined) return undefined
  for (const key of CARD_KEYS) queryClient.setQueriesData({ queryKey: key }, (old: any) => mapCards(old, setFavorite(eventId, !previous)))
  return previous
}

/**
 * Puts one card back, per card and on the data the cache holds now: a page that landed meanwhile stays, a query that was removed meanwhile (a
 * sign-out) is not created again (`setQueriesData` touches existing queries only), and a card the server already corrected is left alone.
 */
export function rollbackFavorite(queryClient: QueryClient, eventId: string, previous: boolean | undefined): void {
  if (previous === undefined) return
  for (const key of CARD_KEYS) {
    queryClient.setQueriesData({ queryKey: key }, (old: any) => mapCards(old, setFavorite(eventId, previous, !previous)))
  }
}

/**
 * The server's answer wins: a page fetched while the toggle ran may have overwritten the optimistic flip, so make every card say what the server says.
 * With the server's `favoriteCount` (the detail page has no optimistic flip in the lists) the count is set as it is; without it a ±1 is applied once.
 */
export function confirmFavorite(queryClient: QueryClient, eventId: string, favorited: boolean, favoriteCount?: number): void {
  for (const key of CARD_KEYS) queryClient.setQueriesData({ queryKey: key }, (old: any) => mapCards(old, setFavorite(eventId, favorited, undefined, favoriteCount)))
}
