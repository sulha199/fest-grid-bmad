import { describe, it, expect, beforeEach } from 'vitest'
import { useConsentGateStore, isConsentWaiting, waitUntilConsentSettled } from './consent-gate-store'

describe('consent gate store (Story 17.1a AC 9, 10)', () => {
  beforeEach(() => useConsentGateStore.getState().reset())

  it('starts idle and moves through every phase', () => {
    expect(useConsentGateStore.getState().phase).toBe('idle')
    for (const phase of ['loading', 'pending', 'answered', 'failed-open'] as const) {
      useConsentGateStore.getState().setPhase(phase)
      expect(useConsentGateStore.getState().phase).toBe(phase)
    }
  })

  it('a reset (sign-out) returns to idle', () => {
    useConsentGateStore.getState().setPhase('pending')
    useConsentGateStore.getState().reset()
    expect(useConsentGateStore.getState().phase).toBe('idle')
  })

  it('only loading and pending wait', () => {
    expect(['idle', 'loading', 'pending', 'answered', 'failed-open'].map((p) => isConsentWaiting(p as never))).toEqual([false, true, true, false, false])
  })

  it('resolves at once when the gate is not waiting', async () => {
    for (const phase of ['idle', 'answered', 'failed-open'] as const) {
      useConsentGateStore.getState().setPhase(phase)
      await expect(waitUntilConsentSettled()).resolves.toBe(true)
    }
  })

  it('waits while pending and resolves true when answered', async () => {
    useConsentGateStore.getState().setPhase('pending')
    let done: boolean | null = null
    const p = waitUntilConsentSettled().then((v) => (done = v))
    await Promise.resolve()
    expect(done).toBeNull()
    useConsentGateStore.getState().setPhase('loading')
    useConsentGateStore.getState().setPhase('answered')
    await p
    expect(done).toBe(true)
  })

  it('resolves true on failed-open and false on a sign-out', async () => {
    useConsentGateStore.getState().setPhase('loading')
    const open = waitUntilConsentSettled()
    useConsentGateStore.getState().setPhase('failed-open')
    await expect(open).resolves.toBe(true)

    useConsentGateStore.getState().setPhase('pending')
    const out = waitUntilConsentSettled()
    useConsentGateStore.getState().reset()
    await expect(out).resolves.toBe(false)
  })

  it('resolves true when the gate only goes idle (an exempt page of a signed-in user), false only for a real sign-out (reset)', async () => {
    useConsentGateStore.getState().setPhase('loading')
    const exempt = waitUntilConsentSettled()
    useConsentGateStore.getState().setPhase('idle')
    await expect(exempt).resolves.toBe(true)

    useConsentGateStore.getState().setPhase('pending')
    const out = waitUntilConsentSettled()
    useConsentGateStore.getState().reset()
    await expect(out).resolves.toBe(false)

    // A sign-out that happened before the wait started does not poison a later wait.
    useConsentGateStore.getState().setPhase('loading')
    const later = waitUntilConsentSettled()
    useConsentGateStore.getState().setPhase('answered')
    await expect(later).resolves.toBe(true)
  })
})
