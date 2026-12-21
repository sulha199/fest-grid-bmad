import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import enMessages from '../../../../locales/en.json';
import idMessages from '../../../../locales/id.json';
import Page, { generateMetadata } from './page';

// Story 12.4 part B (B-AC3, B-AC6): the first-party "link no longer available" page, in EN and ID.
const MESSAGES = { en: enMessages, id: idMessages } as const;

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'en' | 'id'; namespace: 'GoUnavailable' | 'Metadata' }) => {
    const messages = MESSAGES[locale][namespace] as Record<string, string>;
    return (key: string) => messages[key];
  },
  setRequestLocale: vi.fn(),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

async function renderPage(locale: 'en' | 'id') {
  const element = await Page({ params: Promise.resolve({ locale }) });
  return render(element);
}

describe('link-unavailable page', () => {
  afterEach(cleanup);

  it.each([
    ['en', 'This link is no longer available', 'It may have expired, been removed or been blocked.', 'Back to events'],
    ['id', 'Tautan ini sudah tidak tersedia', 'Tautan mungkin sudah kedaluwarsa, dihapus, atau diblokir.', 'Kembali ke acara'],
  ] as const)('renders one h1, the body text and a focusable link home in %s', async (locale, title, body, back) => {
    await renderPage(locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: back });
    expect(link).toHaveAttribute('href', `/${locale}`);
    link.focus();
    expect(link).toHaveFocus();
  });

  it('never shows an id, a URL or a reason', async () => {
    const { container } = await renderPage('en');
    expect(container.textContent).not.toMatch(/https?:|el_|ro_/);
  });

  it('sets the title, the description and noindex in generateMetadata, per locale', async () => {
    const en = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(en.title).toBe('Link unavailable | FestDaily');
    expect(en.description).toBe('This link is no longer available.');
    expect(en.robots).toEqual({ index: false, follow: false });
    const id = await generateMetadata({ params: Promise.resolve({ locale: 'id' }) });
    expect(id.title).toBe('Tautan tidak tersedia | FestDaily');
  });
});
