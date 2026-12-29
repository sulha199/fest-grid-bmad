'use client'

import { useEffect, useRef, useState } from 'react'
import { graphqlClient } from '@/lib/graphql-client'
import { RecordEventViewDocument } from '@/generated/graphql'
import { isConsentWaiting, useConsentGateStore } from '@/lib/state/consent-gate-store'

/** Foreground seconds that raise the read level (AD-68 rule 3): level 1 at 5 s, level 2 at 10 s. Only the level is sent, never the time. */
export const LEVEL_1_FOREGROUND_MS = 5_000
export const LEVEL_2_FOREGROUND_MS = 10_000

export interface UseRecordEventViewOptions {
  /** The event on the page; empty until the page has loaded it. */
  eventId: string
  /** Signed in and the keep switch is on. False sends nothing (the server also refuses when the switch is off). */
  enabled: boolean
}

function sendLevel(eventId: string, level: 0 | 1 | 2): Promise<unknown> {
  // Fire and forget: a failed record is never shown (no toast) and never retried.
  return graphqlClient.request(RecordEventViewDocument, { eventId, level }).catch(() => undefined)
}

/**
 * Story 15.3 (AC 12, 13): records that the user opened an event. Level 0 on open (any route: a list, Next or Previous, a direct link),
 * then at most one further call: level 2 once the page has been in the foreground for 10 seconds, or level 1 when the user leaves
 * after at least 5 foreground seconds. A hidden tab does not count. Each event id is its own visit (Next and Previous restart it).
 */
export function useRecordEventView({ eventId, enabled: enabledOption }: UseRecordEventViewOptions): void {
  // Story 17.1a (AC 10b): nothing is sent while the consent gate reads the status (`loading`) or shows the screen (`pending`); the visit starts
  // when it ends. A failed status read (`failed-open`) never waits.
  const consentWaiting = useConsentGateStore((state) => isConsentWaiting(state.phase))
  const enabled = enabledOption && !consentWaiting
  // Raised when the gate ends after this effect found it waiting at the moment it ran.
  const [gateEnded, setGateEnded] = useState(0)
  // The latest `enabled`, read when the visit ends: when the visit ends because the session ended (or the switch went off) `enabled` is
  // already false, and a level sent then would be unauthenticated (a "Session expired" toast and a second sign-out) or refused.
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  useEffect(() => {
    if (!enabled || !eventId) return
    // The `enabled` above was captured at render, when the gate can still read `idle` (the gate moves it in a layout effect of the same commit,
    // and React runs this effect with the captured value before the re-render). Read the store itself: the answer of the moment.
    if (isConsentWaiting(useConsentGateStore.getState().phase)) {
      // Start the visit when the gate ends, even if no render saw the change in between.
      const unsubscribe = useConsentGateStore.subscribe((state) => {
        if (isConsentWaiting(state.phase)) return
        unsubscribe()
        setGateEnded((n) => n + 1)
      })
      return unsubscribe
    }

    let foregroundMs = 0
    let visibleSince: number | null = document.visibilityState === 'hidden' ? null : Date.now()
    let furtherSent = false
    let left = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const opened = sendLevel(eventId, 0)
    const sendFurther = (level: 1 | 2) => {
      if (furtherSent) return
      furtherSent = true
      // After level 0 has settled, so the row exists when the level arrives.
      void opened.then(() => {
        if (enabledRef.current) void sendLevel(eventId, level)
      })
    }
    const elapsed = () => foregroundMs + (visibleSince === null ? 0 : Date.now() - visibleSince)
    const clearTimer = () => {
      if (timer !== null) clearTimeout(timer)
      timer = null
    }
    const arm = () => {
      clearTimer()
      if (furtherSent || visibleSince === null) return
      timer = setTimeout(() => {
        timer = null
        sendFurther(2)
      }, Math.max(0, LEVEL_2_FOREGROUND_MS - elapsed()))
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (visibleSince !== null) foregroundMs += Date.now() - visibleSince
        visibleSince = null
        clearTimer()
      } else if (visibleSince === null) {
        visibleSince = Date.now()
        arm()
      }
    }
    const leave = () => {
      if (left) return
      left = true
      clearTimer()
      if (!furtherSent && enabledRef.current && elapsed() >= LEVEL_1_FOREGROUND_MS) sendFurther(1)
    }

    arm()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [eventId, enabled, gateEnded])
}
