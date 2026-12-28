import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { delay, graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import enMessages from '../../../locales/en.json'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { selectShownIds, useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { NOT_INTERESTED_TOAST_MS, useNotInterested } from './use-not-interested'

// Story 15.8 AC 14, 20: the one flow of Not interested (card menu and detail menu).
const toastSeq = vi.hoisted(() => ({ n: 0 }))
const toastMock = vi.hoisted(() => Object.assign(vi.fn(() => `toast-${++toastSeq.n}`), { error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast: toastMock }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})

const calls: Array<{ value: boolean; at: number }> = []
const api = { saveDelayMs: 0, answer: true as boolean, fail: false }
const server = setupServer(
  graphql.mutation('setNotInterested', async ({ variables }) => {
    if (variables.value === true && api.saveDelayMs) await delay(api.saveDelayMs)
    calls.push({ value: variables.value, at: Date.now() })
    if (api.fail) return HttpResponse.json({ errors: [{ message: 'no' }], data: null })
    return HttpResponse.json({ data: { setNotInterested: api.answer } })
  }),
)
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const shown = () => selectShownIds(useDiscoveryListStore.getState(), DiscoveryList.Anytime, 'u1')

beforeEach(() => {
  calls.length = 0
  Object.assign(api, { saveDelayMs: 0, answer: true, fail: false })
  toastMock.mockClear()
  toastSeq.n = 0
  toastMock.error.mockClear()
  toastMock.dismiss.mockClear()
  useDiscoveryListStore.getState().clear()
  useDiscoveryListStore.getState().pin(
    DiscoveryList.Anytime,
    { ids: ['a', 'b', 'c'], source: DiscoverySource.Own, generatedAt: null },
    { viewer: 'u1', day: '2026-12-27' },
  )
})
afterEach(cleanup)

describe('useNotInterested (Story 15.8)', () => {
  it('dismisses at once, shows the Undo toast for at least 5 s and sends value true', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    let stored: Promise<boolean>
    act(() => { stored = result.current.markNotInterested('b') })
    expect(shown()).toEqual(['a', 'c'])
    expect(toastMock).toHaveBeenCalledWith('Hidden from Discovery', expect.objectContaining({ duration: NOT_INTERESTED_TOAST_MS, action: expect.objectContaining({ label: 'Undo' }) }))
    expect(NOT_INTERESTED_TOAST_MS).toBeGreaterThanOrEqual(5000)
    await expect(stored!).resolves.toBe(true)
    expect(calls).toEqual([expect.objectContaining({ value: true })])
    expect(toastMock.error).not.toHaveBeenCalled()
  })

  it('an error or the answer false returns the card, takes the Undo toast down and shows the error toast', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    api.answer = false
    await act(async () => { await expect(result.current.markNotInterested('b')).resolves.toBe(false) })
    expect(shown()).toEqual(['a', 'b', 'c'])
    expect(toastMock.dismiss).toHaveBeenCalledWith('toast-1')
    expect(toastMock.error).toHaveBeenCalledWith('Could not save. The event is back.')
    api.answer = true
    api.fail = true
    await act(async () => { await expect(result.current.markNotInterested('c')).resolves.toBe(false) })
    expect(shown()).toEqual(['a', 'b', 'c'])
    expect(toastMock.error).toHaveBeenCalledTimes(2)
  })

  it('Undo pressed while the save is in flight waits for it (value true first, then false) and then restores the card', async () => {
    api.saveDelayMs = 80
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    act(() => { void result.current.markNotInterested('b') })
    const undo = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    act(() => undo.onClick())
    expect(shown()).toEqual(['a', 'c']) // still hidden until the Undo is stored
    await waitFor(() => expect(shown()).toEqual(['a', 'b', 'c']))
    expect(calls.map((c) => c.value)).toEqual([true, false])
  })

  it('a failed Undo keeps the card hidden and shows the error toast', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => { await result.current.markNotInterested('b') })
    api.fail = true
    const undo = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    act(() => undo.onClick())
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Could not undo. Try again.'))
    expect(shown()).toEqual(['a', 'c'])
  })

  it('a failed save after the visit ended (a sign-out emptied the store) leaves the empty store alone and shows no error toast', async () => {
    api.saveDelayMs = 40
    api.answer = false
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    let stored: Promise<boolean>
    act(() => { stored = result.current.markNotInterested('b') })
    act(() => useDiscoveryListStore.getState().clear())
    await act(async () => { await stored })
    expect(useDiscoveryListStore.getState().dismissedIds).toEqual([]) // the new visit stays as the clear left it
    expect(toastMock.error).not.toHaveBeenCalled() // review 2026-12-27: the error belongs to the old visit
  })

  it('a double activation runs one save and one toast, and both calls get the first answer', async () => {
    api.saveDelayMs = 40
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    let first: Promise<boolean>
    let second: Promise<boolean>
    act(() => {
      first = result.current.markNotInterested('b')
      second = result.current.markNotInterested('b')
    })
    expect(second!).toBe(first!)
    await act(async () => { await first })
    expect(toastMock).toHaveBeenCalledTimes(1)
    expect(calls).toHaveLength(1)
    // Once answered, the same event can be marked again (after an Undo, say).
    await act(async () => { await result.current.markNotInterested('b') })
    expect(calls).toHaveLength(2)
  })

  it('two quick dismissals of different cards: two toasts, two saves, and Undo of the first brings back only the first', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => {
      await Promise.all([result.current.markNotInterested('a'), result.current.markNotInterested('b')])
    })
    expect(shown()).toEqual(['c'])
    expect(toastMock).toHaveBeenCalledTimes(2)
    expect(calls.map((c) => c.value)).toEqual([true, true])
    const undoFirst = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    act(() => undoFirst.onClick())
    await waitFor(() => expect(shown()).toEqual(['a', 'c']))
  })

  it('takes the Undo toast down when the visit ends (sign-out, account switch, reset) and sends nothing for a click already on its way', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => { await result.current.markNotInterested('b') })
    const undo = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    calls.length = 0
    act(() => useDiscoveryListStore.getState().clear())
    expect(toastMock.dismiss).toHaveBeenCalledWith('toast-1')
    // The same user signs back in: the viewer key is the same, the visit is not.
    act(() => useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a', 'b', 'c'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: '2026-12-27' }))
    await act(async () => { undo.onClick() })
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(calls).toEqual([]) // no setNotInterested(id, false) as the new session
    expect(shown()).toEqual(['a', 'b', 'c'])
    expect(toastMock.error).not.toHaveBeenCalled()
  })

  it('dismisses the toast of the dismissal that failed, not another one', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => { await result.current.markNotInterested('a') }) // toast-1, stored
    api.answer = false
    await act(async () => { await result.current.markNotInterested('b') }) // toast-2, refused
    expect(toastMock.dismiss).toHaveBeenCalledTimes(1)
    expect(toastMock.dismiss).toHaveBeenCalledWith('toast-2')
  })

  it('a toast that closes by itself or by the user is forgotten, so a later visit end does not dismiss it again', async () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => { await result.current.markNotInterested('a') }) // toast-1
    await act(async () => { await result.current.markNotInterested('b') }) // toast-2
    const options = (n: number) => (toastMock.mock.calls[n] as unknown as [string, { onDismiss: () => void; onAutoClose: () => void }])[1]
    options(0).onAutoClose()
    options(1).onDismiss()
    toastMock.dismiss.mockClear()
    act(() => useDiscoveryListStore.getState().clear())
    expect(toastMock.dismiss).not.toHaveBeenCalled()
  })

  it('a save queued behind a slower call of the same event is not sent once the visit ended (another account signed in)', async () => {
    api.saveDelayMs = 60
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    act(() => { void result.current.markNotInterested('b') })
    await new Promise((resolve) => setTimeout(resolve, 10)) // the save is in flight
    const undo = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    act(() => undo.onClick()) // the Undo waits behind it (generation checked now: still the same visit)
    act(() => useDiscoveryListStore.getState().clear())
    act(() => useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a', 'b', 'c'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u2', day: '2026-12-27' }))
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(calls.map((c) => c.value)).toEqual([true]) // only the first save, sent before the switch; never the Undo as the new session
  })

  it('hands the caller the test id of its own toast, so focus can find that toast\'s action', () => {
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    const ids: string[] = []
    act(() => { void result.current.markNotInterested('a', (id) => ids.push(id)) })
    act(() => { void result.current.markNotInterested('b', (id) => ids.push(id)) })
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    expect(toastMock).toHaveBeenNthCalledWith(1, expect.any(String), expect.objectContaining({ testId: ids[0] }))
    expect(ids.join('')).not.toMatch(/[ab]$/) // a counter, never an event id
  })

  it('two hook instances (the list page and the modal over it) share one save and one toast for the same event', async () => {
    api.saveDelayMs = 40
    const first = renderHook(() => useNotInterested(), { wrapper })
    const second = renderHook(() => useNotInterested(), { wrapper })
    let one!: Promise<boolean>
    let two!: Promise<boolean>
    act(() => {
      one = first.result.current.markNotInterested('b')
      two = second.result.current.markNotInterested('b')
    })
    await act(async () => { await Promise.all([one, two]) })
    expect(toastMock).toHaveBeenCalledTimes(1)
    expect(calls.filter((c) => c.value === true)).toHaveLength(1)
  })

  it('after a clear() (reset, switch) the same event is dismissed again with its own toast and save, not the old in-flight promise', async () => {
    api.saveDelayMs = 40
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    act(() => { void result.current.markNotInterested('b') })
    act(() => useDiscoveryListStore.getState().clear())
    act(() => useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a', 'b', 'c'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: '2026-12-27' }))
    await act(async () => { await result.current.markNotInterested('b') })
    expect(toastMock).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual(['a', 'c'])
    expect(calls.filter((c) => c.value === true).length).toBeGreaterThanOrEqual(1)
  })

  it('a keyboard Undo (focus on the toast button) hands focus to the restored card link, not body', async () => {
    document.body.innerHTML = '<h1>Discover</h1><div data-discovery-card><a href="#" data-event-card-link>a</a></div><div data-discovery-card><a href="#" data-event-card-link>b</a></div><div data-discovery-card><a href="#" data-event-card-link>c</a></div><li data-sonner-toast><button data-button id="undo">Urungkan</button></li>'
    useDiscoveryListStore.getState().setCurrentList(DiscoveryList.Anytime)
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    await act(async () => { await result.current.markNotInterested('b') })
    const undo = (toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action
    document.getElementById('undo')!.focus()
    await act(async () => { undo.onClick() })
    document.querySelector('[data-sonner-toast]')!.remove() // the toast unmounts with the activated button
    await waitFor(() => expect(document.activeElement).toBe(document.querySelectorAll('[data-event-card-link]')[1]))
    document.body.innerHTML = ''
  })
})
