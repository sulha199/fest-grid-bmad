import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import enMessages from '../../../../locales/en.json';
import idMessages from '../../../../locales/id.json';
import { GO_CALL_READY_MARKER, signGoCallToken } from '@/features/go/go-call-token';
import Page, { generateMetadata } from './page';

// Story 12.10 part B (B9, U6): the call page shows the number only for a valid signed token.
const MESSAGES = { en: enMessages, id: idMessages } as const;
const SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
const PHONE = '+62800000001';
let tokenHeader: string | null = null;

vi.mock('next/headers', () => ({ headers: async () => new Headers(tokenHeader === null ? {} : { 'x-festgrid-go-call': tokenHeader }) }));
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
  return render(element);
}

beforeEach(() => {
  process.env.GRAPHQL_PROXY_SECRET = SECRET;
  tokenHeader = null;
});
afterEach(() => {
  cleanup();
  delete process.env.GRAPHQL_PROXY_SECRET;
});

describe('link-call page', () => {
  it.each([
    ['en', 'Call the organizer', 'Phone number', 'Back to events'],
    ['id', 'Hubungi penyelenggara lewat telepon', 'Nomor telepon', 'Kembali ke acara'],
  ] as const)('shows the number, a Call button and the way back for a valid token in %s', async (locale, title, group, back) => {
    tokenHeader = signGoCallToken(PHONE, SECRET, Date.now());
    const { container } = await renderPage(locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: group })).toBeInTheDocument();
    expect(screen.getByText(PHONE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: locale === 'en' ? 'Call' : 'Telepon' })).toHaveAttribute('href', `tel:${PHONE}`);
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}`);
    expect(container.querySelector('.ph-no-capture')).not.toBeNull();
    // The ready marker the route looks for: present for a verified token, and it carries no number.
    const ready = container.querySelector(`[${GO_CALL_READY_MARKER.replace('="true"', '')}]`);
    expect(ready).not.toBeNull();
    expect(ready?.getAttribute('data-go-call-ready')).toBe('true');
    // The number is in no heading, aria-label or title.
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toContain('62800000001');
    expect(container.querySelector('[aria-label*="62800000001"], [title*="62800000001"]')).toBeNull();
  });

  it.each([
    ['no token', () => null],
    ['a forged token', () => 'v1.62800000001.9999999999.' + 'a'.repeat(64)],
    ['an expired token', () => signGoCallToken(PHONE, SECRET, Date.now() - 120000)],
    ['a token signed with another key', () => signGoCallToken(PHONE, 'another-secret', Date.now())],
    ['garbage', () => 'hello'],
  ])('%s renders the unavailable content and no number', async (_name, make) => {
    tokenHeader = make();
    const { container } = await renderPage('en');
    expect(screen.getByRole('heading', { level: 1, name: 'This link is no longer available' })).toBeInTheDocument();
    expect(container.textContent).not.toContain('62800000001');
    expect(screen.queryByRole('group')).toBeNull();
    // No ready marker: the route turns this 200 page into a 503.
    expect(container.querySelector('[data-go-call-ready]')).toBeNull();
  });

  it('fails closed when the server secret is not set', async () => {
    tokenHeader = signGoCallToken(PHONE, SECRET, Date.now());
    delete process.env.GRAPHQL_PROXY_SECRET;
    const { container } = await renderPage('en');
    expect(container.textContent).not.toContain('62800000001');
  });

  it('has metadata with no number, noindex', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(meta.title).toBe('Call the organizer | FestDaily');
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(meta)).not.toMatch(/\d{8}/);
  });
});
