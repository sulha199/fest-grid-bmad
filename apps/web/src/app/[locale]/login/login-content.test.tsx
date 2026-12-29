import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'
import enMessages from '../../../../locales/en.json'
import idMessages from '../../../../locales/id.json'
import { LoginContent } from './login-content'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseBrowserClient: () => ({ auth: { signInWithOAuth: vi.fn() } }) }))
vi.mock('@/lib/auth/login-flow', () => ({ startGoogleLogin: vi.fn() }))

afterEach(cleanup)

function renderLogin(variant: 'page' | 'dialog', messages: any = enMessages, locale = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <LoginContent variant={variant} />
    </NextIntlClientProvider>,
  )
}

describe('the sign-in sentence with both documents (Story 17.1a AC 16)', () => {
  it.each(['page', 'dialog'] as const)('the %s variant says the user will be asked to accept, with two links that open a new tab', (variant) => {
    renderLogin(variant)
    expect(screen.getByText(/By signing in you will be asked to accept our/)).toBeInTheDocument()
    expect(screen.queryByText(/you accept/i)).toBeNull()
    const terms = screen.getByRole('link', { name: /Terms of Service/ })
    const privacy = screen.getByRole('link', { name: /Privacy Policy/ })
    expect(terms).toHaveAttribute('href', '/terms')
    expect(privacy).toHaveAttribute('href', '/privacy')
    for (const link of [terms, privacy]) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
      expect(link).toHaveTextContent('(opens in a new tab)')
    }
  })

  it('is in Indonesian too', () => {
    renderLogin('dialog', idMessages, 'id')
    expect(screen.getByRole('link', { name: /Syarat Layanan/ })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: /Kebijakan Privasi/ })).toHaveAttribute('href', '/privacy')
  })
})
