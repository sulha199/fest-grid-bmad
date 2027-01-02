import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import { graphqlClient } from '@/lib/graphql-client'
import { useScoutListStore } from '@/lib/state/scout-list-store'
import { ScoutContent } from './scout-content'
import { EVENT_OPS, FICTIONAL_KEYWORD, countOps, makeProviders, makeServer, newApi, pickedPlace, type FakeApi } from './scout-test-support'

// Story 16.10 (AC 1 to 9, 17): the page, its gate, its rows and its states, with the real hooks behind msw. Every request is counted.
const mockPush = vi.fn()
const mockReplace = vi.fn()
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
let mockSession: any = { user: { id: 'user-1' } }
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession, isLoading: false }) }))
const requestLogin = vi.fn(() => new Promise<boolean>(() => undefined))
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin }) }))
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezoneState: () => ({ timezone: 'UTC', settled: true }), useViewerTimezone: () => 'UTC' }))
vi.mock('@/lib/hooks/useViewerLocation', () => ({ useViewerLocation: () => ({ captureExplicit: vi.fn(), captureAmbient: vi.fn() }) }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
const posthogCapture = vi.fn()
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: posthogCapture }) }))
// The editor and the popup have their own tests (16.8, 16.5): probes show what the page hands them.
vi.mock('@/features/scout/ScoutFilterEditorConnected', () => ({
  ScoutFilterEditorConnected: (props: any) => (
    <div data-testid="editor" data-open={String(props.open)} data-filter-id={props.filter?.id ?? ''} data-number={props.filterNumber} data-has-restore={String(!!props.restoreFocusTo)} />
  ),
}))
// Every filter's bell carries its own PRO mark (owner 2026-12-30); the add rules below are about the PRO mark of the add control.
const proMarksOutsideBells = () => screen.queryAllByText('PRO').filter((el) => !el.closest('[data-scout-bell-id]'))
vi.mock('@/features/coming-soon/ComingSoon', () => ({
  useComingSoonFeatureText: (id: string) => ({ title: `title:${id}`, description: `description:${id}` }),
  ComingSoon: (props: any) => (
    <div data-testid="coming-soon" data-open={String(props.open)} data-feature={props.featureId} data-surface={props.surface} data-pro={String(!!props.showProBadge)}>{props.title}</div>
  ),
}))
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return { ...actual, useInfiniteScroll: () => ({ sentinelRef: vi.fn() }) }
})

let desktop = false
function stubMatchMedia() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : false, media: query, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as never
}

let api: FakeApi
const server = makeServer(() => api)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  // jsdom has no pointer capture; the toast library asks for it on a press.
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => false)
})
afterAll(() => server.close())

let requestSpy = vi.spyOn(graphqlClient, 'request')
beforeEach(() => {
  api = newApi()
  mockSession = { user: { id: 'user-1' } }
  desktop = false
  stubMatchMedia()
  window.localStorage.clear()
  useScoutListStore.getState().clear()
  mockPush.mockReset()
  mockReplace.mockReset()
  requestLogin.mockClear()
  posthogCapture.mockReset()
  requestSpy = vi.spyOn(graphqlClient, 'request')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const renderPage = () => {
  const { Providers, client } = makeProviders()
  render(<ScoutContent />, { wrapper: Providers })
  return { client }
}
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
const rowButtons = () => screen.queryAllByRole('button', { name: /^Edit filter \d/ })

describe('Scout page: the gate (AC 2, 3)', () => {
  it('signed out: the static title and subtitle, the sign-in popup is asked for, and not one request of any kind is sent', async () => {
    mockSession = null
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Scout' })).toBeInTheDocument()
    expect(screen.getByText(/Save up to a few filters/)).toBeInTheDocument()
    await settle()
    expect(requestLogin).toHaveBeenCalledTimes(1)
    expect(requestSpy).not.toHaveBeenCalled()
    expect(api.log).toEqual([])
    expect(screen.queryByTestId('scout-filters')).toBeNull()
    expect(screen.queryByTestId('scout-list')?.textContent ?? '').toBe('')
  })

  it('the header card comes first inside the page container in every state', async () => {
    mockSession = null
    const { container } = render(<ScoutContent />, { wrapper: makeProviders().Providers })
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    await settle()
    cleanup()
    mockSession = { user: { id: 'user-1' } }
    api.failFilters = true
    const second = render(<ScoutContent />, { wrapper: makeProviders().Providers })
    await screen.findByTestId('scout-filters-error')
    expect(second.container.querySelectorAll('h1')).toHaveLength(1)
  })
})

describe('Scout page: states of the body (AC 9)', () => {
  it('no filter at all: the empty state with one button that opens the editor for a new filter, and no event request', async () => {
    renderPage()
    const create = await screen.findByRole('button', { name: 'Add your first filter' })
    expect(screen.getByText('No filters yet')).toBeInTheDocument()
    await userEvent.click(create)
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('editor')).toHaveAttribute('data-filter-id', '')
    expect(screen.getByTestId('editor')).toHaveAttribute('data-number', '1')
    await settle()
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
  })

  it.each([[false, 'phone'], [true, 'desktop']])('no filter at all, %s (%s): only the empty-state card and its one button: no filters block, no add button, no slots, no PRO mark (owner, 2026-12-30)', async (isDesktop) => {
    desktop = isDesktop
    renderPage()
    await screen.findByText('Add your first filter')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByTestId('scout-filters')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Add a filter/ })).toBeNull()
    expect(proMarksOutsideBells()).toHaveLength(0)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('filters exist but none can run: the "no filter can run" message, the problem line, and no event request', async () => {
    api.filters = [{ id: 'f1', position: 1, location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: 'gone', label: null, coordinates: null } }]
    renderPage()
    expect(await screen.findByText('No filter can run right now')).toBeInTheDocument()
    expect(await screen.findByText(/saved place of this filter was removed/)).toBeInTheDocument()
    expect(screen.queryByText('No events match your filters right now')).toBeNull()
    await settle()
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
  })

  it('only unreadable filters exist: the "none can run" message and no event request', async () => {
    api.filters = [{ id: 'u1', position: 1, raw: { id: 'u1', position: 1, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } }]
    renderPage()
    expect(await screen.findByText('No filter can run right now')).toBeInTheDocument()
    expect(screen.getByText('This filter cannot be shown')).toBeInTheDocument()
    await settle()
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
  })

  it('usable filter, nothing matches: the no-match message, a different one from the two above', async () => {
    api.filters = [{ id: 'f1', position: 1 }]
    renderPage()
    expect(await screen.findByText('No events match your filters right now')).toBeInTheDocument()
    expect(screen.queryByText('No filter can run right now')).toBeNull()
    expect(screen.queryByText('No filters yet')).toBeNull()
  })

  it('the filters query failed: an alert with a retry that refetches the filters, and nothing else is fetched', async () => {
    api.failFilters = true
    renderPage()
    const alert = await screen.findByTestId('scout-filters-error')
    expect(within(alert).getByText('Your filters could not be loaded.')).toBeInTheDocument()
    await settle()
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
    api.failFilters = false
    api.filters = [{ id: 'f1', position: 1 }]
    const before = countOps(api, 'getMyScoutFilters')
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(countOps(api, 'getMyScoutFilters')).toBeGreaterThan(before))
    expect(await screen.findByText('No events match your filters right now')).toBeInTheDocument()
  })

  it('the saved places could not be read: the filter rows stay (the place unknown), the body says so with a retry that asks for both, and the list waits', async () => {
    api.filters = [{ id: 'f1', position: 1, keyword: 'jazz', location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 5000 } }]
    api.locations = [{ id: 'loc-1', name: 'Fictional home', lat: -6.2, lng: 106.8 }]
    api.failLocations = true
    renderPage()
    await screen.findByTestId('scout-filters-error')
    expect(await screen.findByRole('button', { name: /^Edit filter 1/ })).toBeInTheDocument()
    await settle()
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
    api.failLocations = false
    await userEvent.click(within(screen.getByTestId('scout-filters-error')).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByTestId('scout-filters-error')).toBeNull())
  })

  // Review round 3: the saved places are read (and waited for) only when a filter uses one.
  it('a failed saved-places read does not block a user with no saved-place filter: the rows and the list show, and nothing asks for places', async () => {
    api.filters = [{ id: 'f1', position: 1, keyword: 'jazz', location: pickedPlace(5000) }, { id: 'f2', position: 2, keyword: 'rock', location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } }]
    api.events = [{ id: 'e1', schedules: [{ id: 's1', date: '2099-06-01' }] }]
    api.failLocations = true
    renderPage()
    expect(await screen.findByText('Fictional event e1')).toBeInTheDocument()
    expect(screen.queryByTestId('scout-filters-error')).toBeNull()
    expect(countOps(api, 'getMyLocations')).toBe(0)
  })

  it('with no filter at all a failed (or never asked) saved-places read never hides the empty state and its create button', async () => {
    api.failLocations = true
    renderPage()
    expect(await screen.findByRole('button', { name: 'Add your first filter' })).toBeInTheDocument()
    await settle()
    expect(screen.queryByTestId('scout-filters-error')).toBeNull()
    expect(countOps(api, 'getMyLocations')).toBe(0)
  })

  // Review round 3: events the day groups leave out (no displayable schedule row) are counted, so the body matches the list.
  it('events with no displayable date, and nothing else: not "no match" (the list held events) but its own message', async () => {
    api.filters = [{ id: 'f1', position: 1, keyword: 'jazz' }]
    api.events = [{ id: 'bare', schedules: [] }]
    renderPage()
    expect(await screen.findByText('Matching events were found, but none has a date to show yet')).toBeInTheDocument()
    expect(screen.queryByText('No events match your filters right now')).toBeNull()
  })

  it('events with no displayable date next to events with one: the cards show, no message', async () => {
    api.filters = [{ id: 'f1', position: 1, keyword: 'jazz' }]
    api.events = [{ id: 'bare', schedules: [] }, { id: 'e1', schedules: [{ id: 's1', date: '2099-06-01' }] }]
    renderPage()
    expect(await screen.findByText('Fictional event e1')).toBeInTheDocument()
    expect(screen.queryByText('Matching events were found, but none has a date to show yet')).toBeNull()
  })

  it('while the filters load: skeletons for the rows and the list, labelled and busy', async () => {
    let release: () => void = () => undefined
    api.filtersGate = new Promise<void>((resolve) => { release = resolve })
    api.filters = [{ id: 'f1', position: 1 }]
    renderPage()
    expect(await screen.findByTestId('scout-filters-skeleton')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('scout-list-skeleton')).toHaveAttribute('aria-label', 'Loading events')
    expect(countOps(api, ...EVENT_OPS)).toBe(0)
    await act(async () => release())
    await screen.findByText('No events match your filters right now')
  })

  it('the event reads failed with no card: an alert with a retry that asks again', async () => {
    api.filters = [{ id: 'f1', position: 1 }]
    api.failIds = true
    renderPage()
    const alert = await screen.findByTestId('scout-list-error')
    api.failIds = false
    api.events = [{ id: 'e1', schedules: [{ id: 's1', date: '2099-06-01' }] }]
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Fictional event e1')).toBeInTheDocument()
  })
})

describe('Scout page: the filter rows (AC 4, 7)', () => {
  const two = () => {
    api.filters = [
      { id: 'a', position: 1, keyword: 'jazz', time: 'TODAY', location: pickedPlace(5000) },
      { id: 'b', position: 4, keyword: 'zine', types: ['WORKSHOP'] },
    ]
  }

  it('numbers are the index + 1 (not the stored position), "or" stands between rows, the name says edit, number and summary', async () => {
    two()
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    const buttons = rowButtons()
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      // The name holds the visible words in order, joined by spaces: no " · " between title and detail that the eye does not see (WCAG 2.5.3).
      'Edit filter 1: "jazz" Today · Fictional Park · 5 km',
      'Edit filter 2: "zine" · Workshop Anytime · Everywhere',
    ])
    expect(screen.getAllByText('or')).toHaveLength(1)
    expect(buttons[0]).toHaveTextContent('1')
    expect(buttons[1]).toHaveTextContent('2')
  })

  it('every filter row and the filter block and the list region are ph-no-capture', async () => {
    two()
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    for (const row of document.querySelectorAll('[data-scout-filter-row]')) expect(row).toHaveClass('ph-no-capture')
    expect(screen.getByTestId('scout-filters')).toHaveClass('ph-no-capture')
    expect(screen.getByTestId('scout-list')).toHaveClass('ph-no-capture')
  })

  it('a row opens the editor with that filter and its number, and focus is on the opener first', async () => {
    two()
    renderPage()
    const second = (await screen.findAllByRole('button', { name: /^Edit filter/ }))[1]
    await userEvent.click(second)
    const editor = screen.getByTestId('editor')
    expect(editor).toHaveAttribute('data-open', 'true')
    expect(editor).toHaveAttribute('data-filter-id', 'b')
    expect(editor).toHaveAttribute('data-number', '2')
    expect(editor).toHaveAttribute('data-has-restore', 'true')
    expect(second).toHaveFocus()
  })

  it('hide and show: aria-expanded flips, the rows go, the add button and the list stay', async () => {
    two()
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    const toggle = screen.getByRole('button', { name: 'Filters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-controls')
    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false')
    expect(rowButtons()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Add a filter' })).toBeInTheDocument()
    expect(screen.getByTestId('scout-list')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
    expect(rowButtons()).toHaveLength(2)
  })

  it('a problem line shows under its row (never for a filter that can run)', async () => {
    api.filters = [{ id: 'a', position: 1, location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: 'gone', label: null, coordinates: null } }, { id: 'b', position: 2, keyword: 'zine' }]
    renderPage()
    expect(await screen.findByText(/saved place of this filter was removed/)).toBeInTheDocument()
    expect(screen.getAllByText(/was removed|needs your location|nothing to match/i)).toHaveLength(1)
  })

  it('an edit or a new filter reaches the page as new filters from the list query: the list is rebuilt from the top', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    api.events = [{ id: 'e1', schedules: [{ id: 's1', date: '2099-06-01' }] }]
    const { client } = renderPage()
    await screen.findByText('Fictional event e1')
    const idsBefore = countOps(api, 'getScoutEventIds')
    api.filters = [{ id: 'a', position: 1, keyword: 'changed' }]
    api.events = [{ id: 'e2', schedules: [{ id: 's2', date: '2099-06-02' }] }]
    await act(async () => { await client.invalidateQueries({ queryKey: ['scout-filters'] }) })
    expect(await screen.findByText('Fictional event e2')).toBeInTheDocument()
    expect(countOps(api, 'getScoutEventIds')).toBe(idsBefore + 1)
  })
})

describe('Scout page: add rules (AC 5, 6)', () => {
  // Two popups are mounted (Story 16.11): the add-filter popup and the bell's. These rules are about the first.
  const popup = () => screen.getAllByTestId('coming-soon').find((el) => el.getAttribute('data-feature') === 'scout_extra_filter')!
  // The one add button: below the rows on a phone, at the top right on desktop (the desktop slots are "Fill filter N").
  const addButton = () => screen.queryAllByRole('button', { name: /^Add a filter( PRO)?$/ }).at(-1) ?? null

  it('phone, below the limit: no PRO mark, the add button opens the editor for filter number rows + 1', async () => {
    api.filters = [{ id: 'a', position: 1 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    expect(proMarksOutsideBells()).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Add a filter' }))
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('editor')).toHaveAttribute('data-number', '2')
    expect(popup()).toHaveAttribute('data-open', 'false')
  })

  it('phone, at the limit: the PRO mark, and the add button opens the coming-soon popup (scout_extra_filter, scout_add_filter, PRO)', async () => {
    api.limit = 2
    api.filters = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }]
    renderPage()
    const add = await screen.findByRole('button', { name: 'Add a filter PRO' })
    expect(within(add).getByText('PRO')).toBeInTheDocument()
    await userEvent.click(add)
    expect(popup()).toHaveAttribute('data-open', 'true')
    expect(popup()).toHaveAttribute('data-feature', 'scout_extra_filter')
    expect(popup()).toHaveAttribute('data-surface', 'scout_add_filter')
    expect(popup()).toHaveAttribute('data-pro', 'true')
    expect(popup()).toHaveTextContent('title:scout_extra_filter')
    expect(add).toHaveFocus()
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'false')
  })

  it('an unreadable filter counts toward the limit', async () => {
    api.limit = 2
    api.filters = [{ id: 'a', position: 1 }, { id: 'u', position: 2, raw: { id: 'u', position: 2, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } }]
    renderPage()
    expect(await screen.findByRole('button', { name: 'Add a filter PRO' })).toBeInTheDocument()
  })

  it('desktop, a user with a cap: empty slots open the editor, the add button always carries PRO and opens the popup even with a free slot', async () => {
    desktop = true
    api.filters = [{ id: 'a', position: 1 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    const slots = screen.getAllByRole('button', { name: /^Fill filter/ })
    expect(slots.map((slot) => slot.textContent)).toEqual(['Fill filter 2Type, category, keyword, location, time', 'Fill filter 3Type, category, keyword, location, time']) // limit 3 - 1 filter
    await userEvent.click(slots[0])
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('editor')).toHaveAttribute('data-number', '2')
    const add = screen.getByRole('button', { name: 'Add a filter PRO' })
    await userEvent.click(add)
    expect(popup()).toHaveAttribute('data-open', 'true')
  })

  it('desktop (mockup "Desktop"): one add button beside the title, outside the filters block; no visible filters header and no hide button', async () => {
    desktop = true
    api.filters = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    const block = screen.getByTestId('scout-filters')
    const adds = screen.getAllByRole('button', { name: /^Add a filter/ })
    expect(adds).toHaveLength(1)
    expect(block).not.toContainElement(adds[0])
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Your filters' })).toHaveClass('sr-only')
    expect(block.querySelector('ul')).toHaveClass('grid-cols-3')
    expect(block.querySelectorAll('[data-scout-filter-or]')).toHaveLength(2) // 1 or 2 or the empty slot
  })

  it('desktop, slots are the limit, not the number three', async () => {
    desktop = true
    api.limit = 5
    api.filters = [{ id: 'a', position: 1 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    expect(screen.getAllByRole('button', { name: /^Fill filter/ })).toHaveLength(4) // five slots - one filter
  })

  it('a moderator (limit null once loaded): no PRO anywhere, the add button opens the editor, desktop has three slots and one more after the last filter', async () => {
    desktop = true
    api.limit = null
    api.filters = [{ id: 'a', position: 1 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    expect(proMarksOutsideBells()).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: /^Fill filter/ })).toHaveLength(2) // two empty slots (three minus one filter)
    expect(screen.getAllByRole('button', { name: 'Add a filter' })).toHaveLength(1)
    cleanup()
    api.filters = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }]
    renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    expect(screen.getAllByRole('button', { name: /^Fill filter/ })).toHaveLength(1) // one extra slot after the last filter
    await userEvent.click(addButton()!)
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'true')
    expect(popup()).toHaveAttribute('data-open', 'false')
  })

  it('limit null while the filters are still loading is not read as "no cap": there is no add button yet', async () => {
    let release: () => void = () => undefined
    api.filtersGate = new Promise<void>((resolve) => { release = resolve })
    api.limit = 1
    api.filters = [{ id: 'a', position: 1 }]
    renderPage()
    await screen.findByTestId('scout-filters-skeleton')
    expect(addButton()).toBeNull()
    await act(async () => release())
    expect(await screen.findByRole('button', { name: 'Add a filter PRO' })).toBeInTheDocument()
  })
})

describe('Scout page: filters the web cannot read (AC 8)', () => {
  const unreadable = (id: string, position: number) => ({ id, position, raw: { id, position, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' } })

  it('a delete-only row stands in position order among the readable rows, with a Delete button and no edit button', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, unreadable('u', 2), { id: 'b', position: 3, keyword: 'zine' }]
    renderPage()
    await screen.findByText('This filter cannot be shown')
    const items = screen.getAllByRole('listitem').filter((li) => li.querySelector('[data-scout-filter-row]'))
    expect(items.map((li) => li.querySelector('[data-scout-filter-row]')?.getAttribute('data-scout-filter-row'))).toEqual(['filter', 'unreadable', 'filter'])
    expect(screen.getByRole('button', { name: 'Delete filter 2' })).toBeInTheDocument()
    expect(rowButtons().map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Edit filter 1/), expect.stringMatching(/^Edit filter 3/)])
    // The unreadable one takes no part in the list: the hook gets the readable filters only.
    await settle()
    expect(JSON.stringify(api.variables)).not.toContain('NEXT_CENTURY')
  })

  it('Delete runs deleteScoutFilter(DELETE) and shows the undo toast; Undo runs RESTORE', async () => {
    api.filters = [{ id: 'a', position: 1 }, unreadable('u', 2)]
    renderPage()
    const del = await screen.findByRole('button', { name: 'Delete filter 2' })
    await userEvent.click(del)
    await waitFor(() => expect(api.variables.filter((v) => v.op === 'deleteScoutFilter').map((v) => v.variables.action)).toEqual(['DELETE']))
    expect(await screen.findByText('Filter deleted')).toBeInTheDocument()
    expect(screen.queryByText('This filter cannot be shown')).toBeNull()
    api.filters = [{ id: 'a', position: 1 }, unreadable('u', 2)]
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.variables.filter((v) => v.op === 'deleteScoutFilter').map((v) => v.variables.action)).toEqual(['DELETE', 'RESTORE']))
  })

  it('a double activation of Delete starts one delete, and the undo toast names no row number', async () => {
    api.filters = [{ id: 'a', position: 1 }, unreadable('u', 2)]
    renderPage()
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Delete filter 2' }))
    await waitFor(() => expect(screen.queryByText('This filter cannot be shown')).toBeNull())
    expect(api.variables.filter((v) => v.op === 'deleteScoutFilter')).toHaveLength(1)
    expect(await screen.findByText('Filter deleted')).toBeInTheDocument()
  })

  it('after the row is deleted, focus goes to the filters heading, not to body', async () => {
    api.filters = [{ id: 'a', position: 1 }, unreadable('u', 2)]
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete filter 2' }))
    await waitFor(() => expect(screen.queryByText('This filter cannot be shown')).toBeNull())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your filters' })).toHaveFocus())
  })

  it('after saving into an empty slot (the slot that was clicked leaves the page), focus goes to the header add button, not to body', async () => {
    desktop = true
    api.filters = [{ id: 'a', position: 1 }]
    const { client } = renderPage()
    await screen.findAllByRole('button', { name: /^Edit filter/ })
    const slots = screen.getAllByRole('button', { name: /^Fill filter/ })
    await userEvent.click(slots[slots.length - 1]) // the last slot: the one that disappears when the saved filter fills a slot
    expect(screen.getByTestId('editor')).toHaveAttribute('data-open', 'true')
    api.filters = [{ id: 'a', position: 1 }, { id: 'n', position: 2, keyword: 'newone' }]
    await act(async () => { await client.invalidateQueries({ queryKey: ['scout-filters'] }) })
    await waitFor(() => expect(rowButtons()).toHaveLength(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add a filter PRO' })).toHaveFocus())
  })

  it('an Undo refused at the cap says so; no toast, request or log holds a part of a filter', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined))
    api.limit = 2
    api.restoreAtCap = true
    api.filters = [{ id: 'a', position: 1 }, unreadable('u', 2)]
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete filter 2' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Could not restore the filter: you already have 2 filters.')).toBeInTheDocument()
    for (const spy of consoleSpies) expect(JSON.stringify(spy.mock.calls)).not.toContain(FICTIONAL_KEYWORD)
    expect(posthogCapture).not.toHaveBeenCalled()
  })
})
