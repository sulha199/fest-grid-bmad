import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, cleanup, fireEvent, act } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { delay, graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import { HomeContent } from './home-content'
import enMessages from '../../../locales/en.json'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { resetDiscoveryVisitForTests } from '@/features/discovery/use-discovery-events'

// Story 15.7 AC 5, 6, 8, 17: the Discovery page. The default list reads `getDiscovery`; any filter switches to `getEvents` unchanged.

const mockPush = vi.fn()
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }) }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock('@/features/events/use-viewer-timezone', () => ({
  useViewerTimezone: () => 'Asia/Jakarta',
  useViewerTimezoneState: () => ({ timezone: 'Asia/Jakarta', settled: true }),
}))
let mockSession: any = { user: { id: 'u1' } }
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false, signOut: vi.fn() }),
}))
const mockRequestLogin = vi.fn(async () => false)
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: mockRequestLogin }) }))
const mockPosthog = { capture: vi.fn() }
vi.mock('@festgrid/analytics', () => ({
  usePostHog: () => mockPosthog,
  capturePostHogEvent: vi.fn(),
  useFeatureFlagVariant: () => ({ settled: true, variant: 'test' }),
}))
const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast: toastMock }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
vi.mock('./use-nearby-filter', () => ({
  useNearbyFilter: () => ({
    resolvedFilter: null, activeFilterCoord: null, isAuthenticated: true, isLoadingLocations: false, locationsError: false, savedLocations: [],
    selectedValue: 'off', radiusKm: 5, isCapturingCurrentLocation: false, currentLocationError: null, onSelectLocation: vi.fn(),
    onRadiusChange: vi.fn(), isActiveFilterCoordPending: false,
  }),
}))
vi.mock('@/features/events/use-ai-filter', () => ({
  useAIFilter: () => ({
    activeFilter: null, activeExpression: null, isLoading: false, overlayProps: { isOpen: false },
    filterHubProps: { showAITrigger: false, onAITriggerClick: vi.fn(), aiFilterSummary: null, aiCaveatsText: null, onAIClear: vi.fn(), onAIExpand: vi.fn(), aiComingSoon: undefined },
  }),
}))
vi.mock('@festgrid/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@festgrid/ui')>()),
  useInfiniteScroll: () => ({ sentinelRef: vi.fn() }),
}))

// nuqs: a shared in-memory URL state
const urlState = vi.hoisted(() => ({ values: {} as Record<string, unknown>, defaults: {} as Record<string, unknown> }))
vi.mock('nuqs', () => {
  const R = require('react')
  return {
    useQueryState: (key: string, options?: any) => {
      const [, force] = R.useState(0)
      // A default is kept per key, so an array default has one identity across renders (as the real hook gives).
      if (!(key in urlState.defaults)) urlState.defaults[key] = options?.defaultValue ?? null
      const value = key in urlState.values ? urlState.values[key] : urlState.defaults[key]
      // A stable setter, like the real hook's (an effect that depends on it would otherwise loop).
      const set = R.useCallback((next: unknown) => { urlState.values[key] = next; force((n: number) => n + 1) }, [key])
      return [value, set]
    },
    parseAsString: { withDefault: (v: any) => ({ defaultValue: v }) },
    parseAsArrayOf: () => ({ withDefault: (v: any) => ({ defaultValue: v }) }),
    parseAsInteger: { withDefault: (v: any) => ({ defaultValue: v }) },
    parseAsStringEnum: () => ({}),
    parseAsStringLiteral: () => ({ withDefault: (v: any) => ({ defaultValue: v }) }),
  }
})

const item = (id: string, favorited = false) => ({
  id, eventName: `Event ${id}`, slug: `slug-${id}`, isFavorited: favorited, favoriteCount: 0, imageUrl: null, durableImageUrl: null,
  durableThumbnailUrl: null, location: null, locationKeywords: null, types: ['FESTIVAL'], categories: ['MUSIC'], highlight: null, schedules: [],
})
const bucket = ['a1', 'a2', 'a3']
const api = { calls: [] as Array<{ op: string; variables: any }>, refreshOrder: bucket, refreshFails: false, order: bucket, favoriteFails: false, personalizationAvailable: true, notInterested: 'ok' as 'ok' | 'false' | 'error' }

const server = setupServer(
  graphql.operation(async ({ query, variables }) => {
    const op = /(query|mutation)\s+(\w+)/.exec(query)![2]!
    api.calls.push({ op, variables })
    if (op === 'getMySettings') return HttpResponse.json({ data: { mySettings: { id: 's', hidePastEventsAfterDays: 0, pushNotificationsEnabled: false, keepViewHistory: true, personalizationAvailable: api.personalizationAvailable, createdAt: 'x', updatedAt: 'x' } } })
    if (op === 'me') return HttpResponse.json({ data: { me: { id: 'u', timezone: 'Asia/Jakarta' } } })
    if (op === 'refreshDiscoveryBucket') {
      if (api.refreshFails) return HttpResponse.json({ errors: [{ message: 'budget' }], data: null })
      const one = { ids: api.refreshOrder, generatedAt: 'g2', stale: false, source: 'OWN' }
      api.order = api.refreshOrder
      return HttpResponse.json({ data: { refreshDiscoveryBucket: { anytime: one, today: one, next7: one } } })
    }
    if (op === 'getDiscovery') {
      await delay(5)
      return HttpResponse.json({ data: { events: { items: api.order.map((id) => item(id)), hasMore: false, totalCount: 3, discovery: { ids: api.order, generatedAt: 'g1', stale: false, source: 'OWN' } } } })
    }
    if (op === 'getEvents') return HttpResponse.json({ data: { events: { items: [item('f1')], hasMore: false, totalCount: 1 } } })
    if (op === 'setNotInterested') {
      if (api.notInterested === 'error' && variables.value === true) return HttpResponse.json({ errors: [{ message: 'no', extensions: { code: 'FORBIDDEN' } }], data: null })
      if (api.notInterested === 'error') return HttpResponse.json({ errors: [{ message: 'no' }], data: null })
      return HttpResponse.json({ data: { setNotInterested: api.notInterested !== 'false' } })
    }
    if (op === 'toggleFavorite') {
      if (api.favoriteFails) return HttpResponse.json({ errors: [{ message: 'no' }], data: null })
      return HttpResponse.json({ data: { toggleFavorite: { eventId: variables.eventId, isFavorited: true, favoriteCount: 1 } } })
    }
    return HttpResponse.json({ data: {} })
  }),
)
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterAll(() => server.close())

const ops = (name: string) => api.calls.filter((c) => c.op === name)

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <HomeContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return { ...view, queryClient }
}

async function openMenuAndRefresh() {
  fireEvent.click(await screen.findByRole('button', { name: 'List options' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Refresh' }))
}

beforeEach(() => {
  api.calls = []
  Object.assign(api, { refreshOrder: bucket, refreshFails: false, order: bucket, favoriteFails: false, personalizationAvailable: true, notInterested: 'ok' })
  urlState.values = {}
  urlState.defaults = {}
  mockSession = { user: { id: 'u1' } }
  mockPush.mockClear()
  toastMock.mockClear()
  toastMock.error.mockClear()
  mockPosthog.capture.mockClear()
  useDiscoveryListStore.getState().clear()
  resetDiscoveryVisitForTests()
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
})

describe('HomeContent: the Discovery list (Story 15.7)', () => {
  it('the default list reads getDiscovery in the served order and never getEvents', async () => {
    renderPage()
    await screen.findByText('Event a1')
    expect(screen.getAllByText(/^Event a\d$/).map((n) => n.textContent)).toEqual(['Event a1', 'Event a2', 'Event a3'])
    expect(ops('getDiscovery')).toHaveLength(1)
    expect(ops('getEvents')).toHaveLength(0)
    expect(ops('getDiscovery')[0]!.variables).toMatchObject({ limit: 10, offset: 0, input: { list: 'ANYTIME' } })
    expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('3')
  })

  it('the time filter picks the list and stays on getDiscovery', async () => {
    urlState.values.temporal = 'TODAY'
    renderPage()
    await screen.findByText('Event a1')
    expect(ops('getDiscovery')[0]!.variables.input.list).toBe('TODAY')
    expect(ops('getEvents')).toHaveLength(0)
  })

  it('a search switches to getEvents, unchanged, with no Discovery parts', async () => {
    urlState.values.q = 'jazz'
    renderPage()
    await screen.findByText('Event f1')
    expect(ops('getDiscovery')).toHaveLength(0)
    expect(ops('getEvents')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'List options' })).not.toBeInTheDocument()
    expect(document.documentElement.style.overscrollBehaviorY).toBe('')
  })

  it('?nearby=current with no coordinate known filters nothing, so the page stays on the Discovery list (review round 2)', async () => {
    urlState.values.nearby = 'current'
    renderPage()
    await screen.findByText('Event a1')
    expect(ops('getDiscovery')).toHaveLength(1)
    expect(ops('getEvents')).toHaveLength(0)
  })

  it('a bare ?nearby= is sent to the events query as a location id, so the page leaves the Discovery list (review round 2)', async () => {
    urlState.values.nearby = ''
    renderPage()
    await screen.findByText('Event f1')
    expect(ops('getDiscovery')).toHaveLength(0)
    expect(ops('getEvents')).toHaveLength(1)
  })

  it('a card opens with fromList=discovery and nothing else', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('Event a2'))
    expect(mockPush).toHaveBeenCalledWith('/events/slug-a2?fromList=discovery')
  })

  it('sets overscroll-behavior-y while Discovery is mounted and removes it on leaving', async () => {
    const { unmount } = renderPage()
    await screen.findByText('Event a1')
    expect(document.documentElement.style.overscrollBehaviorY).toBe('contain')
    unmount()
    expect(document.documentElement.style.overscrollBehaviorY).toBe('')
  })

  it('"Opsi daftar" > "Segarkan" shows the nothing-new toast when the list is the same', async () => {
    renderPage()
    await screen.findByText('Event a1')
    await openMenuAndRefresh()
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith('Nothing new yet'))
    expect(ops('refreshDiscoveryBucket')).toHaveLength(1)
    expect(toastMock.error).not.toHaveBeenCalled()
  })

  it('a new order replaces the old one with no toast', async () => {
    renderPage()
    await screen.findByText('Event a1')
    api.refreshOrder = ['a3', 'a1', 'a2']
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    await openMenuAndRefresh()
    await waitFor(() => expect(screen.getAllByText(/^Event a\d$/).map((n) => n.textContent)).toEqual(['Event a3', 'Event a1', 'Event a2']))
    expect(toastMock).not.toHaveBeenCalled()
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
    scrollTo.mockRestore()
  })

  it('a failed refresh keeps the list and shows the error toast', async () => {
    renderPage()
    await screen.findByText('Event a1')
    api.refreshFails = true
    await openMenuAndRefresh()
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Could not refresh. Try again.'))
    expect(screen.getByText('Event a1')).toBeInTheDocument()
  })

  it('"Segarkan" while a refresh runs says so through the toast instead of doing nothing (review round 2)', async () => {
    renderPage()
    await screen.findByText('Event a1')
    let mutations = 0
    server.use(
      graphql.mutation('refreshDiscoveryBucket', async () => {
        mutations += 1
        await delay(300)
        const one = { ids: bucket, generatedAt: 'g', stale: false, source: 'OWN' }
        return HttpResponse.json({ data: { refreshDiscoveryBucket: { anytime: one, today: one, next7: one } } })
      }),
    )
    await openMenuAndRefresh()
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'building'))
    await openMenuAndRefresh()
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith('Building your list…'))
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith('Nothing new yet'))
    expect(mutations).toBe(1)
  })

  it('a favorite never cancels the Discovery queries (a cancelled next page would lose its cards but count them)', async () => {
    const { queryClient } = renderPage()
    await screen.findByText('Event a1')
    const cancel = vi.spyOn(queryClient, 'cancelQueries')
    fireEvent.click((await screen.findAllByRole('button', { name: /favorite/i }))[0]!)
    await waitFor(() => expect(cancel).toHaveBeenCalled())
    expect(cancel.mock.calls.some(([filters]) => JSON.stringify((filters as any)?.queryKey) === JSON.stringify(['discovery']))).toBe(false)
  })

  it('a signed-out visitor has the menu too and refreshes the shared list without the mutation', async () => {
    mockSession = null
    renderPage()
    await screen.findByText('Event a1')
    await openMenuAndRefresh()
    await waitFor(() => expect(ops('getDiscovery')).toHaveLength(2))
    expect(ops('refreshDiscoveryBucket')).toHaveLength(0)
  })

  it('shows the building indicator while a refresh runs, and the old cards stay', async () => {
    renderPage()
    await screen.findByText('Event a1')
    server.use(
      graphql.mutation('refreshDiscoveryBucket', async () => {
        await delay(150)
        const one = { ids: bucket, generatedAt: 'g', stale: false, source: 'OWN' }
        return HttpResponse.json({ data: { refreshDiscoveryBucket: { anytime: one, today: one, next7: one } } })
      }),
    )
    await openMenuAndRefresh()
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'building'))
    expect(screen.getByText('Event a1')).toBeInTheDocument()
    expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveTextContent('Building your list…')
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'idle'))
  })

  it('a pull on a touch screen refreshes from the top (armed and released)', async () => {
    renderPage()
    await screen.findByText('Event a1')
    const touch = (type: string, y: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true }) as any
      e.touches = type === 'touchend' ? [] : [{ clientX: 0, clientY: y }]
      act(() => { window.dispatchEvent(e) })
    }
    touch('touchstart', 0)
    touch('touchmove', 60)
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'pulling'))
    touch('touchmove', 180)
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'armed'))
    touch('touchend', 180)
    await waitFor(() => expect(ops('refreshDiscoveryBucket')).toHaveLength(1))
  })

  it('a favorite updates the pinned cache at once and rolls back when it fails', async () => {
    const { queryClient } = renderPage()
    await screen.findByText('Event a1')
    const toggles = await screen.findAllByRole('button', { name: /favorite/i })
    fireEvent.click(toggles[0]!)
    await waitFor(() => {
      const cached = queryClient.getQueriesData<any>({ queryKey: ['discovery'] })[0]![1]
      expect(cached.pages[0].events.items[0].isFavorited).toBe(true)
    })
    cleanup()
    api.favoriteFails = true
    const second = renderPage()
    await screen.findByText('Event a1')
    fireEvent.click((await screen.findAllByRole('button', { name: /favorite/i }))[0]!)
    await waitFor(() => {
      const cached = second.queryClient.getQueriesData<any>({ queryKey: ['discovery'] })[0]![1]
      expect(cached.pages[0].events.items[0].isFavorited).toBe(false)
    })
  })

  it('"Segarkan" is a bordered brand row (UX mockup 03)', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'List options' }))
    const item = await screen.findByRole('menuitem', { name: 'Refresh' })
    for (const c of ['border-2', 'border-ink', 'bg-brand']) expect(item.className).toContain(c)
  })

  it('a favorite on the default list carries position and source; on a filtered list it carries neither', async () => {
    renderPage()
    await screen.findByText('Event a1')
    fireEvent.click((await screen.findAllByRole('button', { name: /favorite/i }))[1]!)
    await waitFor(() =>
      expect(mockPosthog.capture).toHaveBeenCalledWith('event_favorited', expect.objectContaining({ eventId: 'a2', position: 2, source: 'OWN' })),
    )
    cleanup()
    mockPosthog.capture.mockClear()
    // The store still holds the pinned list; a filtered list is not Discovery whatever the store says.
    urlState.values.q = 'jazz'
    renderPage()
    await screen.findByText('Event f1')
    fireEvent.click((await screen.findAllByRole('button', { name: /favorite/i }))[0]!)
    await waitFor(() => expect(mockPosthog.capture).toHaveBeenCalledWith('event_favorited', expect.anything()))
    const payload = mockPosthog.capture.mock.calls.find(([name]) => name === 'event_favorited')![1]
    expect(payload).not.toHaveProperty('position')
    expect(payload).not.toHaveProperty('source')
  })

  it('a menu that was open when a filter turned the list mode off does not keep the pull switched off on return', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    // A new element each time: the same element would bail out of the re-render and never read the changed URL.
    const tree = () => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <HomeContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
    const view = render(tree())
    await screen.findByText('Event a1')
    fireEvent.click(await screen.findByRole('button', { name: 'List options' }))
    urlState.values.q = 'jazz'
    view.rerender(tree())
    await screen.findByText('Event f1')
    delete urlState.values.q
    view.rerender(tree())
    await screen.findByText('Event a1')
    const touch = (type: string, y: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true }) as any
      e.touches = type === 'touchend' ? [] : [{ clientX: 0, clientY: y }]
      act(() => { window.dispatchEvent(e) })
    }
    touch('touchstart', 0)
    touch('touchmove', 180)
    await waitFor(() => expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveAttribute('data-phase', 'armed'))
  })

  it('shows the existing error state when the first call fails', async () => {
    server.use(graphql.query('getDiscovery', () => HttpResponse.json({ errors: [{ message: 'boom' }], data: null })))
    renderPage()
    expect(await screen.findByText(enMessages.DiscoveryPage.errorState)).toBeInTheDocument()
  })

  describe('Not interested (Story 15.8 AC 13, 14, 20)', () => {
    const cardMenu = (index: number) => screen.getAllByRole('button', { name: 'More actions for this event' })[index]!
    async function dismissCard(index: number) {
      fireEvent.click(cardMenu(index))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Not interested' }))
    }
    const undoAction = () => (toastMock.mock.calls.at(-1)![1] as { action: { label: string; onClick: () => void }; duration: number }).action

    it('a signed-in viewer on the default list has three dots on each card, a sibling of the card link, with one item', async () => {
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      const dots = cardMenu(0)
      const link = dots.closest('article')!.querySelector('[data-event-card-link]')!
      expect(link.contains(dots)).toBe(false)
      fireEvent.click(dots)
      expect(await screen.findAllByRole('menuitem')).toHaveLength(1)
    })

    it('shows no dots for a signed-out visitor, with the server switch off, or off the default list', async () => {
      mockSession = null
      const first = renderPage()
      await screen.findByText('Event a1')
      expect(screen.queryByRole('button', { name: 'More actions for this event' })).toBeNull()
      first.unmount()
      mockSession = { user: { id: 'u1' } }
      api.personalizationAvailable = false
      useDiscoveryListStore.getState().clear()
      resetDiscoveryVisitForTests()
      const second = renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(ops('getMySettings').length).toBeGreaterThan(0))
      expect(screen.queryByRole('button', { name: 'More actions for this event' })).toBeNull()
      second.unmount()
      api.personalizationAvailable = true
      urlState.values = { q: 'rock' }
      renderPage()
      await screen.findByText('Event f1')
      expect(screen.queryByRole('button', { name: 'More actions for this event' })).toBeNull()
    })

    it('the card leaves at once, the toast offers Urungkan for at least 5 s, and the save is sent', async () => {
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      await dismissCard(1)
      await waitFor(() => expect(screen.queryByText('Event a2')).toBeNull())
      expect(screen.getAllByText(/^Event a\d$/).map((n) => n.textContent)).toEqual(['Event a1', 'Event a3'])
      expect(toastMock).toHaveBeenCalledWith('Hidden from Discovery', expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }))
      expect((toastMock.mock.calls.at(-1)![1] as { duration: number }).duration).toBeGreaterThanOrEqual(5000)
      await waitFor(() => expect(ops('setNotInterested')).toHaveLength(1))
      expect(ops('setNotInterested')[0]!.variables).toEqual({ eventId: 'a2', value: true })
      expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('2')
      // No analytics event for Not interested, and no id in any capture.
      expect(mockPosthog.capture).not.toHaveBeenCalledWith(expect.stringMatching(/interested/i), expect.anything())
    })

    it('focus moves to the next card, and one Tab goes on to the toast action', async () => {
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      const toastButton = document.createElement('button')
      toastButton.setAttribute('data-button', 'true')
      const region = document.createElement('div')
      region.setAttribute('data-sonner-toast', '')
      region.appendChild(toastButton)
      document.body.appendChild(region)
      await dismissCard(0)
      // The Tab shim goes to the action of the toast made for this dismissal, found by its test id (review 2026-12-27), not to the first toast.
      const toastOptions = (toastMock.mock.calls.at(-1) as unknown as [string, { testId: string }])[1]
      region.setAttribute('data-testid', toastOptions.testId)
      await waitFor(() => expect(screen.queryByText('Event a1')).toBeNull())
      const nextLink = screen.getByText('Event a2').closest('[data-event-card-link]') as HTMLElement
      await waitFor(() => expect(document.activeElement).toBe(nextLink))
      fireEvent.keyDown(nextLink, { key: 'Tab' })
      expect(document.activeElement).toBe(toastButton)
      region.remove()
    })

    it('Urungkan sends the Undo and the card returns in place', async () => {
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      await dismissCard(1)
      await waitFor(() => expect(screen.queryByText('Event a2')).toBeNull())
      await act(async () => { undoAction().onClick() })
      await waitFor(() => expect(screen.getAllByText(/^Event a\d$/).map((n) => n.textContent)).toEqual(['Event a1', 'Event a2', 'Event a3']))
      expect(ops('setNotInterested').map((c) => c.variables.value)).toEqual([true, false])
    })

    it('a failed save returns the card and shows the error toast (a FORBIDDEN answer does the same)', async () => {
      api.notInterested = 'error'
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      await dismissCard(0)
      await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Could not save. The event is back.'))
      expect(await screen.findByText('Event a1')).toBeInTheDocument()
    })

    it('the answer false (nothing stored) is a failed save too', async () => {
      api.notInterested = 'false'
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      await dismissCard(2)
      await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Could not save. The event is back.'))
      expect(await screen.findByText('Event a3')).toBeInTheDocument()
    })

    it('a failed Undo keeps the card hidden and shows the error toast', async () => {
      renderPage()
      await screen.findByText('Event a1')
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'More actions for this event' })).toHaveLength(3))
      await dismissCard(1)
      await waitFor(() => expect(ops('setNotInterested')).toHaveLength(1))
      api.notInterested = 'error'
      await act(async () => { undoAction().onClick() })
      await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Could not undo. Try again.'))
      expect(screen.queryByText('Event a2')).toBeNull()
    })
  })
})
