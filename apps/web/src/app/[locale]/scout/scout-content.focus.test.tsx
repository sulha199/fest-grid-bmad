import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { useScoutListStore } from '@/lib/state/scout-list-store'
import { ScoutContent } from './scout-content'
import { filterItem, makeProviders, makeServer, newApi, type FakeApi } from './scout-test-support'

// Story 16.10 (review round 3, AC 5, 7, 8; WCAG 2.4.3): where focus goes when the filters block or the control that opened a dialog leaves the
// page while a dialog still holds focus. Unlike scout-content.test.tsx, the REAL editor (and its real focus return) is mounted here, not a probe.
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) }))
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }) }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'UTC', settled: true }), useViewerTimezone: () => 'UTC' }))
vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({ isAvailable: true, isCapturing: false, coordinate: null, captureExplicit: vi.fn(), captureAmbient: vi.fn() }),
}))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }))
vi.mock('@/features/coming-soon/ComingSoon', () => ({ useComingSoonFeatureText: () => ({ title: 't', description: 'd' }), ComingSoon: () => null }))
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return { ...actual, useInfiniteScroll: () => ({ sentinelRef: vi.fn() }), LocationPickerMapPanel: () => null }
})

let api: FakeApi
const server = makeServer(() => api)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => false)
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as never
})
afterAll(() => server.close())
beforeEach(() => {
  api = newApi()
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  // The editor's writes: a created filter joins the fake list; a delete leaves it (the shared handler does that).
  server.use(
    graphql.mutation('createScoutFilter', ({ variables }) => {
      const input = variables.input as { keyword?: string | null }
      const created = { id: 'new-1', position: api.filters.length + 1, keyword: input.keyword ?? null }
      api.filters.push(created)
      return HttpResponse.json({ data: { createScoutFilter: filterItem(created) } })
    }),
  )
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.restoreAllMocks()
})

const renderPage = () => {
  const { Providers, client } = makeProviders()
  render(<ScoutContent />, { wrapper: Providers })
  return { client }
}
const onPage = () => {
  const active = document.activeElement
  return active !== null && active !== document.body
}

describe('Scout page: focus when the control that opened a dialog is gone (real editor)', () => {
  it('creating the FIRST filter from the empty-state button: the button leaves while the editor is open; focus lands on the page, not on body', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Add your first filter' }))
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.type(within(dialog).getByLabelText('Keyword'), 'jazz')
    await user.click(within(dialog).getByRole('button', { name: 'Save filter' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await screen.findByRole('button', { name: /^Edit filter 1/ })
    await waitFor(() => expect(onPage()).toBe(true))
    expect(screen.getByRole('heading', { level: 2, name: 'Your filters' })).toHaveFocus()
  })

  it('deleting the LAST filter from the editor: the block is gone; focus lands on the empty-state button, not on body', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const create = await screen.findByRole('button', { name: 'Add your first filter' })
    await waitFor(() => expect(create).toHaveFocus())
  })

  it('deleting the last (unreadable) filter by its Delete button: focus lands on the empty-state button, not on body', async () => {
    api.filters = [{ id: 'u', position: 1, raw: { id: 'u', position: 1, types: [], categories: [], keyword: null, time: 'SOMETIME_NEW', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete filter 1' }))
    const create = await screen.findByRole('button', { name: 'Add your first filter' })
    await waitFor(() => expect(create).toHaveFocus())
  })

  it('Edit, Close, Hide: the stale opener is hidden, and a later change of the rows never pulls focus away from where the user is', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    const { client } = renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByRole('button', { name: /^Edit filter 1/ })).toHaveFocus())
    const toggle = screen.getByRole('button', { name: 'Filters' })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    await act(async () => { await client.invalidateQueries({ queryKey: ['scout-filters'] }) })
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Edit filter \d/, hidden: true })).toHaveLength(2))
    expect(toggle).toHaveFocus()
  })

  it('the filters heading draws a visible focus ring (it takes focus on purpose, WCAG 2.4.7)', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    renderPage()
    const heading = await screen.findByRole('heading', { level: 2, name: 'Your filters' })
    expect(heading.className).toMatch(/focus-visible:ring-2/)
    expect(heading.className).not.toMatch(/(^|\s)focus:outline-none/)
  })
})
