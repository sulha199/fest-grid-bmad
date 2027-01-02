import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { delay, graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { useDiscoveryListStore, selectShownIds, bumpListEpoch, batchGuard, MAX_PINNED_ENTRIES, getFrozenPersonalized } from '@/lib/state/discovery-list-store'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import { resetDiscoveryVisitForTests, useDiscoveryEvents } from './use-discovery-events'
import { DISCOVERY_SEEN_STORAGE_KEY } from '@/lib/state/discovery-seen'

// ---- seams: who is signed in, the viewer zone, the flag ----
let mockSession: { user: { id: string } } | null = null
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}))
let tzState = { timezone: 'Asia/Jakarta', settled: true }
vi.mock('@/features/events/use-viewer-timezone', () => ({
  useViewerTimezoneState: () => tzState,
}))
let flagResult = { settled: true, variant: 'test' as string | null }
const flagCalls: Array<{ key: string; options: { timeoutMs: number; enabled?: boolean } }> = []
vi.mock('@festgrid/analytics', () => ({
  useFeatureFlagVariant: (key: string, options: { timeoutMs: number; enabled?: boolean }) => {
    flagCalls.push({ key, options })
    return options.enabled === false ? { settled: true, variant: null } : flagResult
  },
}))

// ---- the fake API ----
interface Recorded { operation: string; variables: any }
const requests: Recorded[] = []
const item = (id: string) => ({
  id, eventName: `Event ${id}`, slug: `event-${id}`, isFavorited: false, favoriteCount: 0, imageUrl: null,
  durableImageUrl: null, durableThumbnailUrl: null, location: null, locationKeywords: null, types: null, categories: null,
  highlight: null, schedules: [],
})
const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)

const api = {
  bucket: range('b', 12),
  source: 'OWN' as string,
  stale: false,
  dateOrder: range('d', 25),
  personalizationAvailable: true,
  personalizationEnabled: true,
  /** An API that does not know `DiscoveryInput.seen` yet (the web is deployed first). */
  apiWithoutSeen: false,
  refreshBucket: null as null | { ids: string[]; source: string; stale: boolean },
  refreshFails: false,
  failFirst: false,
  failContinuation: false,
  refreshDelayMs: 0,
  idsDelayMs: 0,
  todayDelayMs: 0,
  settingsDelayMs: 0,
  /** Story 15.8: the ids the server drops (the caller's Not interested marks), from every date-order read. */
  marked: [] as string[],
  /** Story 15.9: the answer of `nextDiscoveryBatch`, or 'fail' for a GraphQL error. */
  batch: [] as string[] | 'fail',
  /** Story 15.9 review: a gate the `nextDiscoveryBatch` answer waits for (a deterministic "answer lands later"). */
  batchGate: null as null | Promise<void>,
}

const server = setupServer(
  graphql.operation(async ({ query, variables }) => {
    const operation = /(query|mutation)\s+(\w+)/.exec(query)![2]!
    requests.push({ operation, variables })
    if (operation === 'getMySettings') {
      if (api.settingsDelayMs) await delay(api.settingsDelayMs)
      return HttpResponse.json({ data: { mySettings: { id: 's', hidePastEventsAfterDays: 0, pushNotificationsEnabled: false, keepViewHistory: true, personalizationEnabled: api.personalizationEnabled, personalizationAvailable: api.personalizationAvailable, createdAt: 'x', updatedAt: 'x' } } })
    }
    if (operation === 'nextDiscoveryBatch') {
      if (api.batchGate) await api.batchGate
      if (api.batch === 'fail') return HttpResponse.json({ errors: [{ message: 'FORBIDDEN' }], data: null })
      return HttpResponse.json({ data: { nextDiscoveryBatch: api.batch } })
    }
    if (operation === 'me') {
      return HttpResponse.json({ data: { me: { id: 'u', timezone: 'Asia/Jakarta' } } })
    }
    if (operation === 'refreshDiscoveryBucket') {
      if (api.refreshDelayMs) await delay(api.refreshDelayMs)
      if (api.refreshFails) return HttpResponse.json({ errors: [{ message: 'budget' }], data: null })
      const info = (api.refreshBucket ?? { ids: api.bucket, source: api.source, stale: false })
      const one = { ids: info.ids, generatedAt: 'g2', stale: info.stale, source: info.source }
      return HttpResponse.json({ data: { refreshDiscoveryBucket: { anytime: one, today: one, next7: one } } })
    }
    if (operation === 'getDiscovery') {
      if (api.failFirst && !variables.input.ids && !variables.input.excludeIds) {
        return HttpResponse.json({ errors: [{ message: 'boom' }], data: null })
      }
      const { input, limit, offset } = variables
      if (api.apiWithoutSeen && input.seen) {
        return HttpResponse.json({ errors: [{ message: 'Variable "$input" got invalid value; Field "seen" is not defined by type "DiscoveryInput".' }] })
      }
      if (api.todayDelayMs && input.list === 'TODAY' && !input.ids && !input.excludeIds) await delay(api.todayDelayMs)
      if (input.ids) {
        if (api.idsDelayMs) await delay(api.idsDelayMs)
        return HttpResponse.json({ data: { events: { items: input.ids.map(item), hasMore: false, totalCount: 99, discovery: { ids: [], generatedAt: null, stale: false, source: api.source } } } })
      }
      if (api.failContinuation && (input.excludeIds || offset > 0)) {
        return HttpResponse.json({ errors: [{ message: 'offline' }], data: null })
      }
      if (input.excludeIds) {
        const pool = api.dateOrder.filter((id) => !input.excludeIds.includes(id) && !api.marked.includes(id))
        const slice = pool.slice(offset, offset + limit)
        return HttpResponse.json({ data: { events: { items: slice.map(item), hasMore: offset + limit < pool.length, totalCount: 99, discovery: { ids: [], generatedAt: null, stale: false, source: 'DATE' } } } })
      }
      const bucketed = api.source !== 'DATE' && input.personalized !== false
      if (bucketed) {
        return HttpResponse.json({ data: { events: { items: api.bucket.slice(0, limit).map(item), hasMore: false, totalCount: 99, discovery: { ids: api.bucket, generatedAt: 'g1', stale: api.stale, source: api.source } } } })
      }
      const slice = api.dateOrder.slice(offset, offset + limit)
      return HttpResponse.json({ data: { events: { items: slice.map(item), hasMore: offset + limit < api.dateOrder.length, totalCount: 99, discovery: { ids: [], generatedAt: null, stale: api.stale, source: 'DATE' } } } })
    }
    return HttpResponse.json({ data: {} })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

let queryClient: QueryClient
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
const discoveryCalls = () => requests.filter((r) => r.operation === 'getDiscovery').map((r) => r.variables)
const count = (operation: string) => requests.filter((r) => r.operation === operation).length

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  requests.length = 0
  flagCalls.length = 0
  flagResult = { settled: true, variant: 'test' }
  mockSession = { user: { id: 'u1' } }
  Object.assign(api, { bucket: range('b', 12), source: 'OWN', stale: false, dateOrder: range('d', 25), personalizationAvailable: true, personalizationEnabled: true, apiWithoutSeen: false, refreshBucket: null, refreshFails: false, failFirst: false, failContinuation: false, refreshDelayMs: 0, idsDelayMs: 0, todayDelayMs: 0, settingsDelayMs: 0, marked: [], batch: [], batchGate: null })
  tzState = { timezone: 'Asia/Jakarta', settled: true }
  useDiscoveryListStore.getState().clear()
  useViewerLocationStore.setState({ coordinate: null, permissionStatus: 'prompt' })
  resetDiscoveryVisitForTests()
})
afterEach(() => {
  cleanup()
  queryClient.clear()
})

const mount = (opts?: Parameters<typeof useDiscoveryEvents>[0]) =>
  renderHook(() => useDiscoveryEvents({ list: DiscoveryList.Anytime, ...opts }), { wrapper })

describe('useDiscoveryEvents (Story 15.7 AC 3)', () => {
  it('the first call has limit 10, offset 0, the list and personalized, and no ids', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    const [first] = discoveryCalls()
    expect(first).toMatchObject({ limit: 10, offset: 0, timezone: 'Asia/Jakarta', input: { list: 'ANYTIME', personalized: true } })
    expect(first.input.ids).toBeUndefined()
    expect(first.input.excludeIds).toBeUndefined()
    expect(result.current.items).toHaveLength(10)
    expect(result.current.totalCount).toBe(99)
    expect(result.current.queryKey[0]).toBe('discovery')
    const pinned = useDiscoveryListStore.getState().lists.ANYTIME!
    expect(pinned.entries).toHaveLength(12)
    expect(pinned.requestedCount).toBe(10)
    expect(useDiscoveryListStore.getState().currentList).toBe('ANYTIME')
  })

  it('later pages send the next slice of the pinned ids, then the continuation with frozen excludeIds', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => { await result.current.fetchNextPage() })
    const slice = discoveryCalls()[1]
    expect(slice).toMatchObject({ limit: 10, offset: 0, input: { list: 'ANYTIME', ids: ['b11', 'b12'] } })
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.requestedCount).toBe(12) // advanced by the ids sent

    await act(async () => { await result.current.fetchNextPage() })
    const cont1 = discoveryCalls()[2]
    expect(cont1).toMatchObject({ limit: 10, offset: 0, input: { list: 'ANYTIME', excludeIds: api.bucket } })
    expect(cont1.input.ids).toBeUndefined()
    expect(result.current.items.slice(12, 22).map((e) => e.id)).toEqual(range('d', 10))

    await act(async () => { await result.current.fetchNextPage() })
    const cont2 = discoveryCalls()[3]
    expect(cont2).toMatchObject({ offset: 10, input: { excludeIds: api.bucket } }) // frozen: same ids, offset counts within the continuation
    expect(selectShownIds(useDiscoveryListStore.getState(), DiscoveryList.Anytime, 'u1')).toHaveLength(12 + 20)
  })

  it('Not interested: a dismissed continuation card lowers the next offset by one, Undo raises it, and the card leaves items and the count (Story 15.8)', async () => {
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls()[1]).toMatchObject({ offset: 0, input: { excludeIds: api.bucket } }) // the first continuation page
    await waitFor(() => expect(result.current.items).toHaveLength(20))
    // A card of the continuation is dismissed: it is out of the items and the count, and the server's date order is one shorter.
    api.marked = ['d3']
    act(() => useDiscoveryListStore.getState().dismiss('d3'))
    expect(result.current.items.map((e) => e.id)).not.toContain('d3')
    expect(result.current.items).toHaveLength(19)
    expect(result.current.totalCount).toBe(98)
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls()[2]).toMatchObject({ offset: 9, input: { excludeIds: api.bucket } })
    await waitFor(() => expect(result.current.items).toHaveLength(29)) // d11 to d20 (the server's order is one shorter), no card twice
    // Undo: the card is back in place and the offset is the full count again.
    api.marked = []
    act(() => useDiscoveryListStore.getState().restore('d3'))
    expect(result.current.items.map((e) => e.id)).toContain('d3')
    expect(result.current.totalCount).toBe(99)
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls()[3]).toMatchObject({ offset: 20 }) // the 20 loaded continuation cards are all back in the server's order
  })

  it('Not interested: a dismissed card of the bucket part does not change the continuation offset (the id stays in entries)', async () => {
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    act(() => useDiscoveryListStore.getState().dismiss('b2'))
    await act(async () => { await result.current.fetchNextPage() })
    // `excludeIds` still holds the dismissed id (it stays in entries), and the date order is not shortened.
    expect(discoveryCalls()[1]).toMatchObject({ offset: 0, input: { excludeIds: api.bucket } })
  })

  it('Not interested: a page fetched before the save is stored shows the last card once, not twice (review 2026-12-27)', async () => {
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.fetchNextPage() })
    await waitFor(() => expect(result.current.items).toHaveLength(20))
    // d3 is dismissed (the offset drops to 9 at once) but the server has not stored the mark yet: it still answers its old order, d10 first.
    act(() => useDiscoveryListStore.getState().dismiss('d3'))
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls()[2]).toMatchObject({ offset: 9 })
    await waitFor(() => expect(result.current.items.length).toBeGreaterThan(19))
    const ids = result.current.items.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.filter((id) => id === 'd10')).toHaveLength(1)
    expect(result.current.totalCount).toBe(98)
  })

  it('Not interested: every loaded card dismissed while more pages exist loads the next page instead of showing the empty state (review 2026-12-27)', async () => {
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(result.current.hasNextPage).toBe(true)
    api.marked = [...api.bucket]
    act(() => { for (const id of api.bucket) useDiscoveryListStore.getState().dismiss(id) })
    // No scroll, no sentinel: the hook itself asks for the continuation.
    await waitFor(() => expect(result.current.items.map((e) => e.id)).toEqual(range('d', 10)))
    expect(discoveryCalls()[1]).toMatchObject({ offset: 0, input: { excludeIds: api.bucket } })
  })

  it('Not interested: the automatic next-page ask stops after a failed fetch and after one that adds no new card (review round 2)', async () => {
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    api.failContinuation = true
    act(() => { for (const id of api.bucket) useDiscoveryListStore.getState().dismiss(id) })
    await waitFor(() => expect(discoveryCalls()).toHaveLength(2)) // the one ask, which fails
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(discoveryCalls()).toHaveLength(2) // no loop, no backoff-less retry
    expect(result.current.items).toEqual([])
  })

  it('Not interested: a refresh after a dismissal in the shown part says "unchanged" when the order is the same (review round 2)', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    act(() => useDiscoveryListStore.getState().dismiss('b2'))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('unchanged')
  })

  it('ends when a continuation answer says hasMore false', async () => {
    api.dateOrder = range('d', 4)
    api.bucket = range('b', 10)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.fetchNextPage() })
    await waitFor(() => expect(result.current.items).toHaveLength(14))
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))
  })

  it('a DATE first answer is the first page of the continuation: no entries, no excludeIds, offset advances by 10', async () => {
    api.source = 'DATE'
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    const pinned = useDiscoveryListStore.getState().lists.ANYTIME!
    expect(pinned.entries).toEqual([])
    expect(pinned.continuation).toHaveLength(10)
    expect(result.current.hasNextPage).toBe(true)
    await act(async () => { await result.current.fetchNextPage() })
    const second = discoveryCalls()[1]
    expect(second).toMatchObject({ offset: 10, input: { list: 'ANYTIME' } })
    expect(second.input.excludeIds).toBeUndefined()
    expect(second.input.ids).toBeUndefined()
  })

  it('does not refetch on its own: a second mount of the hook reuses the cache', async () => {
    const first = mount()
    await waitFor(() => expect(first.result.current.status).toBe('success'))
    first.unmount()
    const second = mount()
    await waitFor(() => expect(second.result.current.status).toBe('success'))
    expect(discoveryCalls()).toHaveLength(1)
  })

  it('an unfinished first call shows the failure through status and keeps nothing pinned', async () => {
    api.failFirst = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(useDiscoveryListStore.getState().lists.ANYTIME).toBeUndefined()
  })

  it('sends the location only when the permission is granted and a coordinate exists', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: -7.8, longitude: 110.4 }, permissionStatus: 'prompt' })
    const denied = mount()
    await waitFor(() => expect(denied.result.current.status).toBe('success'))
    expect(discoveryCalls()[0].input.latitude).toBeUndefined()
    denied.unmount()
    queryClient.clear(); requests.length = 0; useDiscoveryListStore.getState().clear(); resetDiscoveryVisitForTests()

    useViewerLocationStore.setState({ coordinate: { latitude: -7.8, longitude: 110.4 }, permissionStatus: 'granted' })
    const granted = mount()
    await waitFor(() => expect(granted.result.current.status).toBe('success'))
    expect(discoveryCalls()[0].input).toMatchObject({ latitude: -7.8, longitude: 110.4 })
  })
})

describe('the rebuild after a stale answer (AC 3)', () => {
  it('asks once per visit, applies the new ids after the shown cards and keeps the cards on screen', async () => {
    api.stale = true
    api.refreshBucket = { ids: ['n1', 'n2', 'b1', 'n3'], source: 'OWN', stale: false }
    const { result, rerender } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(1))
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    const pinned = useDiscoveryListStore.getState().lists.ANYTIME!
    expect(pinned.entries.map((e) => e.id).slice(0, 10)).toEqual(range('b', 10)) // cards already shown never move
    expect(pinned.entries.slice(10).map((e) => e.id)).toEqual(['n1', 'n2', 'n3'])
    expect(result.current.items.map((e) => e.id)).toEqual(range('b', 10))
    rerender()
    expect(count('refreshDiscoveryBucket')).toBe(1)
    // The refresh mutation carries the viewer zone and no position without permission.
    expect(requests.find((r) => r.operation === 'refreshDiscoveryBucket')!.variables).toEqual({ timezone: 'Asia/Jakarta' })
  })

  it('shows the building state while it runs', async () => {
    api.stale = true
    api.refreshDelayMs = 300
    const { result } = mount()
    await waitFor(() => expect(result.current.isBuilding).toBe(true))
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
  })

  it('a refused or failed rebuild is silent: the old list stays and nothing throws', async () => {
    api.stale = true
    api.refreshFails = true
    const { result } = mount()
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(1))
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    expect(result.current.status).toBe('success')
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries).toHaveLength(12)
  })

  it('a refusal that answers a DATE list changes nothing', async () => {
    api.stale = true
    api.refreshBucket = { ids: [], source: 'DATE', stale: true }
    const { result } = mount()
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(1))
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries).toHaveLength(12)
  })

  it('a signed-out visitor never calls the mutation', async () => {
    mockSession = null
    api.source = 'ANONYMOUS'
    api.stale = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(count('refreshDiscoveryBucket')).toBe(0)
    expect(count('getMySettings')).toBe(0)
  })

  it('does not ask when personalization is not available', async () => {
    api.stale = true
    api.personalizationAvailable = false
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(count('refreshDiscoveryBucket')).toBe(0)
  })
})

describe('review round: rebuild and refresh races', () => {
  it('the chip clears when a dependency changes while the rebuild runs (no cancelled guard leaves it up)', async () => {
    api.stale = true
    api.refreshDelayMs = 200
    const { result, rerender } = mount()
    await waitFor(() => expect(result.current.isBuilding).toBe(true))
    tzState = { timezone: 'Asia/Makassar', settled: true }
    rerender()
    await waitFor(() => expect(result.current.isBuilding).toBe(false), { timeout: 2000 })
    expect(count('refreshDiscoveryBucket')).toBe(1)
  })

  it('a user refresh cannot start while the automatic rebuild runs (one mutation, no false error)', async () => {
    api.stale = true
    api.refreshDelayMs = 300
    const { result } = mount()
    await waitFor(() => expect(result.current.isBuilding).toBe(true))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('skipped')
    expect(count('refreshDiscoveryBucket')).toBe(1)
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
  })

  it('a slice that was in flight when the user refreshed never lands on the re-pinned list', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    api.idsDelayMs = 300
    api.bucket = ['n1', ...range('b', 11)]
    api.refreshBucket = { ids: api.bucket, source: 'OWN', stale: false }
    let late: Promise<unknown> | undefined
    act(() => { late = result.current.fetchNextPage() })
    await act(async () => { await result.current.refreshDiscovery() })
    await act(async () => { await late })
    await new Promise((resolve) => setTimeout(resolve, 350))
    const pinned = useDiscoveryListStore.getState().lists.ANYTIME!
    expect(pinned.requestedCount).toBe(10) // the late slice would have set 12
    expect(pinned.entries.map((e) => e.id)).toEqual(['n1', ...range('b', 11)])
    expect(result.current.items.map((e) => e.id)).toEqual(['n1', ...range('b', 9)])
  })

  it('an unchanged order after pages were loaded reports unchangedCollapsed (the page scrolls back up)', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.fetchNextPage() })
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('unchangedCollapsed')
    expect(result.current.items).toHaveLength(10)
  })

  it('two empty lists are unchanged, not changed', async () => {
    api.source = 'DATE'
    api.dateOrder = []
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('unchanged')
  })
})

describe('the visit day and zone (review round)', () => {
  it('the day is frozen only once the viewer zone has settled', async () => {
    tzState = { timezone: 'Etc/GMT+12', settled: false }
    const { result, rerender } = mount()
    rerender()
    expect(discoveryCalls()).toHaveLength(0)
    tzState = { timezone: 'Etc/GMT-14', settled: true }
    rerender()
    await waitFor(() => expect(result.current.status).toBe('success'))
    const expected = new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT-14' }).format(new Date())
    expect(useDiscoveryListStore.getState().day).toBe(expected)
    expect(useDiscoveryListStore.getState().timezone).toBe('Etc/GMT-14')
  })

  it('the detail page builds the page key from the pinned store, even when its own zone differs', async () => {
    const page = mount()
    await waitFor(() => expect(page.result.current.status).toBe('success'))
    tzState = { timezone: 'Etc/GMT-14', settled: true }
    const detail = renderHook(() => useDiscoveryEvents({ enabled: false }), { wrapper })
    expect(detail.result.current.items.map((e) => e.id)).toEqual(range('b', 10))
  })
})

describe('the control arm (AC 12)', () => {
  it.each([
    ['control', true, 'control', false],
    // Story 17.1a AC 14 (AD-69 rule 2 amended): only `control` sends the date order; a flag that does not load in time keeps the personal order.
    ['no answer in time', true, null, true],
    ['test', true, 'test', true],
  ])('%s: personalized %s', async (_name, settled, variant, expected) => {
    flagResult = { settled, variant }
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(discoveryCalls()[0].input.personalized).toBe(expected)
    expect(flagCalls.at(-1)).toMatchObject({ key: 'discovery-personalization', options: { timeoutMs: 1000, enabled: true } })
  })

  it('the control arm reads the date order and never asks for a rebuild', async () => {
    flagResult = { settled: true, variant: 'control' }
    api.stale = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries).toEqual([])
    expect(count('refreshDiscoveryBucket')).toBe(0)
  })

  it('waits for the flag: no list request until it settles', async () => {
    flagResult = { settled: false, variant: null }
    const { result, rerender } = mount()
    await waitFor(() => expect(count('getMySettings')).toBe(1))
    expect(count('getDiscovery')).toBe(0)
    flagResult = { settled: true, variant: 'test' }
    rerender()
    await waitFor(() => expect(result.current.status).toBe('success'))
  })

  it('a flag that settles later does not change the first call already sent', async () => {
    flagResult = { settled: true, variant: 'control' }
    const { result, rerender } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    flagResult = { settled: true, variant: 'test' }
    rerender()
    expect(discoveryCalls()).toHaveLength(1)
    expect(discoveryCalls()[0].input.personalized).toBe(false)
    expect(result.current.queryKey[1]).toMatchObject({ personalized: false })
  })

  it('a signed-out visitor never waits for or reads the flag', async () => {
    mockSession = null
    flagResult = { settled: false, variant: null }
    api.source = 'ANONYMOUS'
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(flagCalls.every((c) => c.options.enabled === false)).toBe(true)
    expect(discoveryCalls()[0].input.personalized).toBe(true)
  })

  it('does not read the flag while personalization is not available (switch off)', async () => {
    api.personalizationAvailable = false
    flagResult = { settled: false, variant: null }
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(flagCalls.every((c) => c.options.enabled === false)).toBe(true)
  })
})

describe('refreshDiscovery (AC 6)', () => {
  it('applies new ids from the top and reports changed', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.fetchNextPage() })
    api.refreshBucket = { ids: ['n1', ...range('b', 11)], source: 'OWN', stale: false }
    api.bucket = ['n1', ...range('b', 11)]
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('changed')
    expect(count('refreshDiscoveryBucket')).toBe(1)
    expect(result.current.items.map((e) => e.id)).toEqual(['n1', ...range('b', 9)]) // from the top, one page
    const pinned = useDiscoveryListStore.getState().lists.ANYTIME!
    expect(pinned.requestedCount).toBe(10)
    expect(pinned.continuation).toEqual([])
  })

  it('reports unchanged only when the new order equals what is on screen', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('unchanged')
    expect(result.current.items).toHaveLength(10)
  })

  it('a refused rebuild that returns the old list is still a normal answer', async () => {
    api.refreshFails = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('failed') // the mutation itself failed: the list is kept
    expect(result.current.items).toHaveLength(10)
    expect(result.current.isRefreshing).toBe(false)
  })

  it('a failed first call keeps the list and the pinned order', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    api.failFirst = true
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('failed')
    expect(result.current.items).toHaveLength(10)
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.requestedCount).toBe(10)
  })

  it('signed out: refetches from the top with no mutation (the shared list)', async () => {
    mockSession = null
    api.source = 'ANONYMOUS'
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    await act(async () => { await result.current.refreshDiscovery() })
    expect(count('refreshDiscoveryBucket')).toBe(0)
    expect(count('getDiscovery')).toBe(2)
  })

  it('personalization off (DATE answer): refetches the date order, compares the first page', async () => {
    api.source = 'DATE'
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let outcome: string | undefined
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('unchanged')
    api.dateOrder = ['z1', ...range('d', 24)]
    await act(async () => { outcome = await result.current.refreshDiscovery() })
    expect(outcome).toBe('changed')
  })

  it('a second refresh cannot start while one runs', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let outcomes: string[] = []
    await act(async () => {
      const a = result.current.refreshDiscovery()
      const b = result.current.refreshDiscovery()
      outcomes = await Promise.all([a, b])
    })
    expect(outcomes).toEqual(['unchanged', 'skipped'])
  })

  it('does not count against the rebuild once per visit', async () => {
    api.stale = true
    const { result } = mount()
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(1))
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    await act(async () => { await result.current.refreshDiscovery() })
    expect(count('refreshDiscoveryBucket')).toBe(2) // the user's own refresh; the stale answer after it is not a loop
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    expect(count('refreshDiscoveryBucket')).toBe(2)
  })
})

describe('what the device has been shown (FR154)', () => {
  const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
  const key = (n: number) => uuid(n).slice(0, 8)
  const stored = () => JSON.parse(window.localStorage.getItem(DISCOVERY_SEEN_STORAGE_KEY) ?? '[]') as string[]
  const load = async () => {
    const view = renderHook(() => useDiscoveryEvents(), { wrapper })
    await waitFor(() => expect(view.result.current.status).toBe('success'))
    return view
  }
  beforeEach(() => {
    window.localStorage.clear()
    api.bucket = Array.from({ length: 25 }, (_, i) => uuid(i + 1))
    api.source = 'ANONYMOUS'
    mockSession = null
  })
  afterEach(() => {
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('a shared list records the cards of each answer and sends the keys with the next first call only', async () => {
    const view = await load()
    expect(discoveryCalls()[0].input.seen).toBeUndefined()
    expect(stored()).toEqual(Array.from({ length: 10 }, (_, i) => key(i + 1)))
    await act(async () => { await view.result.current.fetchNextPage() })
    expect(discoveryCalls()[1].input.ids).toHaveLength(10)
    expect(discoveryCalls()[1].input.seen).toBeUndefined()
    expect(stored()).toHaveLength(20)
    await act(async () => { await view.result.current.refreshDiscovery() })
    expect(discoveryCalls().at(-1)!.input.seen).toEqual(Array.from({ length: 20 }, (_, i) => key(i + 1)))
    // Shown again: the key moves to the newest end, no key is doubled.
    expect(stored()).toHaveLength(20)
    expect(stored().at(-1)).toBe(key(10))
  })

  it('a personal or a date-order list records nothing', async () => {
    mockSession = { user: { id: 'u1' } }
    api.source = 'OWN'
    await load()
    expect(stored()).toEqual([])
  })

  it('keeps at most 2,000 keys, the oldest leaving first, and drops what is not a key', async () => {
    const old = Array.from({ length: 1995 }, (_, i) => `a${String(i).padStart(7, '0')}`)
    window.localStorage.setItem(DISCOVERY_SEEN_STORAGE_KEY, JSON.stringify(['not-a-key', 7, ...old]))
    await load()
    expect(discoveryCalls()[0].input.seen).toEqual(old)
    expect(stored()).toHaveLength(2000)
    expect(stored()[0]).toBe(old[5])
    expect(stored().at(-1)).toBe(key(10))
  })

  it('blocked storage: the list loads, nothing is sent and nothing throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    const view = await load()
    expect(view.result.current.items).toHaveLength(10)
    expect(discoveryCalls()[0].input.seen).toBeUndefined()
  })

  it('a value that is not a list reads as nothing', async () => {
    window.localStorage.setItem(DISCOVERY_SEEN_STORAGE_KEY, '{"a":1}')
    await load()
    expect(discoveryCalls()[0].input.seen).toBeUndefined()
  })

  const storeKeys = (...n: number[]) => window.localStorage.setItem(DISCOVERY_SEEN_STORAGE_KEY, JSON.stringify(n.map(key)))

  it('an API that does not know `seen` yet is asked again without it, and the list loads', async () => {
    storeKeys(1, 2)
    api.apiWithoutSeen = true
    const view = await load()
    expect(discoveryCalls().map((call) => call.input.seen)).toEqual([[key(1), key(2)], undefined])
    expect(view.result.current.items).toHaveLength(10)
  })

  it('another refusal of a request with `seen` is not retried', async () => {
    storeKeys(1)
    api.failFirst = true
    const view = renderHook(() => useDiscoveryEvents(), { wrapper })
    await waitFor(() => expect(view.result.current.status).toBe('error'))
    expect(discoveryCalls()).toHaveLength(1)
  })

  it('a signed-in viewer on their own list sends no keys', async () => {
    storeKeys(1)
    mockSession = { user: { id: 'u1' } }
    api.source = 'OWN'
    await load()
    expect(discoveryCalls()[0].input.seen).toBeUndefined()
  })

  it('an opted-out viewer reads the shared list whatever the flag says, and sends the keys', async () => {
    storeKeys(1)
    mockSession = { user: { id: 'u1' } }
    api.personalizationEnabled = false
    flagResult = { settled: true, variant: 'control' }
    await load()
    expect(discoveryCalls()[0].input).toMatchObject({ personalized: true, seen: [key(1)] })
    expect(flagCalls.every((call) => call.options.enabled === false)).toBe(true)
  })

  it('a cached "opted out" that is being read again is not taken as the answer: the flag is read', async () => {
    mockSession = { user: { id: 'u1' } }
    flagResult = { settled: true, variant: 'control' }
    queryClient.setQueryData(['getMySettings'], { mySettings: { personalizationAvailable: true, personalizationEnabled: false } })
    await queryClient.invalidateQueries({ queryKey: ['getMySettings'] })
    api.settingsDelayMs = 50
    await load()
    expect(discoveryCalls()[0].input.personalized).toBe(false)
  })

  it('a signed-in viewer on the shared list asks for no next batch', async () => {
    mockSession = { user: { id: 'u1' } }
    api.bucket = Array.from({ length: 12 }, (_, i) => uuid(i + 1))
    await load()
    await act(async () => { await delay(50) })
    expect(count('nextDiscoveryBatch')).toBe(0)
  })
})

describe('reading without a request (enabled: false, AC 9)', () => {
  it('reads the cards of the pinned list from the cache and sends no request on mount', async () => {
    const page = mount()
    await waitFor(() => expect(page.result.current.status).toBe('success'))
    requests.length = 0
    const detail = renderHook(() => useDiscoveryEvents({ enabled: false }), { wrapper })
    expect(detail.result.current.items.map((e) => e.id)).toEqual(range('b', 10))
    expect(detail.result.current.hasNextPage).toBe(true)
    await act(async () => { await detail.result.current.fetchNextPage() })
    expect(discoveryCalls()).toHaveLength(1)
    expect(discoveryCalls()[0].input.ids).toEqual(['b11', 'b12'])
    expect(count('getMySettings')).toBe(0)
    await waitFor(() => expect(detail.result.current.items).toHaveLength(12))
  })
})

describe('the source of the pinned entries', () => {
  it('keeps the source of the answer that gave the ids', async () => {
    api.source = DiscoverySource.Merged
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries[0]!.source).toBe('MERGED')
  })
})

describe('review round 2: the context of a refresh and the visit', () => {
  const firstCalls = () => discoveryCalls().filter((c) => !c.input.ids && !c.input.excludeIds)

  it('a refresh keeps its own list and key when the time filter changes while the mutation runs', async () => {
    api.refreshDelayMs = 250
    const { result, rerender } = renderHook(({ list }) => useDiscoveryEvents({ list }), {
      wrapper,
      initialProps: { list: DiscoveryList.Anytime },
    })
    await waitFor(() => expect(result.current.status).toBe('success'))
    let refreshed: Promise<string> | undefined
    act(() => { refreshed = result.current.refreshDiscovery() })
    rerender({ list: DiscoveryList.Today })
    let outcome: string | undefined
    await act(async () => { outcome = await refreshed })
    // The refresh asked again for ANYTIME (not for TODAY, the list the page shows now) and says nothing about it to the page.
    expect(outcome).toBe('abandoned')
    expect(firstCalls().map((c) => c.input.list)).toEqual(['ANYTIME', 'TODAY', 'ANYTIME'])
    const keys = queryClient.getQueriesData<any>({ queryKey: ['discovery'] }).map(([key]) => (key[1] as any).list)
    expect(keys.sort()).toEqual(['ANYTIME', 'TODAY'])
  })

  it('a sign-out during a refresh does not pin or cache the old viewer\'s list again', async () => {
    api.refreshDelayMs = 250
    const { result, rerender } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let refreshed: Promise<string> | undefined
    act(() => { refreshed = result.current.refreshDiscovery() })
    mockSession = null
    api.source = 'ANONYMOUS'
    act(() => { // what `discardCache` does
      useDiscoveryListStore.getState().clear()
      queryClient.removeQueries({ queryKey: ['discovery'] })
    })
    rerender()
    let outcome: string | undefined
    await act(async () => { outcome = await refreshed })
    expect(outcome).toBe('abandoned')
    await waitFor(() => expect(useDiscoveryListStore.getState().viewer).toBe('anonymous'))
    expect(queryClient.getQueriesData<any>({ queryKey: ['discovery'] }).map(([key]) => (key[1] as any).viewer)).not.toContain('u1')
  })

  it('a refresh of one list does not stale another list\'s first request that is in flight (the epoch is per list)', async () => {
    api.todayDelayMs = 300
    const anytime = mount()
    await waitFor(() => expect(anytime.result.current.status).toBe('success'))
    const today = renderHook(() => useDiscoveryEvents({ list: DiscoveryList.Today }), { wrapper })
    await act(async () => { await anytime.result.current.refreshDiscovery() })
    await waitFor(() => expect(today.result.current.status).toBe('success'))
    const pinned = useDiscoveryListStore.getState().lists.TODAY
    expect(pinned?.entries).toHaveLength(12) // its pin was not skipped
    expect(today.result.current.hasNextPage).toBe(true) // so its scroll goes on
  })

  it('the rebuild answer is not applied once the store belongs to another viewer or visit', async () => {
    api.stale = true
    api.refreshDelayMs = 250
    api.refreshBucket = { ids: ['n1', 'n2', 'b1', 'n3'], source: 'OWN', stale: false }
    const { result } = mount()
    await waitFor(() => expect(result.current.isBuilding).toBe(true))
    act(() => {
      useDiscoveryListStore.getState().clear()
      useDiscoveryListStore.getState().pin('ANYTIME', { ids: ['x1', 'x2'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'other', day: '2026-01-01' })
    })
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries.map((e) => e.id)).toEqual(['x1', 'x2'])
  })

  it('the rebuild answer is not applied to a list a user refresh re-pinned meanwhile', async () => {
    api.stale = true
    api.refreshDelayMs = 250
    api.refreshBucket = { ids: ['n1', 'n2', 'b1', 'n3'], source: 'OWN', stale: false }
    const { result } = mount()
    await waitFor(() => expect(result.current.isBuilding).toBe(true))
    act(() => { bumpListEpoch('u1', DiscoveryList.Anytime) }) // a user refresh pinned a newer order of this list
    await waitFor(() => expect(result.current.isBuilding).toBe(false))
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.entries).toHaveLength(12) // not 13: nothing was replaced
  })

  it('a slice in flight when the rebuild replaced the upcoming ids counts nothing; the next page follows the new order', async () => {
    api.stale = true
    api.refreshDelayMs = 100
    api.idsDelayMs = 500
    api.refreshBucket = { ids: ['n1', 'n2', 'b1', 'n3'], source: 'OWN', stale: false }
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    let late: Promise<unknown> | undefined
    act(() => { late = result.current.fetchNextPage() }) // sends b11 and b12
    await act(async () => { await late })
    expect(useDiscoveryListStore.getState().lists.ANYTIME!.requestedCount).toBe(10)
    expect(result.current.items).toHaveLength(10)
    expect(result.current.hasNextPage).toBe(true)
    api.idsDelayMs = 0
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls().at(-1)!.input.ids).toEqual(['n1', 'n2', 'n3'])
    expect(result.current.items.map((e) => e.id)).toEqual([...range('b', 10), 'n1', 'n2', 'n3'])
  })

  it('the control arm is frozen for the visit, also when the page is left and entered again', async () => {
    flagResult = { settled: true, variant: 'control' }
    const first = mount()
    await waitFor(() => expect(first.result.current.status).toBe('success'))
    first.unmount()
    flagResult = { settled: true, variant: 'test' }
    const second = mount()
    await waitFor(() => expect(second.result.current.status).toBe('success'))
    expect(discoveryCalls()).toHaveLength(1)
    expect(second.result.current.queryKey[1]).toMatchObject({ personalized: false })
  })

  it('a new visit (clear, as on sign-out and sign-in or a reset) asks for the rebuild again and takes the day of its own zone', async () => {
    api.stale = true
    tzState = { timezone: 'Etc/GMT+12', settled: true }
    const first = mount()
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(1))
    await waitFor(() => expect(first.result.current.isBuilding).toBe(false))
    first.unmount()
    act(() => { useDiscoveryListStore.getState().clear() })
    queryClient.clear()
    tzState = { timezone: 'Etc/GMT-14', settled: true }
    const second = mount()
    await waitFor(() => expect(count('refreshDiscoveryBucket')).toBe(2))
    expect(useDiscoveryListStore.getState().day).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT-14' }).format(new Date()))
    await waitFor(() => expect(second.result.current.isBuilding).toBe(false))
  })

  it('the first request does not wait for ever when getMySettings stays pending (offline, paused)', async () => {
    api.settingsDelayMs = 4000
    const { result } = mount({ settingsTimeoutMs: 100 })
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(discoveryCalls()[0].input.personalized).toBe(true) // treated as "not available": no control arm, no flag
    expect(flagCalls.every((c) => c.options.enabled === false)).toBe(true)
  })
})

describe('review round 3: current list and the frozen arm', () => {
  it('the current list survives a clear() while the page stays mounted', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    expect(useDiscoveryListStore.getState().currentList).toBe(DiscoveryList.Anytime)
    act(() => useDiscoveryListStore.getState().clear())
    expect(useDiscoveryListStore.getState().currentList).toBe(DiscoveryList.Anytime)
  })

  it('a clear() with the page mounted and the viewer unchanged freezes the arm and the day again (a new visit)', async () => {
    flagResult = { settled: true, variant: 'control' }
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('success'))
    const viewer = (result.current.queryKey[1] as { viewer: string }).viewer
    await waitFor(() => expect(getFrozenPersonalized(viewer)).toBe(false))
    act(() => useDiscoveryListStore.getState().clear())
    await waitFor(() => expect(getFrozenPersonalized(viewer)).toBe(false))
  })

  it('a settings answer that comes after the wait does not change the arm or the key of the visit (review 2 item 1)', async () => {
    api.settingsDelayMs = 300
    flagResult = { settled: true, variant: 'control' }
    const { result } = mount({ settingsTimeoutMs: 50 })
    await waitFor(() => expect(discoveryCalls().length).toBeGreaterThan(0))
    await waitFor(() => expect(result.current.status).toBe('success'))
    const keyBefore = JSON.stringify(result.current.queryKey)
    expect(discoveryCalls()[0].input.personalized).toBe(true)
    // The late answer arrives (personalizationAvailable: true) and must not turn the flag on or move the key.
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(result.current.status).toBe('success')
    expect(JSON.stringify(result.current.queryKey)).toBe(keyBefore)
    expect(discoveryCalls().every((call) => call.input.personalized === true)).toBe(true)
    expect(flagCalls.every((c) => c.options.enabled === false)).toBe(true) // the flag is not read for this visit
    expect(useDiscoveryListStore.getState().personalized).toBe(true)
    // The detail page's Next and Previous read the cards that are shown, under the same key.
    const detail = renderHook(() => useDiscoveryEvents({ enabled: false }), { wrapper })
    expect(JSON.stringify(detail.result.current.queryKey)).toBe(keyBefore)
    expect(detail.result.current.items.map((e) => e.id)).toEqual(result.current.items.map((e) => e.id))
    expect(result.current.items.length).toBeGreaterThan(0)
  })
})

describe('the next batch (Story 15.9 AC 17, 18, 19, 22)', () => {
  const batchCalls = () => requests.filter((r) => r.operation === 'nextDiscoveryBatch').map((r) => r.variables)
  const mountList = () => renderHook(() => useDiscoveryEvents({ list: DiscoveryList.Anytime }), { wrapper })
  const pinnedList = () => useDiscoveryListStore.getState().lists.ANYTIME!
  /** One macrotask: the effects and the `.then` of an answer that has already arrived have run. No wall-clock value is asserted after it. */
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  /** Every mutation of the client has answered (nothing in flight), then one flush for the `.then` that follows. */
  const answered = async () => {
    await waitFor(() => expect(queryClient.getMutationCache().getAll().every((m) => m.state.status !== 'pending')).toBe(true))
    await flush()
  }
  const pinInfo = (ids: string[]) => ({ ids, source: DiscoverySource.Own, generatedAt: 'g' })
  const gate = () => {
    let open!: () => void
    api.batchGate = new Promise<void>((resolve) => { open = resolve })
    return open
  }

  it('is sent once for the crossing with the pinned entries as excludeIds, and its ids are appended with source OWN', async () => {
    api.bucket = range('b', 40)
    api.batch = range('n', 5)
    const { result } = mountList()
    await waitFor(() => expect(result.current.items).toHaveLength(10))
    await flush()
    // 30 of 40 remain: not yet.
    expect(batchCalls()).toHaveLength(0)
    expect(pinnedList().nextBatchCalls).toBe(0)
    await act(async () => { await result.current.fetchNextPage() })
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    expect(batchCalls()[0]).toMatchObject({ list: 'ANYTIME', timezone: 'Asia/Jakarta', excludeIds: range('b', 40) })
    expect(batchCalls()[0]).not.toHaveProperty('latitude')
    await waitFor(() => expect(pinnedList().entries).toHaveLength(45))
    expect(pinnedList().entries.slice(40).map((e) => [e.id, e.source])).toEqual(range('n', 5).map((id) => [id, DiscoverySource.Own]))
    expect(pinnedList().nextBatchCalls).toBe(1)
    expect(batchCalls()).toHaveLength(1)
  })

  it('Not interested (15.8) with the next batch (15.9): dismissed ids do not move the trigger and stay in excludeIds', async () => {
    api.bucket = range('b', 40)
    api.batch = range('n', 5)
    const { result } = mountList()
    await waitFor(() => expect(result.current.items).toHaveLength(10))
    await flush()
    api.marked = ['b1', 'b2', 'b3', 'b4', 'b5']
    act(() => { for (const id of api.marked) useDiscoveryListStore.getState().dismiss(id) })
    await flush()
    expect(batchCalls()).toHaveLength(0) // 30 of 40 unrequested: dismissals alone do not start it
    await act(async () => { await result.current.fetchNextPage() })
    // The same crossing as without dismissals (20 unrequested): the count is of unrequested entries, which a dismissal cannot change.
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    expect(batchCalls()[0]).toMatchObject({ excludeIds: range('b', 40) }) // dismissed ids included: the server must not offer them again
    await waitFor(() => expect(pinnedList().entries).toHaveLength(45))
    expect(result.current.items.map((e) => e.id)).not.toContain('b1')
  })

  it('a batch card is loaded by an ids call with limit 10 (AC 19)', async () => {
    api.batch = ['n1', 'n2']
    const { result } = mountList()
    await waitFor(() => expect(pinnedList().entries).toHaveLength(14))
    await act(async () => { await result.current.fetchNextPage() })
    const last = discoveryCalls().at(-1)
    expect(last).toMatchObject({ limit: 10, offset: 0, input: { list: 'ANYTIME', ids: ['b11', 'b12', 'n1', 'n2'] } })
    await waitFor(() => expect(result.current.items.map((e) => e.id).slice(-2)).toEqual(['n1', 'n2']))
  })

  it('an empty answer changes nothing, shows nothing, is not asked again and the list goes on in date order', async () => {
    api.batch = []
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(true)
    await act(async () => { await result.current.fetchNextPage() })
    await act(async () => { await result.current.fetchNextPage() })
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
    expect(pinnedList().entries).toHaveLength(12)
    expect(pinnedList().continuation.length).toBeGreaterThan(0)
    expect(result.current.status).toBe('success')
  })

  it('a failed answer counts, appends nothing and is not retried', async () => {
    api.batch = 'fail'
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(true)
    await act(async () => { await result.current.fetchNextPage() })
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
    expect(pinnedList().entries).toHaveLength(12)
    expect(result.current.error).toBeNull()
  })

  it('"not asked again in this visit" survives leaving the page and coming back: a new hook instance does not ask (AC 18)', async () => {
    api.batch = []
    const first = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    first.unmount()
    const second = mountList()
    await waitFor(() => expect(second.result.current.status).toBe('success'))
    await flush()
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
  })

  it('a second hook instance cannot send a call while one is in flight', async () => {
    const open = gate()
    api.batch = ['n1']
    mountList()
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await flush()
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
    open()
    await answered()
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
  })

  it('once per crossing: a small answer that leaves the remaining count at or under 20 does not ask again (AC 17)', async () => {
    api.batch = ['n1']
    mountList()
    await waitFor(() => expect(pinnedList().entries).toHaveLength(13))
    await answered()
    // 13 entries, 10 loaded: still 3 remain, so this is the same crossing.
    expect(batchCalls()).toHaveLength(1)
    expect(pinnedList().nextBatchCalls).toBe(1)
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(false)
  })

  it('asks at most twice per visit: a second crossing asks again, a third is stopped by the cap alone (no give-up, crossing open)', async () => {
    api.bucket = range('b', 12)
    api.batch = range('x', 40)
    mountList()
    await waitFor(() => expect(pinnedList().entries).toHaveLength(52))
    await answered()
    // 52 entries, 10 loaded: 42 remain, above the threshold: the crossing is open again.
    expect(batchCalls()).toHaveLength(1)
    await waitFor(() => expect(batchGuard.crossingUsed('u1', DiscoveryList.Anytime)).toBe(false))
    api.batch = range('y', 60)
    act(() => { useDiscoveryListStore.getState().markRequested(DiscoveryList.Anytime, 40) })
    await waitFor(() => expect(pinnedList().entries).toHaveLength(112))
    await answered()
    expect(batchCalls()).toHaveLength(2)
    expect(batchCalls()[1].excludeIds).toHaveLength(52)
    expect(pinnedList().nextBatchCalls).toBe(2)
    // 112 entries, 40 loaded: 72 remain, the crossing is open again; 100 loaded leaves 12, a new crossing: only the cap can stop it now.
    await waitFor(() => expect(batchGuard.crossingUsed('u1', DiscoveryList.Anytime)).toBe(false))
    act(() => { useDiscoveryListStore.getState().markRequested(DiscoveryList.Anytime, 100) })
    await flush()
    expect(batchGuard.crossingUsed('u1', DiscoveryList.Anytime)).toBe(false)
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(false)
    expect(pinnedList().nextBatchCalls).toBe(2)
    expect(batchCalls()).toHaveLength(2)
  })

  it('a refresh does not give two more calls: the counter and the give-up last for the visit and list (AC 18, owner 2026-12-27)', async () => {
    api.batch = ['n1']
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    expect(pinnedList().nextBatchCalls).toBe(1)
    // First refresh: a new pin with a new crossing; the second (last) call is still allowed.
    await act(async () => { await result.current.refreshDiscovery() })
    await waitFor(() => expect(batchCalls()).toHaveLength(2))
    await answered()
    expect(pinnedList().nextBatchCalls).toBe(2)
    // Second refresh: the crossing is open again but the visit is out of calls.
    await act(async () => { await result.current.refreshDiscovery() })
    await flush()
    expect(pinnedList().nextBatchCalls).toBe(2)
    expect(batchCalls()).toHaveLength(2)
  })

  it('a refresh does not ask again after a refused or empty answer: the give-up lasts for the visit and list', async () => {
    api.batch = []
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(true)
    await act(async () => { await result.current.refreshDiscovery() })
    await flush()
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(true)
    expect(pinnedList().nextBatchCalls).toBe(1)
    expect(batchCalls()).toHaveLength(1)
  })

  it('with 1,000 entries pinned no call is claimed or sent', async () => {
    api.bucket = range('b', MAX_PINNED_ENTRIES)
    const { result } = mountList()
    await waitFor(() => expect(result.current.status).toBe('success'))
    act(() => { useDiscoveryListStore.getState().markRequested(DiscoveryList.Anytime, 990) })
    await flush()
    expect(pinnedList().entries).toHaveLength(MAX_PINNED_ENTRIES)
    expect(pinnedList().nextBatchCalls).toBe(0)
    expect(batchCalls()).toHaveLength(0)
  })

  it('an answer that adds entries bumps the list epoch: a slice request already in flight does not count itself and is asked again from the new order', async () => {
    const open = gate()
    api.batch = ['n1']
    api.idsDelayMs = 150
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    // The slice request (the ids after the 10 shown) is on the wire while the batch answer lands.
    let slice!: Promise<unknown>
    act(() => { slice = result.current.fetchNextPage() })
    await waitFor(() => expect(discoveryCalls().some((c) => c.input.ids)).toBe(true))
    expect(discoveryCalls().at(-1).input.ids).toEqual(['b11', 'b12'])
    open()
    await act(async () => { await slice })
    await waitFor(() => expect(pinnedList().entries).toHaveLength(13))
    // It began under the old order, so it counted nothing: requestedCount is still 10, not 12.
    expect(pinnedList().requestedCount).toBe(10)
    api.idsDelayMs = 0
    await act(async () => { await result.current.fetchNextPage() })
    expect(discoveryCalls().at(-1).input.ids).toEqual(['b11', 'b12', 'n1'])
    expect(pinnedList().requestedCount).toBe(13)
  })

  it('a call still in flight when a refresh pinned a new order: its answer is dropped, the crossing opens again and the new order asks when the call ends', async () => {
    const open = gate()
    api.batch = ['n1', 'n2']
    const { result } = mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await act(async () => { await result.current.refreshDiscovery() })
    // The new order cannot ask while the old call is in flight; nothing else changes the effect's inputs until that call ends.
    await flush()
    expect(batchCalls()).toHaveLength(1)
    open()
    await waitFor(() => expect(batchCalls()).toHaveLength(2))
    await answered()
    // The first answer was not applied (the second call's excludeIds hold the 12 bucket ids only), and it still counts: 2 of 2.
    expect(batchCalls()[1].excludeIds).toEqual(range('b', 12))
    expect(pinnedList().nextBatchCalls).toBe(2)
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(false)
  })

  it('a stale rebuild and a batch together: the batch waits for the rebuild, so the rebuilt order is kept and the batch is sent from it', async () => {
    api.stale = true
    api.refreshDelayMs = 80
    api.refreshBucket = { ids: [...range('b', 12), 'r1', 'r2'], source: 'OWN', stale: false }
    api.batch = ['n1']
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    const operations = requests.map((r) => r.operation)
    expect(operations.indexOf('refreshDiscoveryBucket')).toBeGreaterThan(-1)
    expect(operations.indexOf('nextDiscoveryBatch')).toBeGreaterThan(operations.indexOf('refreshDiscoveryBucket'))
    expect(batchCalls()[0].excludeIds).toContain('r2')
    expect(pinnedList().entries.map((e) => e.id)).toEqual([...range('b', 12), 'r1', 'r2', 'n1'])
    expect(count('refreshDiscoveryBucket')).toBe(1)
  })

  it('an answer that lands after another viewer was pinned (no clear() before it) is dropped', async () => {
    const open = gate()
    api.batch = ['n1', 'n2']
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    act(() => useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, pinInfo(['v1', 'v2']), { viewer: 'u2', day: '2026-12-27' }))
    open()
    await answered()
    const store = useDiscoveryListStore.getState()
    expect(store.viewer).toBe('u2')
    expect(store.lists.ANYTIME!.entries.map((e) => e.id)).toEqual(['v1', 'v2'])
    expect(store.lists.ANYTIME!.nextBatchCalls).toBe(0)
  })

  it('an answer that lands after a sign-out (clear(), what the auth provider calls) writes nothing and gives nothing up', async () => {
    const open = gate()
    api.batch = ['n1', 'n2']
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    act(() => useDiscoveryListStore.getState().clear())
    open()
    await answered()
    expect(useDiscoveryListStore.getState().lists.ANYTIME?.entries.map((e) => e.id) ?? []).not.toContain('n1')
    expect(batchGuard.hasGivenUp('u1', DiscoveryList.Anytime)).toBe(false)
  })

  it('sends the location only when it is granted', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: -6.2, longitude: 106.8 }, permissionStatus: 'granted' })
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    expect(batchCalls()[0]).toMatchObject({ latitude: -6.2, longitude: 106.8 })
  })

  it.each(['denied', 'prompt'] as const)('sends no location when the permission is %s, whatever coordinate is stored', async (permissionStatus) => {
    useViewerLocationStore.setState({ coordinate: { latitude: -6.2, longitude: 106.8 }, permissionStatus })
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    expect(batchCalls()[0]).not.toHaveProperty('latitude')
    expect(batchCalls()[0]).not.toHaveProperty('longitude')
  })

  // Each gate alone keeps the call away (nothing claimed, nothing sent), and the same setup with that gate lifted does call: the gate is what
  // holds it back, not an accident of the fixture.
  const gates: Array<{ name: string; close: () => void; open: () => void }> = [
    { name: 'a signed-out visitor', close: () => { mockSession = null }, open: () => { mockSession = { user: { id: 'u1' } } } },
    { name: 'the personalization switch off', close: () => { api.personalizationAvailable = false }, open: () => { api.personalizationAvailable = true } },
    { name: 'a date-order list', close: () => { api.source = 'DATE' }, open: () => { api.source = 'OWN' } },
    { name: 'the control arm', close: () => { flagResult = { settled: true, variant: 'control' } }, open: () => { flagResult = { settled: true, variant: 'test' } } },
  ]
  it.each(gates)('sends nothing for $name, and calls once with that gate lifted', async ({ close, open }) => {
    close()
    const closed = mountList()
    await waitFor(() => expect(closed.result.current.status).toBe('success'))
    await flush()
    expect(batchCalls()).toHaveLength(0)
    expect(useDiscoveryListStore.getState().lists.ANYTIME?.nextBatchCalls ?? 0).toBe(0)
    closed.unmount()
    open()
    useDiscoveryListStore.getState().clear()
    queryClient.clear()
    resetDiscoveryVisitForTests()
    mountList()
    await waitFor(() => expect(batchCalls()).toHaveLength(1))
    await answered()
    expect(pinnedList().nextBatchCalls).toBe(1)
  })

  it('a hook that is not enabled (a search or filter list) sends nothing', async () => {
    renderHook(() => useDiscoveryEvents({ list: DiscoveryList.Anytime, enabled: false }), { wrapper })
    await flush()
    expect(batchCalls()).toHaveLength(0)
    expect(requests).toHaveLength(0)
  })
})
