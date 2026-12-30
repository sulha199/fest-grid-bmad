import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { formatLocalizedNearbyBadgeDistance } from '@festgrid/ui'
import { computeDistanceKm } from '@festgrid/domain/geolocation'
import { confirmFavorite } from '@/features/discovery/favorite-cache'
import { useScoutListStore } from '@/lib/state/scout-list-store'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import { ScoutContent } from './scout-content'
import { FICTIONAL_KEYWORD, FICTIONAL_LAT, FICTIONAL_LNG, FICTIONAL_PLACE, makeProviders, makeServer, newApi, pickedPlace, type FakeApi } from './scout-test-support'

// Story 16.10 (AC 10 to 17): the day groups, the card line, the distance, the favorite, the link and privacy, with the real hooks behind msw.
const mockPush = vi.fn()
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) }))
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }) }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'UTC', settled: true }), useViewerTimezone: () => 'UTC' }))
vi.mock('@/lib/hooks/useViewerLocation', () => ({ useViewerLocation: () => ({ captureExplicit: vi.fn(), captureAmbient: vi.fn() }) }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
const posthogCapture = vi.fn()
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: posthogCapture }) }))
vi.mock('@/features/scout/ScoutFilterEditorConnected', () => ({ ScoutFilterEditorConnected: () => null }))
vi.mock('@/features/coming-soon/ComingSoon', () => ({ useComingSoonFeatureText: () => ({ title: 't', description: 'd' }), ComingSoon: () => null }))
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return { ...actual, useInfiniteScroll: () => ({ sentinelRef: vi.fn() }) }
})

let api: FakeApi
const server = makeServer(() => api)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => false)
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as never
})
afterAll(() => server.close())
beforeEach(() => {
  api = newApi()
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  useViewerLocationStore.setState({ coordinate: null })
  mockPush.mockReset()
  posthogCapture.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2030-06-01T05:00:00Z'))
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const renderPage = () => {
  const { Providers, client } = makeProviders()
  render(<ScoutContent />, { wrapper: Providers })
  return { client }
}
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const cardOf = (id: string) => screen.getByText(`Fictional event ${id}`).closest('article') as HTMLElement
const metaOf = (id: string) => cardOf(id).querySelector('[data-event-card-meta]')?.textContent ?? ''

describe('Scout page: day groups (AC 10, 11)', () => {
  beforeEach(() => {
    api.filters = [{ id: 'f1', position: 1 }]
    api.events = [
      { id: 'runtoday', schedules: [{ id: 's0', date: '2030-05-29', endDate: '2030-06-01', time: '20:00', endTime: '22:00' }] },
      { id: 'run', schedules: [{ id: 's1', date: '2030-05-30', endDate: '2030-06-03', time: '18:00' }] },
      { id: 'today', schedules: [{ id: 's2', date: '2030-06-01', time: '19:00' }] },
      { id: 'today2', schedules: [{ id: 's3', date: '2030-06-01' }] },
      { id: 'tomorrow', schedules: [{ id: 's4', date: '2030-06-02', time: '09:30' }] },
      { id: 'later', schedules: [{ id: 's5', date: '2030-06-05' }] },
      { id: 'month', schedules: [{ id: 's6', date: '2030-07-01', endDate: '2030-07-31', precision: 'month' }] },
    ]
  })

  it('one h2 per start day in the server order: still running above today, today, tomorrow, a later day, a month', async () => {
    renderPage()
    await screen.findByText('Fictional event run')
    expect(headings().filter((text) => text !== 'Your filters')).toEqual([
      'Still running · ends today',
      'Still running · ends Jun 3',
      'Today · Saturday, June 1, 2030',
      'Tomorrow · Sunday, June 2, 2030',
      'Wednesday, June 5, 2030',
      'July 2030',
    ])
    const todayGroup = screen.getByRole('region', { name: 'Today · Saturday, June 1, 2030' })
    expect(within(todayGroup).getByText('Fictional event today')).toBeInTheDocument()
    expect(within(todayGroup).getByText('Fictional event today2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('the card under a heading shows the start time (in the schedule zone) and no date; no time gives an empty date part', async () => {
    renderPage()
    await screen.findByText('Fictional event today')
    expect(metaOf('today')).toMatch(/^7:00\s?PM/)
    expect(metaOf('tomorrow')).toMatch(/^9:30\s?AM/)
    expect(metaOf('today')).not.toMatch(/Jun/)
    expect(metaOf('later')).toBe('')
    // Owner, 2026-12-30: an event already happening that ends on a later day shows "till <end date>" in place of the start time; one that
    // ends today keeps its start time.
    expect(metaOf('run')).toMatch(/^till /)
    expect(metaOf('run')).not.toMatch(/6:00/)
    // Owner, 2026-12-30 (third review): one that started earlier and ends TODAY shows "till <end time>", not the old start time.
    expect(metaOf('runtoday')).toMatch(/^till 10:00\s?PM/)
    expect(metaOf('runtoday')).not.toMatch(/8:00/)
  })

  it('a running event that ends today with no end time known shows no time at all', async () => {
    api.events = [{ id: 'noend', schedules: [{ id: 'n1', date: '2030-05-29', endDate: '2030-06-01', time: '20:00' }] }]
    renderPage()
    await screen.findByText('Fictional event noend')
    expect(metaOf('noend')).toBe('')
  })

  // AC 21: the heading's row differs from the row the card's own chooser would pick. 03:00 on 2 Jun in Jakarta is still 1 Jun in UTC (the viewer's
  // day): the registration row (last day 1 Jun) heads the group, but in its venue zone the label is already over, so the card's own chooser
  // would skip it and show the 10 Jun row (10:00). The card must take the heading's row: no label, no time, never the 10 Jun start time.
  it('the card takes the row its heading was made from, not the row its own chooser would pick', async () => {
    vi.setSystemTime(new Date('2030-06-01T20:00:00Z'))
    api.events = [
      {
        id: 'split',
        schedules: [
          { id: 'r1', date: '2030-06-08', time: '09:00', stage: 'registration', dummy: true, displayStart: '2030-06-01', displayEnd: '2030-06-01' },
          { id: 'm1', date: '2030-06-10', time: '10:00' },
        ],
      },
    ]
    renderPage()
    await screen.findByText('Fictional event split')
    expect(headings()).toContain('Today · Saturday, June 1, 2030')
    expect(metaOf('split')).toBe('')
    expect(metaOf('split')).not.toMatch(/10:00/)
  })

  it('running events are headed by END date, soonest first, above today (owner, 2026-12-30)', async () => {
    api.events = [
      { id: 'a', schedules: [{ id: 'a1', date: '2030-05-01', endDate: '2030-06-02', time: '10:00' }] },
      { id: 'b', schedules: [{ id: 'b1', date: '2030-05-25', endDate: '2030-06-02', time: '10:00' }] },
      { id: 'c', schedules: [{ id: 'c1', date: '2030-06-01', time: '19:00' }] },
    ]
    renderPage()
    await screen.findByText('Fictional event a')
    expect(headings().filter((text) => text !== 'Your filters')).toEqual(['Still running · ends Jun 2', 'Today · Saturday, June 1, 2030'])
    const group = screen.getByRole('region', { name: 'Still running · ends Jun 2' })
    expect(within(group).getByText('Fictional event a')).toBeInTheDocument()
    expect(within(group).getByText('Fictional event b')).toBeInTheDocument()
  })

  it('the end-of-list line is the translated label, on the last group only', async () => {
    renderPage()
    await screen.findByText('Fictional event run')
    expect(screen.getAllByText('You have reached the end of the list.')).toHaveLength(1)
  })

  it('a dummy row is dated by its display date, and its label ("Reg. by Jun 5") stands in place of the start time', async () => {
    api.events = [{ id: 'reg', schedules: [{ id: 'r1', date: '2030-06-20', time: '10:00', stage: 'registration', dummy: true, displayStart: '2030-06-05', displayEnd: '2030-06-05' }] }]
    renderPage()
    await screen.findByText('Fictional event reg')
    expect(headings()).toContain('Wednesday, June 5, 2030')
    expect(metaOf('reg')).toBe('Reg. by Jun 5')
  })

  it('a dummy label that is no longer active shows no time at all, never the stage date as a start time', async () => {
    api.events = [{ id: 'old', schedules: [{ id: 'r1', date: '2030-05-20', time: '10:00', stage: 'registration', dummy: true, displayStart: '2030-05-20', displayEnd: '2030-05-20' }] }]
    renderPage()
    await screen.findByText('Fictional event old')
    expect(metaOf('old')).toBe('')
  })

  it('a card opens /events/<slug>?fromList=scout with nothing else in the URL', async () => {
    renderPage()
    await screen.findByText('Fictional event today')
    // The card is one native control (a `button` with a click handler, as every list card with `onClick`): found by role and name, so a card
    // that stopped being a control fails here instead of passing through a text match.
    const control = within(cardOf('today')).getByRole('button', { name: /Fictional event today/ })
    expect(control).toHaveAttribute('data-event-card-link')
    expect(mockPush).not.toHaveBeenCalled()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(control)
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/events/slug-today?fromList=scout')
  })
})

describe('Scout page: distance (AC 12)', () => {
  const eventAt = (id: string, lat: number, lng: number) => ({ id, schedules: [{ id: `s-${id}`, date: '2030-06-03', lat, lng }] })
  const kmText = (km: number) => formatLocalizedNearbyBadgeDistance('en', km)

  it('from the nearest filter place whose radius contains the event', async () => {
    api.filters = [
      { id: 'far', position: 1, location: pickedPlace(50_000, FICTIONAL_LAT + 0.2, FICTIONAL_LNG) },
      { id: 'near', position: 2, location: pickedPlace(10_000, FICTIONAL_LAT, FICTIONAL_LNG) },
    ]
    const event = { lat: FICTIONAL_LAT + 0.03, lng: FICTIONAL_LNG }
    api.events = [eventAt('in', event.lat, event.lng)]
    renderPage()
    await screen.findByText('Fictional event in')
    const expected = computeDistanceKm({ latitude: FICTIONAL_LAT, longitude: FICTIONAL_LNG }, { latitude: event.lat, longitude: event.lng })
    expect(metaOf('in')).toContain(kmText(expected))
  })

  it('no filter place covers the event: from the device position; the page never asks for the location', async () => {
    api.filters = [{ id: 'f', position: 1, location: pickedPlace(1000, FICTIONAL_LAT, FICTIONAL_LNG) }]
    useViewerLocationStore.setState({ coordinate: { latitude: FICTIONAL_LAT + 0.5, longitude: FICTIONAL_LNG } })
    api.events = [eventAt('out', FICTIONAL_LAT + 0.01, FICTIONAL_LNG)]
    renderPage()
    await screen.findByText('Fictional event out')
    // Not covered by the 1 km place? 0.01 degrees is about 1.1 km: out of reach, so the device is the origin.
    const expected = computeDistanceKm({ latitude: FICTIONAL_LAT + 0.5, longitude: FICTIONAL_LNG }, { latitude: FICTIONAL_LAT + 0.01, longitude: FICTIONAL_LNG })
    expect(metaOf('out')).toContain(kmText(expected))
  })

  it('no covering place and no device position: no distance', async () => {
    api.filters = [{ id: 'f', position: 1, location: pickedPlace(1000, FICTIONAL_LAT, FICTIONAL_LNG) }]
    api.events = [eventAt('out', FICTIONAL_LAT + 0.5, FICTIONAL_LNG)]
    renderPage()
    await screen.findByText('Fictional event out')
    expect(metaOf('out')).not.toMatch(/km/)
  })
})

describe('Scout page: favorite (AC 15) and privacy (AC 17)', () => {
  beforeEach(() => {
    api.filters = [{ id: 'f1', position: 1, keyword: FICTIONAL_KEYWORD, location: pickedPlace(5000) }]
    api.events = [{ id: 'e1', schedules: [{ id: 's1', date: '2030-06-03', time: '10:00', lat: FICTIONAL_LAT, lng: FICTIONAL_LNG }] }]
  })
  const heart = (id: string) => within(cardOf(id)).getByRole('button', { name: /^Toggle favorite/ })

  it('the heart flips the card at once, sends event_favorited with exactly { eventId }, and the detail page path updates the card too', async () => {
    renderPage()
    await screen.findByText('Fictional event e1')
    expect(heart('e1')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(heart('e1'))
    await waitFor(() => expect(heart('e1')).toHaveAttribute('aria-pressed', 'true'))
    await waitFor(() => expect(posthogCapture).toHaveBeenCalledWith('event_favorited', { eventId: 'e1' }))
    expect(posthogCapture).toHaveBeenCalledTimes(1)
  })

  it('the event page favorite (confirmFavorite) updates the card on the Scout page', async () => {
    const { client } = renderPage()
    await screen.findByText('Fictional event e1')
    act(() => confirmFavorite(client, 'e1', true, 4))
    await waitFor(() => expect(heart('e1')).toHaveAttribute('aria-pressed', 'true'))
  })

  it('a failed toggle rolls the card back and says so', async () => {
    server.use(graphql.mutation('toggleFavorite', () => HttpResponse.json({ errors: [{ message: 'boom' }], data: null })))
    renderPage()
    await screen.findByText('Fictional event e1')
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(heart('e1'))
    expect(await screen.findByText('Could not update your favorite. Try again.')).toBeInTheDocument()
    expect(heart('e1')).toHaveAttribute('aria-pressed', 'false')
    expect(posthogCapture).not.toHaveBeenCalled()
  })

  it('a second tap before the first answers sends one toggle (before AND after the answer) and one analytics event', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    let toggles = 0
    server.use(graphql.mutation('toggleFavorite', async ({ variables }) => {
      toggles += 1
      await gate
      return HttpResponse.json({ data: { toggleFavorite: { eventId: variables.eventId, isFavorited: true, favoriteCount: 1 } } })
    }))
    renderPage()
    await screen.findByText('Fictional event e1')
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).dblClick(heart('e1'))
    await waitFor(() => expect(toggles).toBe(1))
    expect(toggles).toBe(1)
    await act(async () => release())
    await waitFor(() => expect(posthogCapture).toHaveBeenCalledTimes(1))
    expect(toggles).toBe(1)
    expect(heart('e1')).toHaveAttribute('aria-pressed', 'true')
  })

  it('an unfavorite sends event_unfavorited with { eventId } only and clears the heart', async () => {
    server.use(graphql.mutation('toggleFavorite', ({ variables }) => HttpResponse.json({ data: { toggleFavorite: { eventId: variables.eventId, isFavorited: false, favoriteCount: 0 } } })))
    const { client } = renderPage()
    await screen.findByText('Fictional event e1')
    act(() => confirmFavorite(client, 'e1', true, 1))
    await waitFor(() => expect(heart('e1')).toHaveAttribute('aria-pressed', 'true'))
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(heart('e1'))
    await waitFor(() => expect(posthogCapture).toHaveBeenCalledWith('event_unfavorited', { eventId: 'e1' }))
    expect(heart('e1')).toHaveAttribute('aria-pressed', 'false')
    expect(posthogCapture).toHaveBeenCalledTimes(1)
  })

  it('a refused unfavorite rolls the heart back to favorited and says so', async () => {
    server.use(graphql.mutation('toggleFavorite', () => HttpResponse.json({ errors: [{ message: 'boom' }], data: null })))
    const { client } = renderPage()
    await screen.findByText('Fictional event e1')
    act(() => confirmFavorite(client, 'e1', true, 1))
    await waitFor(() => expect(heart('e1')).toHaveAttribute('aria-pressed', 'true'))
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(heart('e1'))
    expect(await screen.findByText('Could not update your favorite. Try again.')).toBeInTheDocument()
    expect(heart('e1')).toHaveAttribute('aria-pressed', 'true')
    expect(posthogCapture).not.toHaveBeenCalled()
  })

  it('nothing the page does holds the keyword, the place, a coordinate or an id list: analytics, console, history and the URL', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => undefined))
    const pushState = vi.spyOn(window.history, 'pushState')
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const before = window.location.href
    renderPage()
    await screen.findByText('Fictional event e1')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(heart('e1'))
    await waitFor(() => expect(posthogCapture).toHaveBeenCalled())
    await user.click(screen.getByText('Fictional event e1'))
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const secrets = [FICTIONAL_KEYWORD, FICTIONAL_PLACE, String(FICTIONAL_LAT), String(FICTIONAL_LNG), 'f1']
    const seen = JSON.stringify([posthogCapture.mock.calls, consoleSpies.map((spy) => spy.mock.calls), pushState.mock.calls, replaceState.mock.calls, mockPush.mock.calls, window.location.href])
    for (const secret of secrets) expect(seen).not.toContain(secret)
    expect(window.location.href).toBe(before)
    expect(posthogCapture.mock.calls.map((call) => call[0])).toEqual(['event_favorited'])
    // The page adds no analytics event of its own: the opening of the popup is ComingSoon's (mocked here).
  })
})
