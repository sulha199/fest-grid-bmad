import React from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import type { Coordinates } from '@festgrid/shared-types'
import { AuthSessionProvider } from '@/components/providers/auth-session-provider'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import { SCOUT_LIST_STORAGE_KEY, useScoutListStore } from '@/lib/state/scout-list-store'
import { useScoutList } from './use-scout-list'
import { FICTIONAL_KEYWORD, FICTIONAL_LAT, FICTIONAL_LNG, idRange, makeFilter, makeServer, makeWrapper, newCatalogue, type Catalogue } from './scout-list-test-harness'

// Story 16.9 AC 18 (AD-73 rule 10): the hook and the store send no analytics event, write no log line and touch no URL with a filter, a place, a
// position, a keyword or an id. The requests to our own server legitimately carry them; nothing else does.

const analytics = vi.hoisted(() => ({ capturePostHogEvent: vi.fn(), capture: vi.fn() }))
vi.mock('@festgrid/analytics', () => ({
  capturePostHogEvent: analytics.capturePostHogEvent,
  usePostHog: () => ({ capture: analytics.capture, identify: vi.fn() }),
  resetPostHogIdentity: vi.fn(),
  setAnalyticsUserId: vi.fn(),
}))
// The hook's session is handed in; the REAL provider is mounted beside it for the sign-out, which goes through its `SIGNED_OUT` branch and
// `discardCache`, the path a user's sign-out takes (AC 18).
const mockSession = vi.hoisted(() => ({ value: { user: { id: 'user-a' } } as unknown }))
vi.mock('@/components/providers/auth-session-provider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/providers/auth-session-provider')>()),
  useAuthSession: () => ({ session: mockSession.value, isLoading: false }),
}))
const supabase = vi.hoisted(() => ({ authCallback: (_event: string, _session: unknown): void => undefined }))
vi.mock('@/lib/supabase/client', () => {
  const session = { access_token: 'token-user-a', refresh_token: 'r', expires_in: 3600, token_type: 'Bearer', user: { id: 'user-a', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } }
  const client = {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (callback: typeof supabase.authCallback) => {
        supabase.authCallback = callback
        return { data: { subscription: { unsubscribe: () => undefined } } }
      },
      signOut: async () => ({ error: null }),
    },
  }
  return { getSupabaseBrowserClient: () => client }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'Asia/Jakarta', settled: true }) }))
vi.mock('@/lib/hooks/useViewerLocation', () => ({ useViewerLocation: () => ({ captureExplicit: vi.fn() }) }))

/** The real provider on the hook's query client: the sign-out of a user goes through it (`discardCache` empties the Scout list). */
function mountRealProvider(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <AuthSessionProvider>{null}</AuthSessionProvider>
    </QueryClientProvider>,
  )
}

let catalogue: Catalogue
const server = makeServer(() => catalogue)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.use(
    graphql.query('me', () => HttpResponse.json({ data: { me: { id: 'user-a', email: 'a@example.test', role: 'user' } } })),
    graphql.mutation('updateUserTimezone', () => HttpResponse.json({ data: { updateUserTimezone: true } })),
  )
})
afterAll(() => server.close())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const PICKED: Coordinates = { latitude: -6.765432, longitude: 107.123456 }
const FILTERS = [
  makeFilter('near', { location: { kind: 'CURRENT_POSITION', radiusMeters: 20_000 } }),
  makeFilter('picked', { keyword: 'zzpickedkeyword', location: { kind: 'PICKED_PLACE', label: 'Fictional Hall', coordinates: PICKED, radiusMeters: 5000 } }),
]
const NO_SAVED = new Map<string, Coordinates>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-25T07:00:00Z'))
  catalogue = newCatalogue(idRange(30))
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, capturedAt: Date.now(), permissionStatus: 'granted', permissionStatusResolved: true })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => vi.useRealTimers())

describe('Scout list privacy (Story 16.9 AC 18)', () => {
  it('sends no analytics event, logs nothing, and leaves the URL and history alone through open, return, replacement and sign-out', async () => {
    const capture = analytics.capture
    const captureEvent = analytics.capturePostHogEvent
    capture.mockClear()
    captureEvent.mockClear()
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined))
    const push = vi.spyOn(window.history, 'pushState')
    const replace = vi.spyOn(window.history, 'replaceState')
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon })
    const href = window.location.href
    const ctx = makeWrapper()

    const { result } = renderHook(() => useScoutList({ filters: FILTERS, savedLocations: NO_SAVED, getTopVisibleEventId: () => 'ev-3' }), { wrapper: ctx.Wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready')) // open (the real provider hands in the session)
    // return, with another version: a background replacement
    catalogue.ids = ['new-0', ...catalogue.ids]
    catalogue.version = 'v2'
    vi.setSystemTime(Date.now() + 61_000)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(result.current.events[0]?.id).toBe('new-0'))
    await act(async () => { await result.current.fetchNextPage() })
    // sign-out: the provider's own SIGNED_OUT branch (`discardCache`), not a call of the store
    expect(useScoutListStore.getState().ids.length).toBeGreaterThan(0)
    mountRealProvider(ctx.client)
    await waitFor(() => expect(typeof supabase.authCallback).toBe('function'))
    act(() => supabase.authCallback('SIGNED_OUT', null))
    expect(useScoutListStore.getState().ids).toEqual([])
    expect(useScoutListStore.getState().request).toBeNull()
    expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).toBeNull()
    await waitFor(() => expect(result.current.events).toEqual([]))

    const secrets = [FICTIONAL_KEYWORD, 'zzpickedkeyword', 'Fictional Hall', String(FICTIONAL_LAT), String(FICTIONAL_LNG), String(PICKED.latitude), String(PICKED.longitude), 'ev-', 'new-0']
    const everythingElse = JSON.stringify([
      capture.mock.calls,
      captureEvent.mock.calls,
      ...consoleSpies.map((spy) => spy.mock.calls),
      push.mock.calls,
      replace.mock.calls,
      beacon.mock.calls,
      window.location.href,
      ctx.client.getQueryCache().getAll().map((query) => query.queryKey), // the React Query key holds no filter
    ])
    for (const secret of secrets) expect(everythingElse).not.toContain(secret)
    expect(capture).not.toHaveBeenCalled()
    expect(captureEvent).not.toHaveBeenCalled()
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(window.location.href).toBe(href)
  })

  it('an entry that was written is gone from the device after a sign-out through the provider', async () => {
    useViewerLocationStore.setState({ coordinate: null, permissionStatus: 'denied' }) // no filter uses the device position: the entry is written
    const ctx = makeWrapper()
    const picked = FILTERS.filter((filter) => filter.id === 'picked')
    const { result } = renderHook(() => useScoutList({ filters: picked, savedLocations: NO_SAVED }), { wrapper: ctx.Wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).not.toBeNull() // so the empty storage below proves the sign-out
    mountRealProvider(ctx.client)
    await waitFor(() => expect(typeof supabase.authCallback).toBe('function'))
    act(() => supabase.authCallback('SIGNED_OUT', null))
    expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).toBeNull()
    expect(useScoutListStore.getState().ids).toEqual([])
  })

  it('stores nothing of the filters, the places, the position or the keyword on the device', async () => {
    useViewerLocationStore.setState({ coordinate: null, permissionStatus: 'denied' }) // the device filter is a problem: the rest may be stored
    const { result } = renderHook(() => useScoutList({ filters: FILTERS, savedLocations: NO_SAVED }), { wrapper: makeWrapper().Wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const text = window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)
    expect(text).not.toBeNull()
    for (const secret of [FICTIONAL_KEYWORD, 'zzpickedkeyword', 'Fictional Hall', String(PICKED.latitude), String(PICKED.longitude), '5000', 'Asia/Jakarta', 'PICKED_PLACE']) {
      expect(text).not.toContain(secret)
    }
    expect(window.sessionStorage.length).toBe(0)
    expect(Object.keys(window.localStorage)).toEqual([SCOUT_LIST_STORAGE_KEY])
  })
})
