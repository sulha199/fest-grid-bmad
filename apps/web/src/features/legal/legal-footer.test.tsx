/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { renderToString } from 'react-dom/server';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';
import HomePage from '@/app/[locale]/page';
import { LegalFooter } from './legal-footer';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: React.ComponentProps<'a'>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The list never settles here, as while the server still waits for it.
vi.mock('@/app/[locale]/home-content', () => ({
  HomeContent: () => {
    throw new Promise(() => {});
  },
}));

const withMessages = (locale: 'en' | 'id', node: React.ReactNode) => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : id}>
    {node}
  </NextIntlClientProvider>
);

describe('LegalFooter', () => {
  afterEach(cleanup);

  it.each([
    ['en', 'Legal', 'Terms of Service', 'Privacy Policy'],
    ['id', 'Informasi hukum', 'Syarat Layanan', 'Kebijakan Privasi'],
  ] as const)('links both legal pages (%s)', (locale, nav, terms, privacy) => {
    render(withMessages(locale, <LegalFooter />));

    expect(screen.getByRole('navigation', { name: nav })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: terms })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: privacy })).toHaveAttribute('href', '/privacy');
  });

  it('is in the server HTML of the home page while the list is still loading', () => {
    const html = renderToString(withMessages('en', <HomePage />));

    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
  });
});
