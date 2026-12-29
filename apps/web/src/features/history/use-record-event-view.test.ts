import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLayoutEffect } from 'react'
import { renderHook, act, cleanup } from '@testing-library/react'
import { useConsentGateStore } from '@/lib/state/consent-gate-store'

const request = vi.fn()
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: { request: (...args: unknown[]) => request(...args) } }))

import { useRecordEventView } from './use-record-event-view'

const levels = () => request.mock.calls.map((call) => (call[1] as { level: number }).level)
const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useRecordEventView', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    request.mockReset()
    request.mockResolvedValue({ recordEventView: true })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    useConsentGateStore.getState().reset()
  })

  describe('the consent gate (Story 17.1a AC 10b)', () => {
    it.each(['loading', 'pending'] as const)('sends nothing while the gate is %s and starts the visit when it ends', async (phase) => {
      useConsentGateStore.getState().setPhase(phase)
      renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
      await vi.advanceTimersByTimeAsync(20_000)
      expect(levels()).toEqual([])

      act(() => useConsentGateStore.getState().setPhase('answered'))
      expect(levels()).toEqual([0])
      await vi.advanceTimersByTimeAsync(10_000)
      expect(levels()).toEqual([0, 2])
    })

    it('sends nothing when the gate moves from idle to loading in a layout effect of the same commit (the real first commit with a session)', async () => {
      // The gate reads `idle` at render and only moves in its layout effect: the effect of the hook already captured `enabled: true`.
      renderHook(() => {
        useLayoutEffect(() => useConsentGateStore.getState().setPhase('loading'), [])
        useRecordEventView({ eventId: 'e1', enabled: true })
      })
      await vi.advanceTimersByTimeAsync(20_000)
      expect(levels()).toEqual([])

      act(() => useConsentGateStore.getState().setPhase('answered'))
      expect(levels()).toEqual([0])
    })

    it('does not wait when the status read failed (failed-open)', () => {
      useConsentGateStore.getState().setPhase('failed-open')
      renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
      expect(levels()).toEqual([0])
    })
  })

  it('sends level 0 on open and level 2 at 10 foreground seconds, then nothing more on leaving', async () => {
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    expect(levels()).toEqual([0])
    expect(request.mock.calls[0][1]).toEqual({ eventId: 'e1', level: 0 })

    await vi.advanceTimersByTimeAsync(9_999)
    expect(levels()).toEqual([0])
    await vi.advanceTimersByTimeAsync(1)
    expect(levels()).toEqual([0, 2])

    await vi.advanceTimersByTimeAsync(60_000)
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0, 2])
  })

  it('sends level 1 when the user leaves after at least 5 foreground seconds', async () => {
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(5_000)
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0, 1])
  })

  it('sends nothing further when the user leaves before 5 seconds', async () => {
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(4_999)
    unmount()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(levels()).toEqual([0])
  })

  it('counts foreground time only: a hidden tab does not advance the 10 seconds', async () => {
    renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(6_000)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(levels()).toEqual([0])
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(3_999)
    expect(levels()).toEqual([0])
    await vi.advanceTimersByTimeAsync(1)
    expect(levels()).toEqual([0, 2])
  })

  it('does not count a stay of 4 foreground seconds plus a long hidden time as 5 seconds', async () => {
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(4_000)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(120_000)
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0])
  })

  it('sends level 1 on pagehide after 5 foreground seconds, once', async () => {
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(5_500)
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0, 1])
  })

  it('treats a new event id (Next, Previous) as a new visit and closes the old one', async () => {
    const { rerender } = renderHook(({ id }) => useRecordEventView({ eventId: id, enabled: true }), { initialProps: { id: 'e1' } })
    await vi.advanceTimersByTimeAsync(6_000)
    rerender({ id: 'e2' })
    await vi.advanceTimersByTimeAsync(0)
    expect(request.mock.calls.map((c) => c[1])).toEqual([
      { eventId: 'e1', level: 0 },
      { eventId: 'e2', level: 0 },
      { eventId: 'e1', level: 1 },
    ])
  })

  it('sends nothing when disabled (signed out, or the switch is off or unknown) or before the event is loaded', async () => {
    const { rerender, unmount } = renderHook(({ id, on }) => useRecordEventView({ eventId: id, enabled: on }), {
      initialProps: { id: 'e1', on: false },
    })
    await vi.advanceTimersByTimeAsync(30_000)
    rerender({ id: '', on: true })
    await vi.advanceTimersByTimeAsync(30_000)
    unmount()
    expect(request).not.toHaveBeenCalled()
  })

  it('swallows a failed call: no throw, no retry, and the later level is still attempted', async () => {
    request.mockRejectedValue(new Error('network'))
    const { unmount } = renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(10_000)
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0, 2])
  })

  it('sends level 2 after level 0 has settled', async () => {
    let resolveOpen: (value: unknown) => void = () => undefined
    request.mockReturnValueOnce(new Promise((resolve) => { resolveOpen = resolve }))
    renderHook(() => useRecordEventView({ eventId: 'e1', enabled: true }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(levels()).toEqual([0])
    resolveOpen({ recordEventView: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0, 2])
  })

  it('sends no level when the visit ends because the session ended (enabled goes false), only level 0 stays', async () => {
    const { rerender, unmount } = renderHook(({ on }) => useRecordEventView({ eventId: 'e1', enabled: on }), { initialProps: { on: true } })
    await vi.advanceTimersByTimeAsync(6_000)
    rerender({ on: false })
    await vi.advanceTimersByTimeAsync(30_000)
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0])
  })

  it('drops a further level that was waiting for level 0 when the session ends before it settles', async () => {
    let resolveOpen: (value: unknown) => void = () => undefined
    request.mockReturnValueOnce(new Promise((resolve) => { resolveOpen = resolve }))
    const { rerender } = renderHook(({ on }) => useRecordEventView({ eventId: 'e1', enabled: on }), { initialProps: { on: true } })
    await vi.advanceTimersByTimeAsync(10_000)
    rerender({ on: false })
    resolveOpen({ recordEventView: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(levels()).toEqual([0])
  })
})
