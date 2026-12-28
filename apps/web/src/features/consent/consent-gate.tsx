'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import { usePathname } from '@/i18n/navigation'
import { useAuthSession } from '@/components/providers/auth-session-provider'
import { useConsentGateStore, type ConsentGatePhase } from '@/lib/state/consent-gate-store'
import { isConsentExemptPath } from './is-consent-exempt-path'
import { useConsentStatus } from './use-consent-status'
import { ConsentScreen } from './consent-screen'

// `useLayoutEffect` warns on the server in older React; the gate only needs it in the browser.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** After the screen is answered focus goes to the page's `main` landmark, never `body` by accident. */
function focusPageStart(): void {
  const target = document.querySelector<HTMLElement>('main') ?? document.documentElement
  if (!target.hasAttribute('tabindex')) {
    // Programmatic focus only: the attribute goes again on blur, so `main` does not stay a tab stop or a click target.
    target.setAttribute('tabindex', '-1')
    target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true })
  }
  target.focus({ preventScroll: true })
}

/**
 * Story 17.1a (AC 1, 2, 8, 9): decides the gate phase and draws the consent screen or nothing. Renders no wrapper around the page. The API
 * decides (`myConsentStatus.termsAccepted`); the web never stores "accepted" itself. Mounted inside `AuthSessionProvider` and
 * `LoginPromptProvider`, so it sees the session, the query client, the locale and the theme.
 */
export function ConsentGate() {
  const { session } = useAuthSession()
  const pathname = usePathname()
  const exempt = isConsentExemptPath(pathname)
  const signedIn = !!session
  const query = useConsentStatus(signedIn && !exempt)
  const setPhase = useConsentGateStore((state) => state.setPhase)
  const resetGate = useConsentGateStore((state) => state.reset)

  const data = query.data?.myConsentStatus
  let phase: ConsentGatePhase
  if (!signedIn || exempt) phase = 'idle'
  else if (data) phase = data.termsAccepted ? 'answered' : 'pending'
  else if (query.status === 'error') phase = 'failed-open'
  else phase = 'loading'

  // A layout effect: it runs before the passive effects of the three consumers, so a signed-in user never gets a record first.
  useBrowserLayoutEffect(() => {
    // A visitor with no session is a sign-out for the waiters (they get `false`); an exempt page of a signed-in user is only `idle`.
    if (signedIn) setPhase(phase)
    else resetGate()
  }, [phase, signedIn, setPhase, resetGate])

  const previous = useRef<ConsentGatePhase>(phase)
  useEffect(() => {
    if (previous.current === 'pending' && phase === 'answered') focusPageStart()
    previous.current = phase
  }, [phase])

  if (phase !== 'pending' || !data) return null
  return <ConsentScreen legalVersion={data.legalVersion} personalizationConsented={data.personalizationConsented} />
}
