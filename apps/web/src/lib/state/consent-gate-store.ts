import { create } from 'zustand'

/**
 * Story 17.1a (AC 9): where the consent gate is. `idle`: signed out or an exempt path (nothing to wait for). `loading`: the status is being
 * read. `pending`: the screen is shown. `answered`: the account has accepted. `failed-open`: the status could not be read, the app is not blocked.
 */
export type ConsentGatePhase = 'idle' | 'loading' | 'pending' | 'answered' | 'failed-open'

export interface ConsentGateState {
  phase: ConsentGatePhase
  /** Counts the real sign-outs (`reset()`), so a waiter can tell "the user signed out" from "the gate went idle on an exempt page". */
  signOuts: number
}

export interface ConsentGateActions {
  setPhase: (phase: ConsentGatePhase) => void
  /** A real sign-out (or another account taking over the tab): back to `idle`, and waiters are told the user did not get through. */
  reset: () => void
}

export const useConsentGateStore = create<ConsentGateState & ConsentGateActions>()((set) => ({
  phase: 'idle',
  signOuts: 0,
  setPhase: (phase) => set((state) => (state.phase === phase ? state : { phase })),
  reset: () => set((state) => ({ phase: 'idle', signOuts: state.signOuts + 1 })),
}))

/** The three side effects of AC 10 wait while the gate is `loading` or `pending`. */
export function isConsentWaiting(phase: ConsentGatePhase): boolean {
  return phase === 'loading' || phase === 'pending'
}

/**
 * Resolves once the gate is not waiting (`idle`, `answered` or `failed-open`). `true`: the user is through, or the gate is idle on an exempt page
 * (nothing is shown there, so nothing to wait for). `false`: only a real sign-out (`reset()`) happened while waiting, so the caller knows the
 * user did not get through.
 */
export function waitUntilConsentSettled(): Promise<boolean> {
  const start = useConsentGateStore.getState()
  if (!isConsentWaiting(start.phase)) return Promise.resolve(true)
  const signOutsAtStart = start.signOuts
  return new Promise<boolean>((resolve) => {
    const unsubscribe = useConsentGateStore.subscribe((state) => {
      if (isConsentWaiting(state.phase)) return
      unsubscribe()
      resolve(state.signOuts === signOutsAtStart)
    })
  })
}
