import '@testing-library/jest-dom/vitest'
import React from 'react'
import { renderHook, act, waitFor, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import type { ScoutFilter } from '@festgrid/shared-types'
import { useScoutBell } from './use-scout-bell'
import { makeProviders, makeServer, newApi, filterItem, type FakeApi } from '@/app/[locale]/scout/scout-test-support'

// Story 16.11, review of part B: the popup's state while it closes, the focus getter, and the cache after a save. Fictional data only.
const auth = vi.hoisted(() => ({ userId: 'user-1' }))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: auth.userId } }, isLoading: false }) }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})

let api: FakeApi
const server = makeServer(() => api)
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())
beforeEach(() => {
  api = newApi()
  auth.userId = 'user-1'
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  document.body.innerHTML = ''
  delete (Element.prototype as { checkVisibility?: unknown }).checkVisibility
})

const asFilter = (id: string, requested: boolean) => ({ ...filterItem({ id, position: 1, keyword: 'jazz', notificationRequested: requested }) }) as unknown as ScoutFilter
const press = (result: { current: ReturnType<typeof useScoutBell> }, filter: ScoutFilter, surface: 'scout_filter_row' | 'scout_filter_editor') => {
  const button = document.createElement('button')
  document.body.appendChild(button)
  act(() => result.current.bellFor(filter, 1, surface).onPress({ currentTarget: button } as never))
}

describe('useScoutBell: while the popup closes', () => {
  it('the switch and the surface keep showing the filter and the place it was opened for', () => {
    const filter = asFilter('a', true)
    const { Providers } = makeProviders()
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    expect(result.current.interest.interested).toBe(false)
    press(result, filter, 'scout_filter_editor')
    expect(result.current.interest.interested).toBe(true)
    expect(result.current.surface).toBe('scout_filter_editor')
    act(() => result.current.setOpen(false))
    expect(result.current.open).toBeNull()
    // The closing frames: not flipped to off, not the row's surface.
    expect(result.current.interest.interested).toBe(true)
    expect(result.current.surface).toBe('scout_filter_editor')
  })
})

describe('useScoutBell: where focus returns', () => {
  const addBell = (id: string, inSheet: boolean, hiddenByCss = false) => {
    const host = document.createElement('div')
    if (inSheet) host.setAttribute('data-sheet-header', '')
    const bell = document.createElement('button')
    bell.dataset.scoutBellId = id
    if (hiddenByCss) bell.style.display = 'none'
    host.appendChild(bell)
    document.body.appendChild(host)
    return bell
  }

  it('is the bell of that filter when one is shown; a bell hidden by CSS is skipped', () => {
    Element.prototype.checkVisibility = function (this: HTMLElement) {
      return this.style.display !== 'none'
    }
    addBell('a', false, true)
    const shown = addBell('a', false)
    const filter = asFilter('a', false)
    const { Providers } = makeProviders()
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    expect(result.current.restoreFocusTo.current).toBe(shown)
  })

  it('asks checkVisibility to count CSS visibility, so a closing sheet\'s bell (visibility: hidden) is skipped', () => {
    const seen: unknown[] = []
    Element.prototype.checkVisibility = function (this: HTMLElement, options?: unknown) {
      seen.push(options)
      return !(options && (options as { checkVisibilityCSS?: boolean }).checkVisibilityCSS && this.style.visibility === 'hidden')
    }
    const hidden = addBell('a', false)
    hidden.style.visibility = 'hidden'
    const shown = addBell('a', false)
    const filter = asFilter('a', false)
    const { Providers } = makeProviders()
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    expect(result.current.restoreFocusTo.current).toBe(shown)
    expect(seen.every((o) => (o as { checkVisibilityCSS?: boolean })?.checkVisibilityCSS === true)).toBe(true)
  })

  it('without checkVisibility a bell hidden by CSS (itself or an ancestor, display or visibility) is skipped', () => {
    expect(Element.prototype.checkVisibility).toBeUndefined()
    const selfNone = addBell('a', false, true)
    const ancestorNone = addBell('a', false)
    ;(ancestorNone.parentElement as HTMLElement).style.display = 'none'
    const invisible = addBell('a', false)
    invisible.style.visibility = 'hidden'
    const shown = addBell('a', false)
    expect([selfNone, ancestorNone, invisible]).not.toContain(shown)
    const filter = asFilter('a', false)
    const { Providers } = makeProviders()
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    expect(result.current.restoreFocusTo.current).toBe(shown)
  })

  it('falls back to the page place when the filter has no bell that can take focus', () => {
    const fallback = document.createElement('h1')
    document.body.appendChild(fallback)
    const filter = asFilter('a', false)
    const { Providers } = makeProviders()
    const { result } = renderHook(() => useScoutBell([filter], () => fallback), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    expect(result.current.restoreFocusTo.current).toBe(fallback)
  })
})

describe('useScoutBell: the cache after a save', () => {
  it('a save whose list is not in the cache reads the list again', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const filter = asFilter('a', false)
    const { Providers, client } = makeProviders()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    await act(async () => {
      await result.current.interest.set(true)
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['scout-filters'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feature-interests'] })
  })

  it('a session that changes during the save writes nothing and refreshes the new user\'s two lists', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    let release: () => void = () => undefined
    api.bellGate = new Promise<void>((resolve) => (release = resolve))
    const filter = asFilter('a', false)
    const { Providers, client } = makeProviders()
    client.setQueryData(['scout-filters'], { myScoutFilters: { items: [filter], limit: 3 } })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result, rerender } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    let saved: Promise<string> | undefined
    act(() => {
      saved = result.current.interest.set(true)
    })
    auth.userId = 'user-2'
    rerender()
    release()
    await act(async () => {
      expect(await saved).toBe('UNCHANGED')
    })
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['scout-filters'] }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feature-interests'] })
    expect((client.getQueryData(['scout-filters']) as { myScoutFilters: { items: Array<{ notificationRequested: boolean }> } }).myScoutFilters.items[0].notificationRequested).toBe(false)
  })

  it('a save always reads the filters again after the targeted write (a change from another tab is not lost)', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    const filter = asFilter('a', false)
    const { Providers, client } = makeProviders()
    client.setQueryData(['scout-filters'], { myScoutFilters: { items: [filter], limit: 3 } })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    await act(async () => {
      await result.current.interest.set(true)
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['scout-filters'] })
  })
})

describe('useScoutBell: a filter that leaves the list', () => {
  it('closes the popup open for it', () => {
    const filter = asFilter('a', true)
    const { Providers } = makeProviders()
    const { result, rerender } = renderHook(({ list }) => useScoutBell(list), { wrapper: Providers, initialProps: { list: [filter] } })
    press(result, filter, 'scout_filter_row')
    expect(result.current.open).not.toBeNull()
    rerender({ list: [] })
    expect(result.current.open).toBeNull()
  })

  it('leaves the popup alone while its filter is still there', () => {
    const filter = asFilter('a', true)
    const other = asFilter('b', false)
    const { Providers } = makeProviders()
    const { result, rerender } = renderHook(({ list }) => useScoutBell(list), { wrapper: Providers, initialProps: { list: [filter, other] } })
    press(result, filter, 'scout_filter_row')
    rerender({ list: [filter] })
    expect(result.current.open).not.toBeNull()
  })
})

describe('useScoutBell: saves that overlap their surroundings (third review)', () => {
  it('a filter that left the cached list while the save ran: nothing is written and no change is reported', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }]
    let release: () => void = () => undefined
    api.bellGate = new Promise<void>((resolve) => (release = resolve))
    const filter = asFilter('a', false)
    const { Providers, client } = makeProviders()
    client.setQueryData(['scout-filters'], { myScoutFilters: { items: [filter], limit: 3 } })
    client.setQueryData(['feature-interests'], { myFeatureInterests: [] })
    const { result } = renderHook(() => useScoutBell([filter]), { wrapper: Providers })
    press(result, filter, 'scout_filter_row')
    let saved: Promise<string> | undefined
    act(() => {
      saved = result.current.interest.set(true)
    })
    client.setQueryData(['scout-filters'], { myScoutFilters: { items: [], limit: 3 } })
    release()
    await act(async () => {
      expect(await saved).toBe('UNCHANGED')
    })
    expect((client.getQueryData(['feature-interests']) as { myFeatureInterests: string[] }).myFeatureInterests).toEqual([])
  })

  it('a refetch started by the first save cannot overwrite the second save', async () => {
    api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'rock' }]
    const a = asFilter('a', false)
    const b = asFilter('b', false)
    const { Providers, client } = makeProviders()
    client.setQueryData(['scout-filters'], { myScoutFilters: { items: [a, b], limit: 3 } })
    let resolveStale: (value: unknown) => void = () => undefined
    const { result } = renderHook(() => useScoutBell([a, b]), { wrapper: Providers })
    press(result, a, 'scout_filter_row')
    await act(async () => {
      await result.current.interest.set(true)
    })
    // The read after the first save is still running and holds the state from before the second write.
    const stale = client
      .fetchQuery({ queryKey: ['scout-filters'], queryFn: () => new Promise((resolve) => (resolveStale = resolve)), staleTime: 0 })
      .catch(() => undefined)
    press(result, b, 'scout_filter_row')
    await act(async () => {
      await result.current.interest.set(true)
    })
    await act(async () => {
      resolveStale({ myScoutFilters: { items: [{ ...a, notificationRequested: true }, b], limit: 3 } })
      await stale
    })
    const items = (client.getQueryData(['scout-filters']) as { myScoutFilters: { items: Array<{ id: string; notificationRequested: boolean }> } }).myScoutFilters.items
    expect(items.find((item) => item.id === 'b')?.notificationRequested).toBe(true)
  })
})
