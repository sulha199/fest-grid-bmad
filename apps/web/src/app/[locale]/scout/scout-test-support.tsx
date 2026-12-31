import React from 'react'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import { Toaster } from 'sonner'
import enMessages from '../../../../locales/en.json'
import idMessages from '../../../../locales/id.json'

// Story 16.10 test support (not a test file): one fake API behind the Scout page. Every request is logged by operation name, so "no
// request" is proved by counting. Fictional names, places and coordinates only (the repository is public).

export const FICTIONAL_KEYWORD = 'zzfictionalkeyword'
export const FICTIONAL_PLACE = 'Fictional Park'
export const FICTIONAL_LAT = -6.123456
export const FICTIONAL_LNG = 106.654321

export interface FakeFilter {
  id: string
  position: number
  types?: string[]
  categories?: string[]
  keyword?: string | null
  time?: string | null
  location?: Record<string, unknown> | null
  /** Story 16.11: the bell (default off). */
  notificationRequested?: boolean
  /** Replace the whole item (an unreadable one). */
  raw?: Record<string, unknown>
}

export const pickedPlace = (radiusMeters = 5000, lat = FICTIONAL_LAT, lng = FICTIONAL_LNG) => ({
  kind: 'PICKED_PLACE', radiusMeters, locationPreferenceId: null, label: FICTIONAL_PLACE, coordinates: { lat, lng },
})

export function filterItem(f: FakeFilter) {
  return f.raw ?? {
    id: f.id, position: f.position, types: f.types ?? [], categories: f.categories ?? [], keyword: f.keyword === undefined ? FICTIONAL_KEYWORD : f.keyword,
    time: f.time ?? null, location: f.location ?? null, notificationRequested: f.notificationRequested ?? false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

export interface FakeSchedule {
  id: string
  date: string
  time?: string | null
  endDate?: string | null
  endTime?: string | null
  stage?: string
  dummy?: boolean
  displayStart?: string | null
  displayEnd?: string | null
  precision?: 'day' | 'month'
  lat?: number
  lng?: number
}

export function scheduleOf(s: FakeSchedule) {
  return {
    id: s.id, isMainSchedule: true, stage: s.stage ?? 'event', isDisplay: true,
    displayStartDate: s.displayStart ?? s.date, displayEndDate: s.displayEnd ?? s.endDate ?? s.displayStart ?? s.date, displayIsDummy: !!s.dummy,
    datePrecision: s.precision ?? 'day', eventStartDate: s.date, eventStartTime: s.time ?? null, eventEndDate: s.endDate ?? s.date, eventEndTime: s.endTime ?? null,
    ticketPrice: null, timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED', applicableDaysOfWeek: null,
    locationDetails: s.lat === undefined ? null : { coordinates: { lat: s.lat, lng: s.lng ?? FICTIONAL_LNG } },
  }
}

export interface FakeEvent { id: string; schedules: FakeSchedule[] }

export function cardOf(event: FakeEvent) {
  return {
    id: event.id, eventName: `Fictional event ${event.id}`, slug: `slug-${event.id}`, isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null,
    durableThumbnailUrl: null, location: null, locationKeywords: null, types: null, categories: null, highlight: null, schedules: event.schedules.map(scheduleOf),
  }
}

export interface FakeApi {
  filters: FakeFilter[]
  limit: number | null
  locations: Array<{ id: string; name: string; lat: number; lng: number }>
  events: FakeEvent[]
  log: string[]
  /** Variables of every request, in order, by operation. */
  variables: Array<{ op: string; variables: Record<string, unknown> }>
  failFilters: boolean
  failLocations: boolean
  failIds: boolean
  failCards: boolean
  /** The filters answer waits for this promise. */
  filtersGate: Promise<void> | null
  /** Answer a `deleteScoutFilter` RESTORE with the cap error. */
  restoreAtCap: boolean
  /** Story 16.11: answer `setScoutFilterNotification` with an error. */
  failBell: boolean
  /** The answer of `setScoutFilterNotification` waits for this promise. */
  bellGate: Promise<void> | null
  /** Answer `deleteScoutFilter` with `null` (a completed delete whose answer is odd). */
  nullDeleteAnswer: boolean
  /** The filter of the last DELETE (its bell decides what a RESTORE answers). */
  lastDeleted: FakeFilter | null
}

export function newApi(): FakeApi {
  return { filters: [], limit: 3, locations: [], events: [], log: [], variables: [], failFilters: false, failLocations: false, failIds: false, failCards: false, filtersGate: null, restoreAtCap: false, failBell: false, bellGate: null, nullDeleteAnswer: false, lastDeleted: null }
}

type Leaf = { field?: string; operator?: string; value?: string[] }

export function makeServer(api: () => FakeApi) {
  const note = (op: string, variables: Record<string, unknown>) => {
    api().log.push(op)
    api().variables.push({ op, variables })
  }
  return setupServer(
    graphql.query('getMyScoutFilters', async ({ variables }) => {
      note('getMyScoutFilters', variables)
      const a = api()
      if (a.filtersGate) await a.filtersGate
      if (a.failFilters) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      return HttpResponse.json({ data: { myScoutFilters: { items: a.filters.map(filterItem), limit: a.limit } } })
    }),
    graphql.query('getMyLocations', ({ variables }) => {
      note('getMyLocations', variables)
      const a = api()
      if (a.failLocations) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      return HttpResponse.json({
        data: {
          myLocations: a.locations.map((l) => ({
            id: l.id, name: l.name, radius: 5, createdAt: 'x', updatedAt: 'x', locationDetails: { formattedAddress: null, placeName: null, coordinates: { lat: l.lat, lng: l.lng } },
          })),
        },
      })
    }),
    graphql.query('getScoutEventIds', ({ variables }) => {
      note('getScoutEventIds', variables)
      const a = api()
      if (a.failIds) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      const first = (variables.query as { conditions?: Leaf[] }).conditions?.[0]
      const held = new Set(first?.field === 'id' && first.operator === 'notIn' ? first.value : [])
      const remaining = a.events.filter((e) => !held.has(e.id))
      const limit = variables.limit as number
      return HttpResponse.json({ data: { events: { items: remaining.slice(0, limit).map((e) => ({ id: e.id })), hasMore: remaining.length > limit, catalogueVersion: 'v1' } } })
    }),
    graphql.query('getScoutEvents', ({ variables }) => {
      note('getScoutEvents', variables)
      const a = api()
      if (a.failCards) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      const first = (variables.query as { conditions?: Leaf[] }).conditions?.[0]
      const wanted = first?.field === 'id' && first.operator === 'in' ? (first.value ?? []) : []
      const items = wanted.map((id) => a.events.find((e) => e.id === id)).filter((e): e is FakeEvent => !!e).map(cardOf)
      return HttpResponse.json({ data: { events: { items, hasMore: false, catalogueVersion: 'v1' } } })
    }),
    graphql.mutation('deleteScoutFilter', ({ variables }) => {
      note('deleteScoutFilter', variables)
      const a = api()
      if (variables.action === 'RESTORE' && a.restoreAtCap) {
        return HttpResponse.json({ errors: [{ message: 'cap', extensions: { code: 'SCOUT_FILTER_CAP_REACHED', cap: a.limit } }], data: null })
      }
      const found = a.filters.find((f) => f.id === variables.id)
      if (a.nullDeleteAnswer) {
        a.filters = a.filters.filter((f) => f.id !== variables.id)
        return HttpResponse.json({ data: { deleteScoutFilter: null } })
      }
      // `UNCHANGED` is the default: it is a real `FeatureInterestChange` value (a made-up one would be mapped to it silently).
      let interestChange = 'UNCHANGED'
      if (variables.action === 'DELETE') {
        const before = a.filters.some((f) => f.notificationRequested)
        a.lastDeleted = found ?? null
        a.filters = a.filters.filter((f) => f.id !== variables.id)
        const after = a.filters.some((f) => f.notificationRequested)
        if (found?.notificationRequested || before !== after) interestChange = before === after ? 'UNCHANGED' : 'REMOVED'
      } else if (a.lastDeleted && a.lastDeleted.id === variables.id) {
        // A restore puts the filter back, as the server does; the answer says what the stored entry did.
        const back = a.lastDeleted
        if (back.notificationRequested) interestChange = a.filters.some((f) => f.notificationRequested) ? 'UNCHANGED' : 'CREATED'
        a.filters = [...a.filters.filter((f) => f.id !== back.id), back].sort((x, y) => x.position - y.position)
        return HttpResponse.json({ data: { deleteScoutFilter: { filter: filterItem(back), interestChange } } })
      }
      return HttpResponse.json({ data: { deleteScoutFilter: { filter: found ? filterItem(found) : null, interestChange } } })
    }),
    graphql.mutation('setScoutFilterNotification', async ({ variables }) => {
      note('setScoutFilterNotification', variables)
      const a = api()
      if (a.bellGate) await a.bellGate
      if (a.failBell) return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      const found = a.filters.find((f) => f.id === variables.id)
      if (!found) return HttpResponse.json({ errors: [{ message: 'nf', extensions: { code: 'NOT_FOUND' } }], data: null })
      const before = a.filters.some((f) => f.notificationRequested)
      found.notificationRequested = variables.requested as boolean
      const after = a.filters.some((f) => f.notificationRequested)
      const interestChange = before === after ? 'UNCHANGED' : after ? 'CREATED' : 'REMOVED'
      return HttpResponse.json({ data: { setScoutFilterNotification: { filter: filterItem(found), interestChange } } })
    }),
    graphql.mutation('toggleFavorite', ({ variables }) => {
      note('toggleFavorite', variables)
      return HttpResponse.json({ data: { toggleFavorite: { eventId: variables.eventId, isFavorited: true, favoriteCount: 1 } } })
    }),
  )
}

export const countOps = (api: FakeApi, ...ops: string[]) => api.log.filter((op) => ops.includes(op)).length
export const EVENT_OPS = ['getScoutEventIds', 'getScoutEvents']

export function makeProviders(locale: 'en' | 'id' = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const Providers = ({ children }: { children: React.ReactNode }) => (
    <NuqsTestingAdapter>
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? enMessages : idMessages) as never} timeZone="UTC">
          {children}
          <Toaster />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NuqsTestingAdapter>
  )
  return { client, Providers }
}
