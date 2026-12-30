import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { Coordinates } from '@festgrid/shared-types'
import { graphqlClient } from '@/lib/graphql-client'
import { useScoutListStore } from '@/lib/state/scout-list-store'
import { useScoutList } from './use-scout-list'
import { useScoutListNavigation } from './use-scout-list-navigation'
import { countOf, idRange, makeFilter, makeServer, makeWrapper, newCatalogue, type Catalogue } from './scout-list-test-harness'

const mockSession = vi.hoisted(() => ({ value: { user: { id: 'user-a' } } as unknown }))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession.value, isLoading: false }) }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'Asia/Jakarta', settled: true }) }))
vi.mock('@/lib/hooks/useViewerLocation', () => ({ useViewerLocation: () => ({ captureExplicit: vi.fn() }) }))

let catalogue: Catalogue
const server = makeServer(() => catalogue)
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

const FILTERS = [makeFilter('f1')]
const NO_SAVED = new Map<string, Coordinates>()
let requestSpy = vi.spyOn(graphqlClient, 'request')

beforeEach(() => {
  catalogue = newCatalogue()
  mockSession.value = { user: { id: 'user-a' } }
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  requestSpy = vi.spyOn(graphqlClient, 'request')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

describe('useScoutListNavigation (Story 16.9 AC 22)', () => {
  it('with an empty store (a full reload of a detail page) it returns nothing and sends no request, enabled or not', async () => {
    const { Wrapper } = makeWrapper()
    for (const enabled of [false, true]) {
      const { result } = renderHook(() => useScoutListNavigation(enabled), { wrapper: Wrapper })
      await settle()
      expect(result.current.events).toEqual([])
      expect(result.current.hasNextPage).toBe(false)
      expect(result.current.isFetchingNextPage).toBe(false)
      await act(async () => { await result.current.fetchNextPage() })
    }
    expect(requestSpy).not.toHaveBeenCalled()
  })

  it('reads the list the page loaded from the same cache with no request on mount, and fetchNextPage reads the next slice from the store alone', async () => {
    const ctx = makeWrapper()
    const page = renderHook(() => useScoutList({ filters: FILTERS, savedLocations: NO_SAVED }), { wrapper: ctx.Wrapper })
    await waitFor(() => expect(page.result.current.status).toBe('ready'))
    page.unmount()
    const before = catalogue.log.length
    const { result } = renderHook(() => useScoutListNavigation(false), { wrapper: ctx.Wrapper })
    await settle()
    expect(catalogue.log.length).toBe(before) // no request on mount
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(20))
    expect(result.current.hasNextPage).toBe(true)
    expect(result.current.anchorEventId).toBeNull()
    await act(async () => {
      await result.current.fetchNextPage()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(result.current.events.map((e) => e.id)).toEqual(idRange(30))
    expect(catalogue.log.length).toBe(before + 1)
    expect(countOf(catalogue, 'cards')).toBe(2)
    expect(result.current.hasNextPage).toBe(false)
  })

  it('returns nothing for another user’s list', async () => {
    const ctx = makeWrapper()
    const page = renderHook(() => useScoutList({ filters: FILTERS, savedLocations: NO_SAVED }), { wrapper: ctx.Wrapper })
    await waitFor(() => expect(page.result.current.status).toBe('ready'))
    page.unmount()
    mockSession.value = { user: { id: 'user-b' } }
    const before = catalogue.log.length
    const { result } = renderHook(() => useScoutListNavigation(true), { wrapper: ctx.Wrapper })
    await settle()
    expect(result.current.events).toEqual([])
    expect(result.current.hasNextPage).toBe(false)
    expect(catalogue.log.length).toBe(before)
  })
})
