import '@testing-library/jest-dom/vitest'
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANALYTICS_CONSENT_STORAGE_KEY, requestAnalyticsChoice, resetAnalyticsConsentStateForTests } from '@festgrid/analytics'
import en from '../../../locales/en.json'
import id from '../../../locales/id.json'
import { AnalyticsPanel } from '@/app/[locale]/settings/privacy/analytics-panel'
import { useConsentGateStore } from '@/lib/state/consent-gate-store'
import { AnalyticsConsentBanner } from './analytics-consent-banner'

let pathname = '/'
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  Link: ({ children, href, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: null, isLoading: false }) }))

const show = (node: React.ReactNode, locale = 'en', messages: any = en) =>
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {node}
    </NextIntlClientProvider>,
  )

describe('Analytics consent (FIND-261227-9k2)', () => {
  beforeEach(() => {
    pathname = '/'
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_fixture_key')
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'https://posthog.example.test')
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEFAULTS', '2026-05-30')
    window.localStorage.clear()
    resetAnalyticsConsentStateForTests()
    useConsentGateStore.setState({ phase: 'idle' })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('asks with the two answers and the policy link, and each answer is stored and closes it', () => {
    for (const [name, value] of [['Decline', 'denied'], ['Agree', 'granted']] as const) {
      window.localStorage.clear()
      show(<AnalyticsConsentBanner />)
      expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
      fireEvent.click(screen.getByRole('button', { name }))
      expect(window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY)).toBe(value)
      expect(screen.queryByRole('button', { name })).toBeNull()
      cleanup()
    }
  })

  it('stays away once answered, and comes back when asked for from the menu', () => {
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'denied')
    show(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull()
    act(() => requestAnalyticsChoice())
    expect(screen.getByRole('button', { name: 'Agree' })).toBeInTheDocument()
  })

  it.each(['pending', 'loading'] as const)('waits while the consent screen is %s', (phase) => {
    useConsentGateStore.setState({ phase })
    show(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull()
  })

  it('is not shown inside the embeddable widget, or without the PostHog settings', () => {
    pathname = '/widget/abc'
    show(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull()
    cleanup()
    pathname = '/'
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '')
    show(<AnalyticsConsentBanner />)
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull()
  })

  it.each([
    ['en', en],
    ['id', id],
  ] as const)('the Privacy settings switch changes the same answer, with the same sentence as the banner (%s)', (locale, messages) => {
    show(
      <>
        <AnalyticsConsentBanner />
        <AnalyticsPanel />
      </>,
      locale,
      messages,
    )
    // One wording (owner 2026-12-30): the sentence appears once on the banner and once beside the switch.
    expect(screen.getAllByText((_, node) => node?.tagName === 'P' && !!node.textContent?.startsWith(messages.AnalyticsConsent.body))).toHaveLength(2)

    const toggle = screen.getByRole('switch', { name: messages.AnalyticsConsent.settingsLabel })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY)).toBe('granted')
    expect(screen.queryByRole('button', { name: messages.AnalyticsConsent.accept })).toBeNull()
    fireEvent.click(toggle)
    expect(window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY)).toBe('denied')
  })
})
