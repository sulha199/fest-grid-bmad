import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { buildScoutListKey } from '@festgrid/domain/scout'
import type { Coordinates, ScoutFilter } from '@festgrid/shared-types'
import { graphqlClient } from '@/lib/graphql-client'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import { hashScoutListKey, SCOUT_LIST_STORAGE_KEY, useScoutListStore } from '@/lib/state/scout-list-store'
import * as requestModule from './scout-list-requests'
import { SCOUT_CHECK_TIMEOUT_MS, SCOUT_POSITION_WAIT_MS, useScoutList } from './use-scout-list'
import {
  cardOf, countOf, FICTIONAL_LAT, FICTIONAL_LNG, idRange, makeFilter, makeServer, makeWrapper, newCatalogue, type Catalogue,
} from './scout-list-test-harness'

const mockSession = vi.hoisted(() => ({ value: { user: { id: 'user-a' } } as unknown }))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession.value, isLoading: false }) }))
const mockZone = vi.hoisted(() => ({ value: { timezone: 'Asia/Jakarta', settled: true } }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => mockZone.value }))
const mockCapture = vi.hoisted(() => vi.fn())
vi.mock('@/lib/hooks/useViewerLocation', () => ({ useViewerLocation: () => ({ captureExplicit: mockCapture }) }))

let catalogue: Catalogue
const server = makeServer(() => catalogue)
let requestSpy = vi.spyOn(graphqlClient, 'request')
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

const NOW = new Date('2026-12-25T07:00:00Z') // Friday 14:00 in Asia/Jakarta
const FILTER = makeFilter('f1')
const FILTERS = [FILTER]
const NO_SAVED = new Map<string, Coordinates>()
const tick = (ms: number) => vi.setSystemTime(Date.now() + ms)
const requests = () => requestSpy.mock.calls.length
const stored = () => window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)
const visible = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
const flush = () => act(async () => { await Promise.resolve() })

interface Seen { status: string; events: string[]; anchor: string | null }
let seen: Seen[]

function mount(opts: { filters?: ScoutFilter[] | null; saved?: Map<string, Coordinates> | null; top?: () => string | null; swap?: () => void; ctx?: ReturnType<typeof makeWrapper> } = {}) {
  const ctx = opts.ctx ?? makeWrapper()
  const filters = opts.filters === undefined ? FILTERS : opts.filters
  const saved = opts.saved === undefined ? NO_SAVED : opts.saved
  const hook = renderHook(
    () => {
      const result = useScoutList({ filters, savedLocations: saved, getTopVisibleEventId: opts.top, onBeforeSwap: opts.swap })
      seen.push({ status: result.status, events: result.events.map((event) => event.id), anchor: result.anchorEventId })
      return result
    },
    { wrapper: ctx.Wrapper },
  )
  return { ...hook, ctx }
}

async function seedEntry(over: Record<string, unknown> = {}, filters: ScoutFilter[] = FILTERS) {
  const hash = await hashScoutListKey(buildScoutListKey({ filters, places: { devicePosition: null, savedLocations: NO_SAVED }, timezone: 'Asia/Jakarta' }))
  window.localStorage.setItem(
    SCOUT_LIST_STORAGE_KEY,
    JSON.stringify({ v: 1, userId: 'user-a', filtersHash: hash, day: '2026-12-25', catalogueVersion: 'v1', ids: catalogue.ids.slice(0, 1000), hasMore: false, ...over }),
  )
}

const ready = (result: { current: { status: string } }) => waitFor(() => expect(result.current.status).toBe('ready'))
// React Query tells React about a finished page on a zero-delay timer (its notify scheduler): one macrotask is flushed, nothing is slept.
const more = async (result: { current: { fetchNextPage(): Promise<unknown> } }) => {
  await act(async () => {
    await result.current.fetchNextPage()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
const loadAll = async (result: { current: { hasNextPage: boolean; fetchNextPage(): Promise<unknown> } }) => {
  while (result.current.hasNextPage) await more(result)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  catalogue = newCatalogue()
  seen = []
  mockSession.value = { user: { id: 'user-a' } }
  mockZone.value = { timezone: 'Asia/Jakarta', settled: true }
  mockCapture.mockReset()
  requestSpy = vi.spyOn(graphqlClient, 'request')
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  useViewerLocationStore.setState({ coordinate: null, capturedAt: null, permissionStatus: 'prompt', permissionStatusResolved: false })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  cleanup() // no globals: a hook left mounted would keep answering the next test's events
  vi.restoreAllMocks()
  vi.useRealTimers()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
})

describe('A. requests (AC 1 to 4)', () => {
  it('without an entry: one ID search, then card reads of 20 ids, each with C worked out for its own now', async () => {
    const { result } = mount()
    await ready(result)
    expect(countOf(catalogue, 'ids')).toBe(1)
    expect(countOf(catalogue, 'cards')).toBe(1)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20)) // in the order of the ids, though the server answered reversed
    expect(result.current.hasNextPage).toBe(true)
    const [first] = catalogue.log.filter((l) => l.op === 'cards')
    expect(first!.variables.limit).toBe(20)
    tick(5 * 60_000)
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(30))
    expect(result.current.hasNextPage).toBe(false)
    const cards = catalogue.log.filter((l) => l.op === 'cards')
    expect(cards).toHaveLength(2)
    const condition = (entry: (typeof cards)[number]) => (entry.variables.query as { conditions: unknown[] }).conditions[1]
    expect(condition(cards[0]!)).not.toEqual(condition(cards[1]!)) // `notEnded.now` moved: no frozen condition
    expect((cards[1]!.variables.query as { conditions: Array<{ value: string[] }> }).conditions[0]!.value).toEqual(idRange(10, 20))
  })

  it('a valid entry costs exactly one request: the card read of the first slice, and no ID search', async () => {
    await seedEntry()
    const { result } = mount()
    await ready(result)
    expect(requests()).toBe(1)
    expect(countOf(catalogue, 'cards')).toBe(1)
    expect(countOf(catalogue, 'ids')).toBe(0)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20))
  })

  it('a valid list checked less than a minute ago (back from a detail page) sends no request at all', async () => {
    const ctx = makeWrapper()
    const first = mount({ ctx })
    await ready(first.result)
    first.unmount()
    const before = requests()
    tick(30_000)
    const second = mount({ ctx })
    expect(second.result.current.status).toBe('ready')
    expect(second.result.current.events).toHaveLength(20) // at once, from the first render
    await flush()
    expect(requests()).toBe(before)
  })

  it('walks 2,300 ids by ids sent: id notIn for later blocks, never an offset', async () => {
    catalogue = newCatalogue(idRange(2300))
    const { result } = mount()
    await ready(result)
    await loadAll(result)
    expect(result.current.events).toHaveLength(2300)
    expect(new Set(result.current.events.map((e) => e.id)).size).toBe(2300)
    const ids = catalogue.log.filter((l) => l.op === 'ids')
    expect(ids).toHaveLength(3)
    expect((ids[0]!.variables.query as { operator: string }).operator).toBe('and') // C itself for the first block
    const later = ids[1]!.variables.query as { conditions: Array<{ operator?: string; value?: string[] }> }
    expect(later.conditions[0]).toMatchObject({ field: 'id', operator: 'notIn' })
    expect(later.conditions[0]!.value).toHaveLength(1000)
    expect((ids[2]!.variables.query as typeof later).conditions[0]!.value).toHaveLength(2000)
    expect(countOf(catalogue, 'cards')).toBe(115)
    for (const entry of catalogue.log) {
      expect(Object.keys(entry.variables)).not.toContain('offset')
      expect(JSON.stringify(entry.variables)).not.toContain('offset')
    }
  })

  it('advances by ids sent: an id that comes back with no card leaves no card and is never asked again', async () => {
    catalogue.dropped = new Set(['ev-3', 'ev-4', 'ev-25'])
    const { result } = mount()
    await ready(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20).filter((id) => id !== 'ev-3' && id !== 'ev-4'))
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(30).filter((id) => !catalogue.dropped.has(id)))
    const cards = catalogue.log.filter((l) => l.op === 'cards')
    expect(cards).toHaveLength(2)
    expect(result.current.hasNextPage).toBe(false)
  })

  it('an empty result is ready with no events, and nothing is cached on the device', async () => {
    catalogue = newCatalogue([])
    const { result } = mount()
    await ready(result)
    expect(result.current.events).toEqual([])
    expect(countOf(catalogue, 'cards')).toBe(0)
    expect(stored()).toBeNull()
  })

  it('no usable filter: ready, no events, no request', async () => {
    const { result } = mount({ filters: [] })
    await ready(result)
    expect(requests()).toBe(0)
    expect(result.current.events).toEqual([])
  })

  it('waits (no request) while filters or saved locations are still loading, and without a session', async () => {
    const loadingFilters = mount({ filters: null })
    expect(loadingFilters.result.current.status).toBe('waiting')
    const loadingSaved = mount({ saved: null })
    expect(loadingSaved.result.current.status).toBe('waiting')
    mockSession.value = null
    const signedOut = mount()
    expect(signedOut.result.current.status).toBe('waiting')
    mockSession.value = { user: { id: 'user-a' } }
    mockZone.value = { timezone: 'Asia/Jakarta', settled: false }
    const zoneLoading = mount()
    expect(zoneLoading.result.current.status).toBe('waiting')
    await flush()
    expect(requests()).toBe(0)
  })
})

describe('B. the entry on the device (AC 6 to 9)', () => {
  it('writes exactly the seven fields and nothing of the filters', async () => {
    const { result } = mount()
    await ready(result)
    const entry = JSON.parse(stored()!)
    expect(Object.keys(entry).sort()).toEqual(['catalogueVersion', 'day', 'filtersHash', 'hasMore', 'ids', 'userId', 'v'])
    expect(entry).toMatchObject({ v: 1, userId: 'user-a', day: '2026-12-25', catalogueVersion: 'v1', hasMore: false })
    expect(entry.filtersHash).toMatch(/^[0-9a-f]{64}$/)
    expect(stored()).not.toContain('zzfictionalkeyword')
    expect(stored()).not.toContain('Asia/Jakarta')
  })

  it('does not write for a null catalogue version, and the next open searches again', async () => {
    catalogue.version = null
    const { result } = mount()
    await ready(result)
    expect(stored()).toBeNull()
    expect(result.current.events).toHaveLength(20)
  })

  it('does not write while a taking-part filter uses the device position (the position is never written)', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now(), permissionStatus: 'granted' })
    const near = makeFilter('f2', { location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })
    const { result } = mount({ filters: [near] })
    await ready(result)
    expect(stored()).toBeNull()
    expect(useScoutListStore.getState().devicePosition).toEqual({ latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG })
    const query = JSON.stringify(catalogue.log[0]!.variables)
    expect(query).toContain('withinRadius')
  })

  it('falls back to memory with a blocked Storage: no throw, no console line', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const { result } = mount()
    await ready(result)
    expect(result.current.events).toHaveLength(20)
    expect(error).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps the list in memory without crypto.subtle (the key text stands in, never written)', async () => {
    vi.stubGlobal('crypto', {})
    const { result } = mount()
    await ready(result)
    expect(result.current.events).toHaveLength(20)
    expect(stored()).toBeNull()
    vi.unstubAllGlobals()
  })

  it.each([
    ['another account', { userId: 'user-b' }],
    ['other filters', { filtersHash: 'f'.repeat(64) }],
    ['another viewer day', { day: '2026-12-24' }],
  ])('drops an entry of %s: the open goes on as no entry (one ID search), and the stale entry is gone at once', async (_name, over) => {
    await seedEntry(over)
    catalogue.failIds = true // the new list is never written, so only the drop can have removed the stale entry
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(countOf(catalogue, 'ids')).toBe(1)
    expect(stored()).toBeNull()
  })

  it.each([
    ['another account', { userId: 'user-b' }],
    ['other filters', { filtersHash: 'f'.repeat(64) }],
    ['another viewer day', { day: '2026-12-24' }],
  ])('an entry of %s is replaced by the new list of this account', async (_name, over) => {
    await seedEntry(over)
    const { result } = mount()
    await ready(result)
    expect(JSON.parse(stored()!).userId).toBe('user-a')
  })

  it('treats a stored value that does not parse as no entry', async () => {
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, '{not json')
    const { result } = mount()
    await ready(result)
    expect(countOf(catalogue, 'ids')).toBe(1)
  })

  it('an edited saved location (coordinates or radius) is other filter contents', async () => {
    const saved = makeFilter('f3', { location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 5000 } })
    const place = new Map([['loc-1', { latitude: -6.2, longitude: 106.8 }]])
    const ctx = makeWrapper()
    const first = mount({ filters: [saved], saved: place, ctx })
    await ready(first.result)
    expect(stored()).not.toBeNull() // a saved place may be on the device (as a hash)
    first.unmount()
    useScoutListStore.setState({ ids: [], userId: null }) // a new page load: memory empty, the entry stays
    const before = countOf(catalogue, 'ids')
    const moved = mount({ filters: [saved], saved: new Map([['loc-1', { latitude: -6.21, longitude: 106.8 }]]), ctx })
    await ready(moved.result)
    expect(countOf(catalogue, 'ids')).toBe(before + 1)
    moved.unmount()
    useScoutListStore.setState({ ids: [], userId: null })
    const wider = { ...saved, location: { kind: 'SAVED_LOCATION' as const, locationPreferenceId: 'loc-1', radiusMeters: 9000 } }
    const radius = mount({ filters: [wider], saved: new Map([['loc-1', { latitude: -6.21, longitude: 106.8 }]]), ctx })
    await ready(radius.result)
    expect(countOf(catalogue, 'ids')).toBe(before + 2)
  })

  it('a list built with the device position is rebuilt when the device moved far, not for a short move', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: -6.2, longitude: 106.8 }, capturedAt: Date.now(), permissionStatus: 'granted' })
    const near = makeFilter('f2', { location: { kind: 'CURRENT_POSITION', radiusMeters: 20_000 } })
    const { result } = mount({ filters: [near] })
    await ready(result)
    expect(countOf(catalogue, 'ids')).toBe(1)
    tick(61_000)
    act(() => useViewerLocationStore.getState().setCoordinate({ latitude: -6.2 + 0.0045, longitude: 106.8 }, Date.now())) // about 500 m
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
    expect(countOf(catalogue, 'ids')).toBe(1) // 500 m of a 2,000 m threshold: a check, not a search
    tick(61_000)
    act(() => useViewerLocationStore.getState().setCoordinate({ latitude: -6.2 + 0.05, longitude: 106.8 }, Date.now())) // about 5.5 km
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'ids')).toBe(2))
  })

  it('hands only the usable filters to hasDeviceMoved: a broken filter with a small radius does not cause a search', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: -6.2, longitude: 106.8 }, capturedAt: Date.now(), permissionStatus: 'granted' })
    const good = makeFilter('good', { location: { kind: 'CURRENT_POSITION', radiusMeters: 20_000 } })
    const broken = makeFilter('broken', { keyword: '#', location: { kind: 'CURRENT_POSITION', radiusMeters: 1000 } })
    const { result } = mount({ filters: [good, broken] })
    await ready(result)
    expect(result.current.problems.get('broken')).toBe('NOTHING_TO_MATCH')
    tick(61_000)
    act(() => useViewerLocationStore.getState().setCoordinate({ latitude: -6.2 + 0.009, longitude: 106.8 }, Date.now())) // about 1 km: > 500 m, < 2 km
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
    expect(countOf(catalogue, 'ids')).toBe(1)
  })
})

describe('C. checks (AC 10 to 15)', () => {
  it('checks at most once a minute: 59,999 ms no request, 60,000 ms exactly one', async () => {
    const { result } = mount()
    await ready(result)
    expect(requests()).toBe(2)
    tick(59_999)
    await visible()
    await flush()
    expect(requests()).toBe(2)
    tick(1)
    await visible()
    await waitFor(() => expect(requests()).toBe(3))
    expect(countOf(catalogue, 'cards')).toBe(2)
    expect(countOf(catalogue, 'ids')).toBe(1)
  })

  it('open, return and online all run the same check', async () => {
    const { result } = mount()
    await ready(result)
    tick(61_000)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
    tick(61_000)
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(3))
  })

  it('does not check when the tab is hidden again', async () => {
    const { result } = mount()
    await ready(result)
    tick(61_000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    await visible()
    await flush()
    expect(requests()).toBe(2)
  })

  it('another version on open: no old card is drawn, the search comes first, then the new cards', async () => {
    catalogue = newCatalogue(['new-0', 'new-1', ...idRange(30)], 'v2')
    await seedEntry({ catalogueVersion: 'v1', ids: idRange(30) })
    const { result } = mount()
    await ready(result)
    expect(catalogue.log.map((l) => l.op)).toEqual(['cards', 'ids', 'cards'])
    expect(result.current.events.slice(0, 3).map((e) => e.id)).toEqual(['new-0', 'new-1', 'ev-0'])
    const firstDrawn = seen.findIndex((s) => s.events.length > 0)
    expect(seen[firstDrawn]!.events[0]).toBe('new-0') // never a card of the old list
    expect(seen.slice(0, firstDrawn).every((s) => s.status !== 'ready')).toBe(true)
    expect(JSON.parse(stored()!).catalogueVersion).toBe('v2')
  })

  it('a card read whose version is null counts as another version', async () => {
    await seedEntry()
    catalogue.cardsVersion = null
    const { result } = mount()
    await ready(result)
    expect(countOf(catalogue, 'ids')).toBe(1)
  })

  describe('another version on return (AC 12, 13)', () => {
    const newerCatalogue = (top: string | null, drop: string[] = []) => {
      catalogue.ids = ['new-0', 'new-1', 'new-2', ...catalogue.ids.filter((id) => !drop.includes(id))]
      catalogue.version = 'v2'
      void top
    }

    it('searches in the background, keeps the old cards, then swaps in one render with the anchor loaded', async () => {
      const { result } = mount({ top: () => 'ev-3' })
      await ready(result)
      newerCatalogue('ev-3')
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(catalogue.log.map((l) => l.op)).toEqual(['ids', 'cards', 'cards', 'ids', 'cards'])
      expect(result.current.anchorEventId).toBe('ev-3')
      expect(result.current.events.some((e) => e.id === 'ev-3')).toBe(true)
      // The old cards never left the screen, and the swap is one render: the first render with the new order already has the anchor.
      const swapAt = seen.findIndex((s) => s.events[0] === 'new-0')
      expect(seen.slice(seen.findIndex((s) => s.events.length > 0)).every((s) => s.events.length > 0)).toBe(true)
      expect(seen[swapAt]!.anchor).toBe('ev-3')
      expect(seen[swapAt - 1]!.events[0]).toBe('ev-0')
      expect(seen.slice(0, swapAt).every((s) => s.anchor === null)).toBe(true)
    })

    it('announces the swap once, while the old list is still held, and never on the first load (Story 16.10, AC 21)', async () => {
      const heldAtCall: Array<string | undefined> = []
      const { result } = mount({ swap: () => heldAtCall.push(useScoutListStore.getState().ids[0]) })
      await ready(result)
      expect(heldAtCall).toEqual([])
      newerCatalogue(null)
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(heldAtCall).toEqual(['ev-0'])
    })

    it('announces a same-version check too, which takes an ended card out of the slice', async () => {
      const swap = vi.fn()
      const { result } = mount({ swap })
      await ready(result)
      catalogue.dropped.add('ev-0')
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('ev-1'))
      expect(swap).toHaveBeenCalledTimes(1)
    })

    it('loads down to an anchor deep in the list (counted reads) before the swap', async () => {
      catalogue = newCatalogue(idRange(100))
      const { result } = mount({ top: () => 'ev-50' })
      await ready(result)
      await more(result)
      await more(result)
      expect(result.current.events).toHaveLength(60)
      newerCatalogue('ev-50')
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      const after = catalogue.log.slice(-5)
      expect(after.map((l) => l.op)).toEqual(['cards', 'ids', 'cards', 'cards', 'cards']) // the check, the search, then slices 0, 1, 2 (index 53)
      expect(result.current.anchorEventId).toBe('ev-50')
      expect(result.current.events).toHaveLength(60)
      expect(result.current.events[53]!.id).toBe('ev-50')
    })

    it('an anchor whose card is dropped: the next present card is the anchor', async () => {
      const { result } = mount({ top: () => 'ev-3' })
      await ready(result)
      newerCatalogue('ev-3')
      catalogue.dropped.add('ev-3')
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(result.current.anchorEventId).toBe('ev-4')
    })

    it('an anchor that is not in the new list: the first later card of the old list that is', async () => {
      const { result } = mount({ top: () => 'ev-3' })
      await ready(result)
      newerCatalogue('ev-3', ['ev-3'])
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(result.current.anchorEventId).toBe('ev-4')
    })

    it('without an anchor input the new list shows from the top and the anchor is none', async () => {
      const { result } = mount()
      await ready(result)
      newerCatalogue(null)
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(result.current.anchorEventId).toBeNull()
    })

    it('at most one ID search per return, also when every answer carries yet another version', async () => {
      const { result } = mount({ top: () => 'ev-3' })
      await ready(result)
      newerCatalogue('ev-3')
      catalogue.cardsVersion = 'v3'
      tick(61_000)
      await visible()
      await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
      expect(countOf(catalogue, 'ids')).toBe(2)
      await more(result)
      expect(countOf(catalogue, 'ids')).toBe(2)
    })

    it('a sign-out during the loading stops it without writing', async () => {
      const { result } = mount({ top: () => 'ev-3' })
      await ready(result)
      newerCatalogue('ev-3')
      let release: () => void = () => undefined
      tick(61_000)
      catalogue.gate = new Promise<void>((resolve) => { release = resolve })
      await visible()
      await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2)) // the check is held
      act(() => useScoutListStore.getState().clear())
      release()
      await flush()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(useScoutListStore.getState().ids).toEqual([])
      expect(stored()).toBeNull()
      expect(countOf(catalogue, 'ids')).toBe(1)
    })

    it('an unmount during the loading stops it without writing', async () => {
      const { result, unmount } = mount()
      await ready(result)
      newerCatalogue(null)
      tick(61_000)
      let release: () => void = () => undefined
      catalogue.gate = new Promise<void>((resolve) => { release = resolve })
      await visible()
      await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
      const versionBefore = useScoutListStore.getState().listVersion
      unmount()
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(useScoutListStore.getState().listVersion).toBe(versionBefore)
      expect(countOf(catalogue, 'ids')).toBe(1)
    })
  })

  it('while scrolling the list is pinned: another version only flags the list, and the next return goes straight to the search', async () => {
    catalogue = newCatalogue(idRange(60))
    const { result } = mount()
    await ready(result)
    const firstPass = result.current.events.map((e) => e.id)
    catalogue.cardsVersion = 'v2' // every later answer carries another version
    catalogue.log.length = 0
    await more(result)
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(60)) // nothing moved, repeated or skipped
    expect(result.current.events.slice(0, 20).map((e) => e.id)).toEqual(firstPass)
    expect(countOf(catalogue, 'ids')).toBe(0) // no search started while scrolling
    expect(useScoutListStore.getState().replaceOnReturn).toBe(true)
    tick(61_000)
    catalogue.log.length = 0
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'ids')).toBe(1))
    expect(catalogue.log[0]!.op).toBe('ids') // straight to the search: no card read first
  })

  it('a new viewer day on return replaces the list in the background: the old cards stay, the entry is dropped and written again', async () => {
    const { result } = mount({ top: () => 'ev-3' })
    await ready(result)
    const idsBefore = countOf(catalogue, 'ids')
    tick(24 * 60 * 60_000) // 2026-12-26 in Asia/Jakarta
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'ids')).toBe(idsBefore + 1))
    await waitFor(() => expect(result.current.anchorEventId).toBe('ev-3'))
    expect(seen.slice(seen.findIndex((s) => s.events.length > 0)).every((s) => s.events.length > 0)).toBe(true)
    expect(JSON.parse(stored()!).day).toBe('2026-12-26')
  })

  it('a failed check keeps the cards and the entry, stamps nothing, and the next trigger retries at once', async () => {
    const { result } = mount()
    await ready(result)
    const stamp = useScoutListStore.getState().lastCheckedAt
    const entry = stored()
    tick(61_000)
    catalogue.failCards = true
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
    await flush()
    expect(result.current.events).toHaveLength(20)
    expect(result.current.status).toBe('ready')
    expect(useScoutListStore.getState().lastCheckedAt).toBe(stamp)
    expect(stored()).toBe(entry)
    catalogue.failCards = false
    await visible() // no minute to wait: the failed check did not stamp
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(3))
    await waitFor(() => expect(useScoutListStore.getState().lastCheckedAt).toBeGreaterThan(stamp!))
  })

  it('with no card to show a failed read is an error and retry() runs a new open, ignoring the minute', async () => {
    catalogue.failIds = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.events).toEqual([])
    catalogue.failIds = false
    act(() => result.current.retry())
    await ready(result)
    expect(result.current.events).toHaveLength(20)
  })

  it('with a valid entry and a failing card read it is an error, the entry stays', async () => {
    await seedEntry()
    const entry = stored()
    catalogue.failCards = true
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(stored()).toBe(entry)
  })

  it('offline: status offline, no request, no retry loop; the online event resumes the list', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('offline'))
    await flush()
    expect(requests()).toBe(0)
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await ready(result)
    expect(result.current.events).toHaveLength(20)
  })

  it('a fetch that fails while offline is offline, not an error', async () => {
    catalogue.failIds = true
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    const spy = vi.spyOn(navigator, 'onLine', 'get')
    spy.mockReturnValueOnce(true).mockReturnValue(false)
    const { result } = mount()
    await waitFor(() => expect(result.current.status).toBe('offline'))
  })
})

describe('D. waiting for the position (AC 9, 16)', () => {
  const nearMe = makeFilter('near', { location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })

  it('waits (no request, status waiting) while the position is still awaited, then lists when it arrives', async () => {
    const { result } = mount({ filters: [nearMe] })
    await flush()
    expect(result.current.status).toBe('waiting')
    expect(requests()).toBe(0)
    act(() => useViewerLocationStore.getState().setCoordinate({ latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, Date.now()))
    await ready(result)
    expect(result.current.problems.size).toBe(0)
    expect(JSON.stringify(catalogue.log[0]!.variables)).toContain('withinRadius')
  })

  it('a denied permission is a problem at once with no wait, and the other filters list normally', async () => {
    useViewerLocationStore.setState({ permissionStatus: 'denied', permissionStatusResolved: true })
    const other = makeFilter('other', { keyword: 'otherword' })
    const { result } = mount({ filters: [nearMe, other] })
    await ready(result)
    expect(result.current.problems.get('near')).toBe('DEVICE_POSITION_MISSING')
    expect(result.current.problems.has('other')).toBe(false)
    expect(result.current.events).toHaveLength(20)
  })

  it('unsupported is a problem at once too', async () => {
    useViewerLocationStore.setState({ permissionStatus: 'unsupported', permissionStatusResolved: true })
    const { result } = mount({ filters: [nearMe, makeFilter('other', { keyword: 'otherword' })] })
    await ready(result)
    expect(result.current.problems.get('near')).toBe('DEVICE_POSITION_MISSING')
  })

  it('a position older than 10 minutes is asked again only when the permission is granted', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now() - 11 * 60_000, permissionStatus: 'granted' })
    mockCapture.mockImplementation(async () => {
      const fresh = { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }
      useViewerLocationStore.getState().setCoordinate(fresh, Date.now())
      return fresh
    })
    const { result } = mount({ filters: [nearMe] })
    await ready(result)
    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  it('never prompts: a stale position with the permission on prompt is not asked again', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now() - 11 * 60_000, permissionStatus: 'prompt' })
    const { result } = mount({ filters: [nearMe] })
    await ready(result)
    expect(mockCapture).not.toHaveBeenCalled()
  })

  it('a failed refresh keeps the old position and lists with it', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now() - 11 * 60_000, permissionStatus: 'granted' })
    mockCapture.mockRejectedValue(new Error('no fix'))
    const { result } = mount({ filters: [nearMe] })
    await ready(result)
    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(result.current.events).toHaveLength(20)
  })

  it('a NaN or out-of-range position is missing and never reaches a request', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: Number.NaN, longitude: 106.8 }, capturedAt: Date.now(), permissionStatus: 'denied' })
    const { result } = mount({ filters: [nearMe, makeFilter('other', { keyword: 'otherword' })] })
    await ready(result)
    expect(result.current.problems.get('near')).toBe('DEVICE_POSITION_MISSING')
    expect(JSON.stringify(catalogue.log)).not.toContain('withinRadius')
  })

  it('a saved-location point that is out of range is SAVED_LOCATION_MISSING and never reaches a request', async () => {
    const saved = makeFilter('saved', { location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-bad', radiusMeters: 5000 } })
    const { result } = mount({ filters: [saved, makeFilter('other', { keyword: 'otherword' })], saved: new Map([['loc-bad', { latitude: 91, longitude: 0 }]]) })
    await ready(result)
    expect(result.current.problems.get('saved')).toBe('SAVED_LOCATION_MISSING')
    expect(JSON.stringify(catalogue.log)).not.toContain('withinRadius')
    expect(JSON.stringify(catalogue.log)).not.toContain('91')
  })
})

describe('E. cards', () => {
  it('uses the card fields the read returned', async () => {
    const { result } = mount()
    await ready(result)
    expect(result.current.events[0]).toEqual(cardOf('ev-0'))
  })
})

/** Takes the hook's own time limits out of the real clock: the callbacks wait here until the test runs them. */
function captureLimits(...delays: number[]) {
  const realSetTimeout = globalThis.setTimeout
  const fired: Array<{ ms: number; run: () => void }> = []
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== undefined && delays.some((limit) => ms <= limit && ms >= limit - 1_000)) {
      fired.push({ ms, run: handler })
      return 0 as unknown as ReturnType<typeof setTimeout>
    }
    return realSetTimeout(handler, ms, ...(args as []))
  }) as typeof setTimeout)
  return fired
}

describe('F. follow-up round of the code review (Story 16.9)', () => {
  const nearMe = makeFilter('near', { location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })

  describe('the first render shows a held list only when it is still this list', () => {
    it('edited filters: the held cards are not drawn, not even for the first render', async () => {
      const ctx = makeWrapper()
      const first = mount({ ctx })
      await ready(first.result)
      first.unmount()
      tick(30_000)
      seen = []
      const second = mount({ ctx, filters: [makeFilter('f1', { keyword: 'zzedited' })] })
      expect(seen[0]!.events).toEqual([])
      expect(second.result.current.status).not.toBe('ready')
      await ready(second.result)
      expect(second.result.current.events).toHaveLength(20)
    })

    it('a new viewer day: the held cards of yesterday are not drawn for the first render', async () => {
      vi.setSystemTime(new Date('2026-12-25T16:59:30Z')) // 23:59:30 in Asia/Jakarta
      const ctx = makeWrapper()
      const first = mount({ ctx })
      await ready(first.result)
      first.unmount()
      tick(45_000) // 00:00:15 on the 26th, still inside the minute
      seen = []
      mount({ ctx })
      expect(seen[0]!.events).toEqual([])
    })

    it('a device that moved far: the held cards are not drawn for the first render', async () => {
      useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now(), permissionStatus: 'granted' })
      const ctx = makeWrapper()
      const first = mount({ ctx, filters: [nearMe] })
      await ready(first.result)
      first.unmount()
      tick(30_000)
      act(() => useViewerLocationStore.getState().setCoordinate({ latitude: FICTIONAL_LAT + 1, longitude: FICTIONAL_LNG + 1 }, Date.now()))
      seen = []
      mount({ ctx, filters: [nearMe] })
      expect(seen[0]!.events).toEqual([])
    })
  })

  describe('a check that throws or never answers', () => {
    it('a throw outside the search is a failed check: status error, then retry() works', async () => {
      await seedEntry()
      const ctx = makeWrapper()
      const getQueryData = vi.spyOn(ctx.client, 'getQueryData').mockImplementation(() => {
        throw new Error('cache unreadable')
      })
      const { result } = mount({ ctx })
      await waitFor(() => expect(result.current.status).toBe('error'))
      getQueryData.mockRestore()
      act(() => result.current.retry())
      await ready(result)
      expect(result.current.events).toHaveLength(20)
    })

    it('an ID search that says no filter can be used ends as ready with no events, never stuck on loading', async () => {
      vi.spyOn(requestModule, 'readScoutIdBlock').mockResolvedValueOnce(null)
      const { result } = mount()
      await ready(result)
      expect(result.current.events).toEqual([])
      expect(stored()).toBeNull()
    })

    it('a card read that never answers is given up after the limit, and the next return checks again', async () => {
      const limits = captureLimits(SCOUT_CHECK_TIMEOUT_MS)
      const { result } = mount()
      await ready(result)
      catalogue.gate = new Promise<void>(() => undefined) // the next card read hangs for good
      tick(61_000)
      await visible()
      await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2))
      const before = countOf(catalogue, 'cards')
      await act(async () => limits.at(-1)!.run())
      catalogue.gate = null
      tick(1)
      await visible()
      await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(before + 1))
      expect(result.current.status).toBe('ready')
    })

    it('with no card to show, a check that never answers ends as an error', async () => {
      const limits = captureLimits(SCOUT_CHECK_TIMEOUT_MS)
      catalogue.gate = new Promise<void>(() => undefined)
      const { result } = mount()
      await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(1))
      await act(async () => limits.at(-1)!.run())
      expect(result.current.status).toBe('error')
    })
  })

  it('a return inside the minute never asks the device for a position, even a stale one (AC 10, 16)', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now(), permissionStatus: 'granted' })
    const { result } = mount({ filters: [nearMe] })
    await ready(result)
    const before = requests()
    useViewerLocationStore.setState({ capturedAt: Date.now() - 11 * 60_000 }) // stale, yet the list was checked just now
    tick(30_000)
    await visible()
    await flush()
    expect(mockCapture).not.toHaveBeenCalled()
    expect(requests()).toBe(before)
    tick(30_000) // the minute is over: now it is part of a check
    mockCapture.mockImplementation(async () => {
      const position = { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }
      useViewerLocationStore.getState().setCoordinate(position, Date.now())
      return position
    })
    await visible()
    await waitFor(() => expect(mockCapture).toHaveBeenCalledTimes(1))
  })

  it('the wait for the device position ends at its limit even when the clock moved back meanwhile (AC 16)', async () => {
    const limits = captureLimits(SCOUT_POSITION_WAIT_MS)
    const { result } = mount({ filters: [nearMe] })
    await flush()
    expect(result.current.status).toBe('waiting')
    expect(limits.at(-1)!.ms).toBeLessThanOrEqual(SCOUT_POSITION_WAIT_MS)
    tick(-10 * 60_000)
    await act(async () => limits.at(-1)!.run())
    await ready(result)
    expect(result.current.problems.get('near')).toBe('DEVICE_POSITION_MISSING')
  })

  it('a slice with no card left is passed over: one scroll reads on to the next cards (AC 4)', async () => {
    catalogue = newCatalogue(idRange(60))
    catalogue.dropped = new Set(idRange(20, 20))
    const { result } = mount()
    await ready(result)
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual([...idRange(20), ...idRange(20, 40)])
    expect(result.current.hasNextPage).toBe(false)
  })
})

describe('G. round 2 of the code review (Story 16.9)', () => {
  const nearMe = makeFilter('near', { location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })

  it('an empty list that is still this list obeys the one-minute rule: a return inside the minute sends nothing (AC 10)', async () => {
    catalogue = newCatalogue([])
    const { result } = mount()
    await ready(result)
    expect(requests()).toBe(1) // the ID search
    tick(30_000)
    await visible()
    await flush()
    expect(requests()).toBe(1)
    expect(result.current.status).toBe('ready')
    expect(result.current.events).toEqual([])
    tick(30_000) // the minute is over: one search, not more
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'ids')).toBe(2))
    expect(stored()).toBeNull() // an empty result stays off the device (AC 7)
  })

  it('an empty list back from a detail page shows as it is at the first render, with no request (AC 10)', async () => {
    catalogue = newCatalogue([])
    const ctx = makeWrapper()
    const first = mount({ ctx })
    await ready(first.result)
    first.unmount()
    tick(30_000)
    const before = requests()
    const second = mount({ ctx })
    expect(second.result.current.status).toBe('ready')
    await flush()
    expect(requests()).toBe(before)
  })

  it('a first slice with no card left is passed over in the swap too: the cards after it are read and the page carries nextFrom (AC 4)', async () => {
    catalogue = newCatalogue(idRange(60))
    catalogue.dropped = new Set(idRange(20))
    const { result } = mount()
    await ready(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20, 20))
    expect(countOf(catalogue, 'cards')).toBe(2)
    expect(result.current.hasNextPage).toBe(true) // the sentinel has something to fire for
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(40, 20))
    expect(result.current.hasNextPage).toBe(false)
  })

  it('passes over at most five empty slices, then ends with the page it has', async () => {
    catalogue = newCatalogue(idRange(200))
    catalogue.dropped = new Set(idRange(120))
    const { result } = mount()
    await ready(result)
    expect(result.current.events).toEqual([])
    expect(countOf(catalogue, 'cards')).toBe(5)
    expect(result.current.hasNextPage).toBe(true)
  })

  it('a deep anchor on a slow network gives up the anchor, not the check: the swap shows the top of the new list (AC 13)', async () => {
    catalogue = newCatalogue(idRange(200))
    const { result } = mount({ top: () => 'ev-150' })
    await ready(result)
    catalogue.ids = ['new-0', ...catalogue.ids]
    catalogue.version = 'v2'
    const real = requestModule.readScoutCardPage
    vi.spyOn(requestModule, 'readScoutCardPage').mockImplementation(async (args) => {
      tick(4_000) // every slice takes four seconds
      return real(args)
    })
    tick(61_000)
    await visible()
    await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
    expect(result.current.status).toBe('ready')
    expect(result.current.anchorEventId).toBeNull()
    expect(result.current.events).toHaveLength(60) // three slices (12 s), not the ten that hold ev-150
  })

  it('a value on the device that does not parse is removed on open (AC 8)', async () => {
    catalogue.version = null // nothing is written for a null version, so a removal can only be the read's
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, '{not json')
    const { result } = mount()
    await ready(result)
    expect(countOf(catalogue, 'ids')).toBe(1)
    expect(stored()).toBeNull()
  })

  it('edited filters while a check hangs: the old cards are gone at once, the status says loading, and the old check draws nothing', async () => {
    let release: () => void = () => undefined
    const ctx = makeWrapper()
    const first = [FILTER]
    const edited = [makeFilter('f1', { keyword: 'zzedited' })]
    const hook = renderHook(
      (props: { filters: ScoutFilter[] }) => {
        const out = useScoutList({ filters: props.filters, savedLocations: NO_SAVED })
        seen.push({ status: out.status, events: out.events.map((event) => event.id), anchor: out.anchorEventId })
        return out
      },
      { wrapper: ctx.Wrapper, initialProps: { filters: first } },
    )
    await ready(hook.result)
    catalogue.gate = new Promise<void>((resolve) => { release = resolve })
    tick(61_000)
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(2)) // the check of the old filters hangs on its card read
    seen = []
    hook.rerender({ filters: edited })
    expect(hook.result.current.events).toEqual([])
    expect(hook.result.current.status).not.toBe('ready')
    await act(async () => { release() })
    await ready(hook.result)
    expect(hook.result.current.events).toHaveLength(20)
    expect(countOf(catalogue, 'ids')).toBe(2) // the open of the edited filters searched
    expect(seen.some((s) => s.status === 'ready' && s.events.length === 0)).toBe(false) // never an empty-state flash
  })

  it('a position refresh that changes which filters take part does not leave the status on loading (AC 16)', async () => {
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now() - 11 * 60_000, permissionStatus: 'granted' })
    mockCapture.mockImplementation(async () => {
      useViewerLocationStore.setState({ coordinate: { latitude: Number.NaN, longitude: Number.NaN }, permissionStatus: 'denied', capturedAt: Date.now() })
      return null
    })
    const { result } = mount({ filters: [nearMe, makeFilter('other', { keyword: 'otherword' })] })
    await ready(result)
    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(result.current.problems.get('near')).toBe('DEVICE_POSITION_MISSING')
    expect(result.current.events).toHaveLength(20)
  })
})

describe('H. round 1 of the slice review C23 (Story 16.9)', () => {
  it('a check after a first page built by passing over empty slices keeps its cards and its nextFrom (AC 1, 4, 12)', async () => {
    catalogue = newCatalogue(idRange(60))
    catalogue.dropped = new Set(idRange(20))
    const { result } = mount()
    await ready(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20, 20))
    expect(countOf(catalogue, 'cards')).toBe(2)
    tick(61_000)
    await visible()
    await waitFor(() => expect(countOf(catalogue, 'cards')).toBe(4)) // slice 0 again, and the slice that was passed over into
    await flush()
    expect(countOf(catalogue, 'ids')).toBe(1) // a check, not a search
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20, 20)) // the cards did not vanish
    expect(result.current.hasNextPage).toBe(true)
    await more(result)
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(40, 20)) // the next page starts at 40: no passed slice is read again
    expect(countOf(catalogue, 'cards')).toBe(5)
    expect(result.current.hasNextPage).toBe(false)
  })

  it('a card read that cannot be made at all ends the list, so a sentinel in view does not call again at once', async () => {
    const real = requestModule.readScoutCardPage
    vi.spyOn(requestModule, 'readScoutCardPage').mockImplementation(async (args) => (args.from === 0 ? real(args) : null))
    const { result } = mount()
    await ready(result)
    expect(result.current.hasNextPage).toBe(true)
    await more(result)
    expect(result.current.hasNextPage).toBe(false)
    expect(result.current.events).toHaveLength(20)
  })

  it('a failed next page sets nextPageError (the sentinel waits); an explicit retry clears it', async () => {
    const { result } = mount()
    await ready(result)
    expect(result.current.nextPageError).toBe(false)
    catalogue.failCards = true
    await more(result)
    expect(result.current.nextPageError).toBe(true)
    expect(result.current.hasNextPage).toBe(true)
    expect(result.current.events).toHaveLength(20)
    catalogue.failCards = false
    await more(result)
    expect(result.current.nextPageError).toBe(false)
    expect(result.current.events).toHaveLength(30)
  })

  it('the top card is read again during the loading: a scroll while the cards load moves the anchor with the user', async () => {
    catalogue = newCatalogue(idRange(100))
    let top = 'ev-3'
    const { result } = mount({ top: () => top })
    await ready(result)
    catalogue.ids = ['new-0', ...catalogue.ids]
    catalogue.version = 'v2'
    const real = requestModule.readScoutCardPage
    vi.spyOn(requestModule, 'readScoutCardPage').mockImplementation(async (args) => {
      const page = await real(args)
      top = 'ev-10' // the user scrolled on while this slice was read
      return page
    })
    tick(61_000)
    await visible()
    await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
    expect(result.current.anchorEventId).toBe('ev-10')
  })

  it('no usable filter removes an entry of this account that is on the device, though memory holds nothing', async () => {
    await seedEntry()
    expect(stored()).not.toBeNull()
    const { result } = mount({ filters: [] })
    await ready(result)
    expect(stored()).toBeNull()
    expect(requests()).toBe(0)
  })
})
