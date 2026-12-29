import React from 'react'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ScoutFilter } from '@festgrid/shared-types'

// Story 16.9 test support (not a test file): a fake catalogue behind `getScoutEventIds` / `getScoutEvents` that counts every request and
// records its variables, so "no request" is proved by counting, never by waiting. Fictional names and coordinates only.

export interface LoggedRequest {
  op: 'ids' | 'cards'
  variables: Record<string, unknown>
}

export const FICTIONAL_KEYWORD = 'zzfictionalkeyword'
export const FICTIONAL_LAT = -6.123456
export const FICTIONAL_LNG = 106.654321

export function makeFilter(id: string, over: Partial<ScoutFilter> = {}): ScoutFilter {
  return {
    id,
    position: 1,
    types: [],
    categories: [],
    keyword: FICTIONAL_KEYWORD,
    time: null,
    location: null,
    notificationRequested: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }
}

export const idRange = (count: number, from = 0, prefix = 'ev') => Array.from({ length: count }, (_, index) => `${prefix}-${from + index}`)

export function cardOf(id: string) {
  return {
    id, eventName: `Fictional event ${id}`, slug: id, isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null,
    durableThumbnailUrl: null, location: null, locationKeywords: null, types: null, categories: null, highlight: null, schedules: [],
  }
}

export interface Catalogue {
  /** Ids in list order. */
  ids: string[]
  /** What `catalogueVersion` answers; `null` = the server could not read it. */
  version: string | null
  /** Version carried by card reads (defaults to `version`). */
  cardsVersion?: string | null | undefined
  /** Ids a card read no longer returns (ended, hidden, no longer matching). */
  dropped: Set<string>
  log: LoggedRequest[]
  failIds: boolean
  failCards: boolean
  /** A card read waits for this promise before it answers. */
  gate: Promise<void> | null
}

export function newCatalogue(ids: string[] = idRange(30), version: string | null = 'v1'): Catalogue {
  return { ids, version, cardsVersion: undefined, dropped: new Set(), log: [], failIds: false, failCards: false, gate: null }
}

type Leaf = { field?: string; operator?: string; value?: string[] }

export function makeServer(catalogue: () => Catalogue) {
  return setupServer(
    graphql.query('getScoutEventIds', ({ variables }) => {
      const c = catalogue()
      c.log.push({ op: 'ids', variables })
      if (c.failIds) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      const first = (variables.query as { conditions?: Leaf[] }).conditions?.[0]
      const held = new Set(first?.field === 'id' && first.operator === 'notIn' ? first.value : [])
      const remaining = c.ids.filter((id) => !held.has(id))
      const limit = variables.limit as number
      return HttpResponse.json({
        data: { events: { items: remaining.slice(0, limit).map((id) => ({ id })), hasMore: remaining.length > limit, catalogueVersion: c.version } },
      })
    }),
    graphql.query('getScoutEvents', async ({ variables }) => {
      const c = catalogue()
      c.log.push({ op: 'cards', variables })
      if (c.gate) await c.gate
      if (c.failCards) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      const first = (variables.query as { conditions?: Leaf[] }).conditions?.[0]
      const wanted = first?.field === 'id' && first.operator === 'in' ? (first.value ?? []) : []
      const items = [...wanted].reverse().filter((id) => c.ids.includes(id) && !c.dropped.has(id)).map(cardOf) // reversed: the hook must reorder
      const version = c.cardsVersion === undefined ? c.version : c.cardsVersion
      return HttpResponse.json({ data: { events: { items, hasMore: false, catalogueVersion: version } } })
    }),
  )
}

export const countOf = (catalogue: Catalogue, op: LoggedRequest['op']) => catalogue.log.filter((entry) => entry.op === op).length

export function makeWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const Wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { client, Wrapper }
}
