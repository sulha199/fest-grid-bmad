import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, cleanup, within, act, waitFor } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { graphql, HttpResponse } from 'msw'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import { ScoutContent } from './scout-content'
import { makeProviders, makeServer, newApi, countOps, cardOf as fakeCard, type FakeApi } from './scout-test-support'

// Story 16.10 (AC 9, 14): how the page draws each state the list hook (16.9) can report. The hook is replaced by a probe so every status can be
// held; its own behaviour is proved by its 16.9 tests. The filters, saved places and the page itself are real (msw).
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) }))
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }) }))
const zone = vi.hoisted(() => ({ settled: true }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'UTC', settled: zone.settled }), useViewerTimezone: () => 'UTC' }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
const capture = vi.hoisted(() => vi.fn())
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }))
vi.mock('@/features/scout/ScoutFilterEditorConnected', () => ({ ScoutFilterEditorConnected: () => null }))
vi.mock('@/features/coming-soon/ComingSoon', () => ({ useComingSoonFeatureText: () => ({ title: 't', description: 'd' }), ComingSoon: () => null }))
const scrollOptions = vi.hoisted(() => ({ last: null as null | { hasNextPage: boolean; isFetchingNextPage: boolean } }))
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return { ...actual, useInfiniteScroll: (options: any) => { scrollOptions.last = options; return { sentinelRef: vi.fn() } } }
})

const hook = vi.hoisted(() => ({
  inputs: [] as Array<{ filters: unknown; savedLocations: unknown }>,
  value: {} as any,
  beforeSwap: undefined as undefined | (() => void),
}))
vi.mock('@/features/scout/use-scout-list', () => ({
  useScoutList: (input: any) => {
    hook.inputs.push({ filters: input.filters, savedLocations: input.savedLocations })
    hook.beforeSwap = input.onBeforeSwap
    return hook.value
  },
}))

const baseHook = () => ({
  status: 'ready', problems: new Map(), retry: vi.fn(), events: [], hasNextPage: false, isFetchingNextPage: false, nextPageError: false,
  fetchNextPage: vi.fn(async () => undefined), anchorEventId: null,
})
const item = (id: string) => ({ ...fakeCard({ id, schedules: [{ id: `s-${id}`, date: '2099-06-03' }] }), schedules: fakeCard({ id, schedules: [{ id: `s-${id}`, date: '2099-06-03' }] }).schedules })

let api: FakeApi
const server = makeServer(() => api)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as never
})
afterAll(() => server.close())
beforeEach(() => {
  api = newApi()
  api.filters = [{ id: 'f1', position: 1 }]
  hook.inputs = []
  capture.mockClear()
  hook.value = baseHook()
  zone.settled = true
})
afterEach(() => cleanup())

const renderPage = () => {
  const { Providers } = makeProviders()
  return render(<ScoutContent />, { wrapper: Providers })
}

describe('Scout page: list statuses', () => {
  it('waiting and loading draw the card skeleton inside a labelled busy status', async () => {
    for (const status of ['waiting', 'loading']) {
      hook.value = { ...baseHook(), status }
      renderPage()
      expect(await screen.findByTestId('scout-list-skeleton')).toHaveAttribute('aria-busy', 'true')
      expect(screen.queryByText('No events match your filters right now')).toBeNull()
      cleanup()
    }
  })

  it('when the list announces a swap, the page keeps the card on screen where it was (AC 21)', async () => {
    hook.value = { ...baseHook(), events: [item('e1')] }
    renderPage()
    await screen.findByText('Fictional event e1')
    const card = document.querySelector<HTMLElement>('[data-event-id="e1"]')!
    let top = 50
    card.getBoundingClientRect = () => ({ top, bottom: top + 400 }) as DOMRect
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 800 })
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as never
    act(() => hook.beforeSwap!())
    top = 350
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, 300))
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 0 })
  })

  it('ready, no card, and more ids left (the hook passed over empty slices): not the no-match message; the sentinel and the spinner stay', async () => {
    hook.value = { ...baseHook(), hasNextPage: true }
    renderPage()
    expect(await screen.findByTestId('scout-sentinel')).toHaveTextContent('Loading more events...')
    expect(screen.queryByText('No events match your filters right now')).toBeNull()
    expect(scrollOptions.last?.hasNextPage).toBe(true)
  })

  it('ready, no card, more ids left, but the next page failed: the alert with its retry stands alone, no spinner', async () => {
    hook.value = { ...baseHook(), hasNextPage: true, nextPageError: true }
    renderPage()
    expect(await screen.findByText('More events could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Loading more events...')).toBeNull()
  })

  it('the viewer zone not settled yet: the skeleton, no day groups built with the fallback zone; settled: the groups', async () => {
    zone.settled = false
    hook.value = { ...baseHook(), events: [item('e1')] }
    const view = renderPage()
    expect(await screen.findByTestId('scout-list-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Fictional event e1')).toBeNull()
    zone.settled = true
    view.rerender(<ScoutContent />)
    expect(await screen.findByText('Fictional event e1')).toBeInTheDocument()
  })

  it('every filter unreadable: the "nothing to run" text speaks of deleting, not of lines under the filters', async () => {
    api.filters = [{ id: 'u', position: 1, raw: { id: 'u', position: 1, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } }]
    renderPage()
    expect(await screen.findByText(/Every filter here is one this version of the app cannot show/)).toBeInTheDocument()
    expect(screen.queryByText(/Each filter above has a note/)).toBeNull()
  })

  it('a failed BACKGROUND refetch of the filters keeps the rows and the page (only a first failure is the error)', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const { Providers, client } = makeProviders()
    render(<ScoutContent />, { wrapper: Providers })
    expect(await screen.findByRole('button', { name: /^Edit filter 1/ })).toBeInTheDocument()
    api.failFilters = true
    await act(async () => { await client.invalidateQueries({ queryKey: ['scout-filters'] }) })
    await waitFor(() => expect(client.getQueryState(['scout-filters'])?.status).toBe('error'))
    expect(screen.queryByTestId('scout-filters-error')).toBeNull()
    expect(screen.getByRole('button', { name: /^Edit filter 1/ })).toBeInTheDocument()
  })

  it('offline on the first load: the offline message, not a skeleton for ever; back online the rows come', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    onlineManager.setOnline(false)
    try {
      renderPage()
      expect(await screen.findByTestId('scout-offline')).toHaveTextContent('You are offline.')
      expect(screen.queryByTestId('scout-list-skeleton')).toBeNull()
      expect(countOps(api, 'getMyScoutFilters')).toBe(0)
      await act(async () => onlineManager.setOnline(true))
      expect(await screen.findByRole('button', { name: /^Edit filter 1/ })).toBeInTheDocument()
      expect(screen.queryByTestId('scout-offline')).toBeNull()
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('a second tap on a heart before the first answers sends one toggle and one analytics event', async () => {
    hook.value = { ...baseHook(), events: [item('e1')] }
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    let toggles = 0
    server.use(graphql.mutation('toggleFavorite', async ({ variables }) => {
      toggles += 1
      await gate
      return HttpResponse.json({ data: { toggleFavorite: { eventId: variables.eventId, isFavorited: true, favoriteCount: 1 } } })
    }))
    renderPage()
    const heart = await screen.findByRole('button', { name: /^Toggle favorite/ })
    await userEvent.dblClick(heart)
    await waitFor(() => expect(toggles).toBe(1))
    expect(toggles).toBe(1)
    await act(async () => release())
    await waitFor(() => expect(capture).toHaveBeenCalledTimes(1))
    expect(toggles).toBe(1)
    // Answered: the heart works again.
    await userEvent.click(screen.getByRole('button', { name: /^Toggle favorite/ }))
    await waitFor(() => expect(toggles).toBe(2))
  })

  it('ready, no card, nothing more: the no-match message', async () => {
    renderPage()
    expect(await screen.findByText('No events match your filters right now')).toBeInTheDocument()
  })

  it('error with no card (also a failed first check with a held list): an alert with a retry that calls retry()', async () => {
    const retry = vi.fn()
    hook.value = { ...baseHook(), status: 'error', retry }
    renderPage()
    const alert = await screen.findByTestId('scout-list-error')
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('offline with no card: a status message, no retry button and no loop', async () => {
    hook.value = { ...baseHook(), status: 'offline' }
    renderPage()
    expect(await screen.findByTestId('scout-offline')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('scout-offline')).toHaveTextContent('You are offline. The list returns when you are back online.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('a failed next page: the inline alert and a retry under the list, no end-of-list line, and the sentinel does not ask by itself', async () => {
    const fetchNextPage = vi.fn(async () => undefined)
    hook.value = { ...baseHook(), events: [item('e1')], hasNextPage: true, nextPageError: true, fetchNextPage }
    renderPage()
    const alert = await screen.findByText('More events could not be loaded.')
    expect(screen.queryByText('You have reached the end of the list.')).toBeNull()
    expect(scrollOptions.last?.hasNextPage).toBe(false)
    await userEvent.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Try again' }))
    expect(fetchNextPage).toHaveBeenCalledTimes(1)
  })

  it('the hook gets null filters while the filters load and only the readable filters afterwards', async () => {
    api.filters = [{ id: 'f1', position: 1 }, { id: 'u', position: 2, raw: { id: 'u', position: 2, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } }]
    renderPage()
    await screen.findByText('This filter cannot be shown')
    expect(hook.inputs[0].filters).toBeNull()
    const last = hook.inputs.at(-1)!
    expect((last.filters as Array<{ id: string }>).map((f) => f.id)).toEqual(['f1'])
    expect(last.savedLocations).toBeInstanceOf(Map)
  })
})
