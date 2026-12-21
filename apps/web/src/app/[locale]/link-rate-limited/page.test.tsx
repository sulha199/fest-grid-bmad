import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import enMessages from '../../../../locales/en.json';
import idMessages from '../../../../locales/id.json';
import Page, { generateMetadata } from './page';

// Story 12.10 part B (B7, U5): the calm rate-limited page, in EN and ID.
const MESSAGES = { en: enMessages, id: idMessages } as const;
let internalHeader: string | null = null;

vi.mock('next/headers', () => ({ headers: async () => new Headers(internalHeader === null ? {} : { 'x-festgrid-go-retry-after': internalHeader }) }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'en' | 'id'; namespace: string }) => {
    const messages = (MESSAGES[locale] as unknown as Record<string, Record<string, string>>)[namespace];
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
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      {element}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  internalHeader = null;
});
afterEach(cleanup);

describe('link-rate-limited page', () => {
  it.each([
    ['en', 'Please wait a little', 'You have opened many contact links in a short time.', 'Try again in', '12 minutes 34 seconds', 'Back to events'],
    ['id', 'Mohon tunggu sebentar', 'Kamu membuka banyak tautan kontak dalam waktu singkat.', 'Coba lagi dalam', '12 menit 34 detik', 'Kembali ke acara'],
  ] as const)('shows one h1, the body, the countdown and the way back in %s, with nothing red and no alert', async (locale, title, body, label, time, back) => {
    internalHeader = '754';
    const { container } = await renderPage(locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent(time);
    expect(screen.getByRole('timer')).toHaveAccessibleName(label);
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}`);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.innerHTML).not.toMatch(/destructive|red-/);
    expect(container.textContent?.toLowerCase()).not.toMatch(/error|failed|blocked|el_|ro_/);
  });

  it('shows no timer and a Try again button when the wait is unknown (no header or not plain digits)', async () => {
    for (const value of [null, 'abc', '-3', '1.5']) {
      cleanup();
      internalHeader = value;
      await renderPage('en');
      expect(screen.queryByRole('timer')).toBeNull();
      expect(screen.getByText('Please try again in a while.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    }
  });

  it('clamps an out-of-range header to 1 to 86 400 (B7) instead of treating it as unknown', async () => {
    for (const [value, shown] of [['0', '1 second'], ['999999', '24 hours']] as const) {
      cleanup();
      internalHeader = value;
      await renderPage('en');
      expect(screen.getByRole('timer')).toHaveTextContent(shown);
    }
  });

  it('sets the title, the description and noindex in generateMetadata, per locale', async () => {
    const en = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(en.title).toBe('Please wait a little | FestDaily');
    expect(en.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(en)).not.toMatch(/\d+ (seconds|minutes)/);
    const id = await generateMetadata({ params: Promise.resolve({ locale: 'id' }) });
    expect(id.title).toBe('Mohon tunggu sebentar | FestDaily');
  });
});
