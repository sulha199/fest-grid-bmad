import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import type { ResolveOutboundLinkResult } from '@/features/go/resolve-outbound-link';
import Page, { generateMetadata } from './page';

// Story 12.10 part B (B15, U7): the warning page, fed each answer kind.
const MESSAGES = { en: enMessages, id: idMessages } as const;
const ID = 'ro_123e4567-e89b-42d3-a456-426614174000';
let answer: ResolveOutboundLinkResult = { kind: 'unavailable' };
const resolve = vi.fn(async () => answer);

vi.mock('@/features/go/resolve-outbound-link', () => ({ resolveOutboundLinkViaApi: (...args: unknown[]) => (resolve as (...a: unknown[]) => unknown)(...args) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9' }) }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'en' | 'id'; namespace: string }) => {
    const messages = (MESSAGES[locale] as unknown as Record<string, Record<string, string>>)[namespace];
    return (key: string, values?: Record<string, string>) => (values ? messages[key].replace('{host}', values.host) : messages[key]);
  },
  setRequestLocale: vi.fn(),
}));
vi.mock('@/features/go/RateLimitedCountdown', () => ({
  RateLimitedCountdown: ({ seconds, actions }: { seconds: number | null; actions?: React.ReactNode }) => (
    <div data-testid="countdown" data-seconds={seconds === null ? 'null' : String(seconds)}>
      {actions}
    </div>
  ),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

async function renderPage(locale: 'en' | 'id', id = ID) {
  const element = await Page({ params: Promise.resolve({ locale, id }) });
  return render(element);
}

beforeEach(() => {
  resolve.mockClear();
  answer = { kind: 'redirect', url: 'https://example.test/register?ref=sample' };
});
afterEach(cleanup);

describe('link-warning page', () => {
  it.each([
    ['en', 'Check this link before you continue', 'Site', 'Full address', 'Continue to example.test', 'Back to events'],
    ['id', 'Periksa tautan ini sebelum melanjutkan', 'Situs', 'Alamat lengkap', 'Lanjut ke example.test', 'Kembali ke acara'],
  ] as const)('shows the warning, the host and the whole address, and two equal controls in %s', async (locale, title, site, address, cont, back) => {
    await renderPage(locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    // The shared PageHeader renders the title (frontend-ui.md "Page Headers"), not a hand-rolled h1.
    expect(screen.getByRole('heading', { level: 1 }).parentElement?.parentElement).toHaveClass('justify-between', 'items-center');
    expect(screen.getByText(site)).toBeInTheDocument();
    expect(screen.getByText(address)).toBeInTheDocument();
    expect(screen.getByText('example.test')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('https://example.test/register?ref=sample')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([back, cont]);
    const continueLink = screen.getByRole('link', { name: cont });
    expect(continueLink).toHaveAttribute('href', 'https://example.test/register?ref=sample');
    expect(continueLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(continueLink).toHaveAttribute('aria-describedby');
    expect(links[0].className).toBe(links[1].className);
    expect(document.querySelector('[autofocus]')).toBeNull();
  });

  it('shows the ASCII (punycode) host, never a decoded look-alike', async () => {
    answer = { kind: 'redirect', url: 'https://exаmple.test/x' };
    await renderPage('en');
    expect(screen.getByText('xn--exmple-4nf.test')).toBeInTheDocument();
  });

  it('resolves the id once server-side with the visitor headers', async () => {
    await renderPage('en');
    expect(resolve).toHaveBeenCalledTimes(1);
    const [id, options] = resolve.mock.calls[0] as unknown as [string, { incomingHeaders: Headers; locale: string }];
    expect(id).toBe(ID);
    expect(options.incomingHeaders.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(options.locale).toBe('EN');
  });

  it.each([
    ['a listed host', { kind: 'redirect', url: 'https://loket.com/e/x' }],
    ['a number-carrying host', { kind: 'redirect', url: 'https://wa.me/62800000001?text=hi' }],
    ['a call answer', { kind: 'call', phoneE164: '+62800000001' }],
    ['unavailable', { kind: 'unavailable' }],
  ] as Array<[string, ResolveOutboundLinkResult]>)('%s renders the unavailable content: no Continue link, no URL', async (_name, value) => {
    answer = value;
    const { container } = await renderPage('en');
    expect(screen.getByRole('heading', { level: 1, name: 'This link is no longer available' })).toBeInTheDocument();
    expect(screen.queryByText(/Continue to/)).toBeNull();
    expect(container.textContent).not.toMatch(/https?:|62800000001|loket|wa\.me/);
  });

  it('a rate-limited second resolve shows the calm wait content with the seconds, not the unavailable content', async () => {
    answer = { kind: 'rate-limited', retryAfterSeconds: 90 };
    const { container } = await renderPage('en');
    expect(screen.getByRole('heading', { level: 1, name: 'Please wait a little' })).toBeInTheDocument();
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-seconds', '90');
    expect(screen.queryByRole('heading', { name: 'This link is no longer available' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Continue to/)).toBeNull();
    expect(container.textContent).not.toMatch(/https?:|example/);
  });

  it('a rate-limited second resolve with an unknown wait shows no seconds', async () => {
    answer = { kind: 'rate-limited', retryAfterSeconds: null };
    await renderPage('id');
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-seconds', 'null');
    expect(screen.getByRole('heading', { level: 1, name: 'Mohon tunggu sebentar' })).toBeInTheDocument();
  });

  it.each(['en', 'id'] as const)('a failed second resolve says the check could not be made, offers a retry and is not "no longer available" (%s)', async (locale) => {
    answer = { kind: 'failed', reason: 'network' };
    const { container } = await renderPage(locale);
    const title = locale === 'en' ? 'We could not check this link' : 'Tautan ini belum bisa diperiksa';
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    // Its own short fixed wait (10 s), not the rate-limit "try again in a while" (review round 2).
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-seconds', '10');
    expect(screen.queryByText(/no longer available|tidak tersedia/i)).toBeNull();
    expect(container.textContent).not.toMatch(/https?:|example/);
  });

  it('a malformed id renders the unavailable content and never calls the API', async () => {
    await renderPage('en', 'not-an-id');
    expect(resolve).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'This link is no longer available' })).toBeInTheDocument();
  });

  it('sets the title, the description and noindex, with no host or id', async () => {
    const en = await generateMetadata({ params: Promise.resolve({ locale: 'en', id: ID }) });
    expect(en.title).toBe('Check this link | FestDaily');
    expect(en.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(en)).not.toMatch(/ro_|example/);
  });
});
