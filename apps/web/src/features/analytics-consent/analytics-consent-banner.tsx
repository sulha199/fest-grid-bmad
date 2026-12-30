'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import {
  isAnalyticsBlockedPath,
  isAnalyticsConfigured,
  setAnalyticsConsent,
  useAnalyticsChoiceRequested,
  useAnalyticsConsent,
} from '@festgrid/analytics'
import { Button } from '@/components/ui/button'
import { useAuthSession } from '@/components/providers/auth-session-provider'
import { Link, usePathname } from '@/i18n/navigation'
import { useConsentGateStore } from '@/lib/state/consent-gate-store'

/**
 * FIND-261227-9k2 (owner 2026-12-30): asks once per browser whether analytics and session replay may run. Not a dialog: the page stays usable,
 * and no answer means nothing is recorded. It waits for the consent screen (Story 17.1a) so the two are never stacked. The two buttons are
 * equal in weight. Above the phone's tab bar (74 px) and an event page's action bar; a card at the bottom right from `lg`.
 */
export function AnalyticsConsentBanner() {
  const t = useTranslations('AnalyticsConsent')
  const pathname = usePathname()
  const consent = useAnalyticsConsent()
  const requested = useAnalyticsChoiceRequested()
  const { isLoading: authLoading } = useAuthSession()
  const gatePhase = useConsentGateStore((state) => state.phase)
  const ref = useRef<HTMLElement>(null)

  const visible =
    consent !== undefined &&
    (consent === null || requested) &&
    isAnalyticsConfigured() &&
    !isAnalyticsBlockedPath(pathname) &&
    !authLoading &&
    gatePhase !== 'loading' &&
    gatePhase !== 'pending'

  // Asked for from the menu: the keyboard and screen reader user is taken to it. The first, unasked appearance does not move focus.
  useEffect(() => {
    if (!requested || !visible) return undefined
    const timer = setTimeout(() => ref.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [requested, visible])

  if (!visible) return null

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="analytics-consent-title"
      className="fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+74px+0.5rem)] z-overlay-sticky mx-auto max-h-[60dvh] max-w-xl overflow-y-auto rounded-lg border-2 border-ink bg-card p-4 text-card-foreground shadow-lg sm:inset-x-4 lg:bottom-4 lg:end-4 lg:start-auto lg:mx-0 lg:w-[400px]"
    >
      <h2 id="analytics-consent-title" className="font-semibold">
        {t('title')}
      </h2>
      <p className="mt-2 text-sm">
        {t('body')}{' '}
        <Link href="/privacy" className="font-semibold underline">
          {t('privacyLink')}
        </Link>
      </p>
      <div className="mt-3 flex gap-3">
        <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => setAnalyticsConsent('denied')}>
          {t('decline')}
        </Button>
        <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => setAnalyticsConsent('granted')}>
          {t('accept')}
        </Button>
      </div>
    </section>
  )
}
