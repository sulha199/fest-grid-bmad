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
const toastMock = vi.hoisted(() => Object.assign(vi.fn(() => 'toast-1'), { error: vi.fn(), dismiss: vi.fn() }))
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

  it('a failed save after the visit ended (a sign-out emptied the store) leaves the empty store alone', async () => {
    api.saveDelayMs = 40
    api.answer = false
    const { result } = renderHook(() => useNotInterested(), { wrapper })
    let stored: Promise<boolean>
    act(() => { stored = result.current.markNotInterested('b') })
    act(() => useDiscoveryListStore.getState().clear())
    await act(async () => { await stored })
    expect(useDiscoveryListStore.getState().dismissedIds).toEqual([]) // the new visit stays as the clear left it
    expect(toastMock.error).toHaveBeenCalled()
  })
})
