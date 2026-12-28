import { create } from 'zustand'

/**
 * Story 17.1a (AC 9): where the consent gate is. `idle`: signed out or an exempt path (nothing to wait for). `loading`: the status is being
 * read. `pending`: the screen is shown. `answered`: the account has accepted. `failed-open`: the status could not be read, the app is not blocked.
 */
export type ConsentGatePhase = 'idle' | 'loading' | 'pending' | 'answered' | 'failed-open'

export interface ConsentGateState {
  phase: ConsentGatePhase
}

export interface ConsentGateActions {
  setPhase: (phase: ConsentGatePhase) => void
  /** A sign-out: back to `idle`. */
  reset: () => void
}

export const useConsentGateStore = create<ConsentGateState & ConsentGateActions>()((set) => ({
  phase: 'idle',
  setPhase: (phase) => set((state) => (state.phase === phase ? state : { phase })),
  reset: () => set({ phase: 'idle' }),
}))

/** The three side effects of AC 10 wait while the gate is `loading` or `pending`. */
export function isConsentWaiting(phase: ConsentGatePhase): boolean {
  return phase === 'loading' || phase === 'pending'
}

/**
 * Resolves `true` once the gate is not waiting (`idle`, `answered` or `failed-open`). Resolves `false` when the gate goes back to `idle`
 * while the screen was up (a sign-out) so the caller knows the user did not get through.
 */
export function waitUntilConsentSettled(): Promise<boolean> {
  const current = useConsentGateStore.getState().phase
  if (!isConsentWaiting(current)) return Promise.resolve(true)
  return new Promise<boolean>((resolve) => {
    const unsubscribe = useConsentGateStore.subscribe((state) => {
      if (isConsentWaiting(state.phase)) return
      unsubscribe()
      resolve(state.phase !== 'idle')
    })
  })
}
