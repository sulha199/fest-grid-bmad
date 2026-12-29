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
  /** True once the gate has seen the current session (set in the same commit that moves the phase off `idle`); false after `reset()`. */
  sessionSeen: boolean
}

export interface ConsentGateActions {
  setPhase: (phase: ConsentGatePhase) => void
  /** The gate's own write: the phase and whether it has seen a session, in one update, so no waiter sees one without the other. */
  assertGate: (phase: ConsentGatePhase, sessionSeen: boolean) => void
  /** A real sign-out (or another account taking over the tab): back to `idle`, and waiters are told the user did not get through. */
  reset: () => void
}

export const useConsentGateStore = create<ConsentGateState & ConsentGateActions>()((set) => ({
  phase: 'idle',
  signOuts: 0,
  sessionSeen: false,
  assertGate: (phase, sessionSeen) => set((state) => (state.phase === phase && state.sessionSeen === sessionSeen ? state : { phase, sessionSeen })),
  setPhase: (phase) => set((state) => (state.phase === phase ? state : { phase })),
  reset: () => set((state) => ({ phase: 'idle', sessionSeen: false, signOuts: state.signOuts + 1 })),
}))

/** The three side effects of AC 10 wait while the gate is `loading` or `pending`. */
export function isConsentWaiting(phase: ConsentGatePhase): boolean {
  return phase === 'loading' || phase === 'pending'
}

/** Longest a caller that just signed in waits for the gate to see the new session; only a backstop for a session that never arrives. */
const SESSION_SEEN_BACKSTOP_MS = 10_000

export interface WaitUntilConsentSettledOptions {
  /**
   * For a caller that has just signed in: the gate reads `idle` until it has seen the new session, which would look like "nothing to wait for".
   * With this set, the wait does not end while the gate has not seen a session (`sessionSeen`), so the answer never depends on how quickly
   * React committed the session. Resolves `true` after the backstop if no session ever arrives (nothing can be blocking then).
   */
  afterSignIn?: boolean
}

/**
 * Resolves once the gate is not waiting (`idle`, `answered` or `failed-open`). `true`: the user is through, or the gate is idle on an exempt page
 * (nothing is shown there, so nothing to wait for). `false`: only a real sign-out (`reset()`) happened while waiting, so the caller knows the
 * user did not get through.
 */
export function waitUntilConsentSettled(options: WaitUntilConsentSettledOptions = {}): Promise<boolean> {
  const start = useConsentGateStore.getState()
  const done = (state: ConsentGateState) => !isConsentWaiting(state.phase) && (!options.afterSignIn || state.sessionSeen)
  if (done(start)) return Promise.resolve(true)
  const signOutsAtStart = start.signOuts
  return new Promise<boolean>((resolve) => {
    let backstop: ReturnType<typeof setTimeout> | null = null
    const finish = (value: boolean) => {
      unsubscribe()
      if (backstop !== null) clearTimeout(backstop)
      resolve(value)
    }
    const unsubscribe = useConsentGateStore.subscribe((state) => {
      // A real sign-out while waiting (`reset()` always lands on `idle`): the caller did not get through.
      if (state.signOuts !== signOutsAtStart) return finish(false)
      if (done(state)) finish(true)
    })
    if (options.afterSignIn) backstop = setTimeout(() => finish(true), SESSION_SEEN_BACKSTOP_MS)
  })
}
