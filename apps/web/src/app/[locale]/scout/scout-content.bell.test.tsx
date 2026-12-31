import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import { useScoutListStore } from '@/lib/state/scout-list-store'
import { ScoutContent } from './scout-content'
import { makeProviders, makeServer, newApi, countOps, type FakeApi } from './scout-test-support'

// Story 16.11 part B (B1, B3, B4, B5): the bell of each filter, the one popup, the analytics that follow the stored entry, focus return.
// The REAL ComingSoon wrapper and dialog are mounted; only the network (msw) and PostHog are fakes. Fictional text only.
const capture = vi.fn()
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
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }), capturePostHogEvent: (...args: unknown[]) => capture(...args) }))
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
  capture.mockClear()
  window.localStorage.clear()
  useScoutListStore.getState().clear()
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
})

const renderPage = () => {
  const { Providers, client } = makeProviders()
  render(<ScoutContent />, { wrapper: Providers })
  return { client }
}
const bellName = (n: number) => `Notifications for filter ${n}, PRO`
const events = (name: string) => capture.mock.calls.filter((c) => c[0] === name)
const popup = () => screen.findByRole('dialog', { name: 'Filter notifications are coming soon' })
const toggle = (dialog: HTMLElement) => within(dialog).getByRole('switch')

describe('Scout page: the bell of a filter', () => {
  it('a saved filter has a bell beside its edit button; pressing it opens the popup, not the editor, and sends opened once with exactly three properties', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    renderPage()
    const bell = await screen.findByRole('button', { name: bellName(1) })
    expect(bell).toHaveAttribute('aria-pressed', 'false')
    await user.click(bell)
    const dialog = await popup()
    expect(screen.queryByRole('dialog', { name: 'Filter 1' })).toBeNull()
    expect(toggle(dialog)).not.toBeChecked()
    await waitFor(() => expect(events('coming_soon_opened')).toHaveLength(1))
    expect(events('coming_soon_opened')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: 1 })
    // Nothing flipped before an answer, and no request went out yet.
    expect(countOps(api, 'setScoutFilterNotification')).toBe(0)
    expect(bell).toHaveAttribute('aria-pressed', 'false')
  })

  it('the first bell on: the request carries the id and requested only, the row shows the on state and the waiting line, one subscribed event', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(1) }))
    const dialog = await popup()
    await user.click(toggle(dialog))
    await waitFor(() => expect(screen.getByRole('button', { name: bellName(1), hidden: true })).toHaveAttribute('aria-pressed', 'true'))
    expect(api.variables.filter((v) => v.op === 'setScoutFilterNotification')).toEqual([{ op: 'setScoutFilterNotification', variables: { id: 'a', requested: true } }])
    expect(screen.getByText('Notifications are waiting for the feature')).toBeInTheDocument()
    await waitFor(() => expect(toggle(dialog)).toBeChecked())
    expect(events('coming_soon_subscribed')).toHaveLength(1)
    expect(events('coming_soon_subscribed')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: 5 })
    expect(events('coming_soon_unsubscribed')).toHaveLength(0)
  })

  it('a second bell sends no subscribed event; the last bell off sends one unsubscribed; a bell off while another is on sends none', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    renderPage()
    const press = async (n: number) => {
      await user.click(await screen.findByRole('button', { name: bellName(n), hidden: false }))
      const dialog = await popup()
      await user.click(toggle(dialog))
      await waitFor(() => expect(toggle(dialog)).not.toHaveAttribute('aria-busy', 'true'))
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    await press(1)
    await press(2)
    expect(events('coming_soon_subscribed')).toHaveLength(1)
    await press(1) // off, the other bell is still on
    expect(events('coming_soon_unsubscribed')).toHaveLength(0)
    await press(2) // the last bell off
    expect(events('coming_soon_unsubscribed')).toHaveLength(1)
    expect(events('coming_soon_unsubscribed')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: -5 })
    expect(countOps(api, 'setScoutFilterNotification')).toBe(4)
  })

  it('a failed save keeps the previous state, says so, and sends nothing', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    api.failBell = true
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(1) }))
    const dialog = await popup()
    await user.click(toggle(dialog))
    await within(dialog).findByText('Could not save. Try again.')
    expect(toggle(dialog)).not.toBeChecked()
    expect(screen.getByRole('button', { name: bellName(1), hidden: true })).toHaveAttribute('aria-pressed', 'false')
    expect(events('coming_soon_subscribed')).toHaveLength(0)
  })

  it('the popup shows THAT filter: a bell that is on shows the switch on', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock', notificationRequested: true }]
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('button', { name: bellName(2) })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: bellName(1) }))
    expect(toggle(await popup())).not.toBeChecked()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(screen.getByRole('button', { name: bellName(2) }))
    expect(toggle(await popup())).toBeChecked()
  })

  it('focus returns to the bell of the same filter on Escape and on the close button', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    renderPage()
    const bell2 = await screen.findByRole('button', { name: bellName(2) })
    await user.click(bell2)
    await popup()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(document.activeElement).toBe(bell2))
    await user.click(screen.getByRole('button', { name: bellName(1) }))
    const dialog = await popup()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.getByRole('button', { name: bellName(1) })).toHaveFocus())
  })
})

describe('Scout page: focus return of the bell popup (B3, accessibility rule 7)', () => {
  it('returns to the bell of the filter after a click on the backdrop', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(1) }))
    await popup()
    const overlay = document.querySelector('[data-state="open"].fixed.inset-0') as HTMLElement | null
    expect(overlay).not.toBeNull()
    await user.click(overlay as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByRole('button', { name: bellName(1) })).toHaveFocus())
  })

  it('falls back to the opener when the bell of the filter is gone (not to the page body)', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    const { client } = renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(2) }))
    await popup()
    // The filter is deleted elsewhere while the popup is open: its bell leaves the page.
    api.filters = [api.filters[0]]
    await client.invalidateQueries({ queryKey: ['scout-filters'] })
    await waitFor(() => expect(screen.queryByRole('button', { name: bellName(2), hidden: true })).toBeNull())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })

  it('after a delete from the editor and Undo, focus stays on a real control, not the body or another filter bell', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(countOps(api, 'deleteScoutFilter')).toBe(2))
    // The deleted row (and its bell) left the page before the editor gave focus back, and Undo does not move focus to the restored row:
    // focus stays on a real control (the Undo toast button, or the page's own place), never on the body and never on another filter's bell.
    await waitFor(() => expect(screen.getByRole('button', { name: bellName(1) })).toBeInTheDocument())
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.hasAttribute('data-scout-bell-id')).toBe(false)
  })
})

describe('Scout page: a popup whose filter leaves the list', () => {
  it('closes, and focus goes to the page\'s own place, not the body', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    const { client } = renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(2) }))
    await popup()
    api.filters = [api.filters[0]]
    await client.invalidateQueries({ queryKey: ['scout-filters'] })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter notifications are coming soon' })).toBeNull())
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })
})

describe('Scout page: a delete whose answer cannot be read is still a delete', () => {
  it('the editor closes and offers Undo; no failure is reported', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    api.nullDeleteAnswer = true
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    await screen.findByRole('button', { name: 'Undo' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter 1' })).toBeNull())
  })
})

describe('Scout page: the bell in the editor', () => {
  it('shows the bell in the header of a saved filter, none for a new one; the popup uses the editor surface and focus returns to the editor bell', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    const bell = within(sheet).getByRole('button', { name: bellName(1) })
    expect(bell.closest('[data-sheet-header]')).not.toBeNull()
    await user.click(bell)
    const dialog = await popup()
    await waitFor(() => expect(events('coming_soon_opened')).toHaveLength(1))
    expect(events('coming_soon_opened')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_editor', interestScore: 1 })
    await user.click(toggle(dialog))
    await waitFor(() => expect(within(sheet).getByRole('button', { name: bellName(1), hidden: true })).toHaveAttribute('aria-pressed', 'true'))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter notifications are coming soon' })).toBeNull())
    await waitFor(() => expect(within(sheet).getByRole('button', { name: bellName(1) })).toHaveFocus())
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument()
  })

  it('a filter that left the list loses its bell in the editor header (no press for a gone id)', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const user = userEvent.setup()
    const { client } = renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    expect(within(sheet).getByRole('button', { name: bellName(1) })).toBeInTheDocument()
    // Deleted elsewhere while the editor is open: the next read of the list no longer has it.
    api.filters = []
    await client.invalidateQueries({ queryKey: ['scout-filters'] })
    await waitFor(() => expect(screen.queryByRole('button', { name: bellName(1), hidden: true })).toBeNull())
  })

  it('a new filter has no bell', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Add your first filter' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    expect(within(sheet).queryByRole('button', { name: /Notifications/ })).toBeNull()
  })
})

describe('Scout page: delete and undo follow the stored entry (B4)', () => {
  it('deleting the filter that holds the last bell sends one unsubscribed; its undo sends one subscribed, surface scout_filter_row', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz', notificationRequested: true }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(events('coming_soon_unsubscribed')).toHaveLength(1))
    expect(events('coming_soon_unsubscribed')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: -5 })
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(events('coming_soon_subscribed')).toHaveLength(1))
    expect(events('coming_soon_subscribed')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: 5 })
    expect(events('coming_soon_unsubscribed')).toHaveLength(1)
  })

  it('deleting a filter whose bell is off sends nothing', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /^Edit filter 1/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Filter 1' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(countOps(api, 'deleteScoutFilter')).toBe(1))
    await screen.findByRole('button', { name: 'Undo' })
    expect(capture).not.toHaveBeenCalled()
  })

  it('the delete-only row sends the same event when its delete answers REMOVED', async () => {
    api.filters = [{ id: 'u', position: 1, raw: { id: 'u', position: 1, types: [], categories: [], keyword: null, time: 'SOMETIME_NEW', location: null, notificationRequested: true, createdAt: 'x', updatedAt: 'x' }, notificationRequested: true }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete filter 1' }))
    await waitFor(() => expect(events('coming_soon_unsubscribed')).toHaveLength(1))
    expect(events('coming_soon_unsubscribed')[0][1]).toEqual({ featureId: 'scout_filter_notification', surface: 'scout_filter_row', interestScore: -5 })
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull()
  })

  it('no event or request holds a part of a filter, a place or an id', async () => {
    api.filters = [{ id: 'secret-id-1', position: 1, keyword: 'zzfictionalkeyword' }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: bellName(1) }))
    await user.click(toggle(await popup()))
    await waitFor(() => expect(events('coming_soon_subscribed')).toHaveLength(1))
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/secret-id-1|zzfictionalkeyword/)
  })
})
