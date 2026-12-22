/// <reference types="@testing-library/jest-dom" />
/**
 * Screen-reader simulation (Guidepup virtual screen reader) for the three first-party pages of `/go/` (Story 12.10 part B). Catches what axe
 * cannot: a decorative icon spoken as a graphic, a timer announced as an alert, a name that does not contain its visible text. It is a simulation,
 * not NVDA, JAWS or VoiceOver; a real screen-reader pass stays NOT done.
 */
import React from 'react';
import { cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { renderGoPage, goHeaders } from './go-pages-support';

vi.mock('next/headers', async () => ({ headers: async () => (await import('./go-pages-support')).goHeadersObject() }));
vi.mock('next-intl/server', async () => ({
  getTranslations: async (options: { locale: 'en' | 'id'; namespace: string }) => (await import('./go-pages-support')).serverTranslations(options),
  setRequestLocale: vi.fn(),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('../features/go/resolve-outbound-link', async () => ({
  resolveOutboundLinkViaApi: async () => (await import('./go-pages-support')).goApi.result,
}));
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })),
});

afterEach(() => {
  cleanup();
  goHeaders.retryAfter = '754';
  goHeaders.call = null;
});

async function spoken(container: HTMLElement, steps = 60): Promise<string[]> {
  await virtual.start({ container });
  for (let i = 0; i < steps; i++) {
    const before = (await virtual.lastSpokenPhrase()) as string;
    await virtual.next();
    if ((await virtual.lastSpokenPhrase()) === before && i > 0) break;
  }
  const log = (await virtual.spokenPhraseLog()) as string[];
  await virtual.stop();
  return log;
}
const has = (log: string[], text: string) => log.some((p) => p.includes(text));

describe('first-party /go/ pages: screen reader (Story 12.10 part B)', () => {
  it.each([
    ['en', 'Please wait a little', 'Try again in', '12 minutes 34 seconds', 'Back to events'],
    ['id', 'Mohon tunggu sebentar', 'Coba lagi dalam', '12 menit 34 detik', 'Kembali ke acara'],
  ] as const)('rate-limited page reads the heading, the timer text and the way back, with no alert and no graphic, %s', async (locale, title, label, time, back) => {
    const { container } = await renderGoPage('rate-limited', locale);
    const log = await spoken(container);
    expect(has(log, title)).toBe(true);
    expect(has(log, label)).toBe(true);
    expect(has(log, time)).toBe(true);
    expect(has(log, back)).toBe(true);
    expect(log.some((p) => /alert/i.test(p))).toBe(false);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });

  it('call page reads the group "Phone number" with the number from the DOM text, and a Call link', async () => {
    const { container } = await renderGoPage('call', 'en');
    const log = await spoken(container);
    expect(has(log, 'Call the organizer')).toBe(true);
    expect(has(log, 'Phone number')).toBe(true);
    expect(has(log, '+62800000001')).toBe(true);
    expect(log.some((p) => /link/.test(p) && p.includes('Call'))).toBe(true);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });

  it.each([
    ['en', 'Check this link before you continue', 'Site', 'Full address', 'Continue to example.test'],
    ['id', 'Periksa tautan ini sebelum melanjutkan', 'Situs', 'Alamat lengkap', 'Lanjut ke example.test'],
  ] as const)('warning page reads the heading, the body, the host and the address, then the two links, %s', async (locale, title, site, address, cont) => {
    const { container } = await renderGoPage('warning', locale);
    const log = await spoken(container, 80);
    expect(has(log, title)).toBe(true);
    expect(has(log, 'not on FestDaily') || has(log, 'tidak ada dalam daftar')).toBe(true);
    expect(has(log, site)).toBe(true);
    expect(has(log, address)).toBe(true);
    expect(has(log, 'example.test')).toBe(true);
    expect(has(log, cont)).toBe(true);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });

  it.each([
    ['en', 'We could not check this link', 'Try again in', '10 seconds', 'Back to events'],
    ['id', 'Tautan ini belum bisa diperiksa', 'Coba lagi dalam', '10 detik', 'Kembali ke acara'],
  ] as const)('warning page with a failed second check reads the heading, the wait and the way back, no alert, no graphic, %s', async (locale, title, label, time, back) => {
    const { container } = await renderGoPage('check-failed', locale);
    const log = await spoken(container);
    expect(has(log, title)).toBe(true);
    expect(has(log, label)).toBe(true);
    expect(has(log, time)).toBe(true);
    expect(has(log, back)).toBe(true);
    expect(log.some((p) => /alert/i.test(p))).toBe(false);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });

  it.each([
    ['en', 'Please wait a little', 'Try again in', '12 minutes 34 seconds', 'Back to events'],
    ['id', 'Mohon tunggu sebentar', 'Coba lagi dalam', '12 menit 34 detik', 'Kembali ke acara'],
  ] as const)('warning page with a rate-limited second check reads the calm wait content, no alert, no graphic, %s', async (locale, title, label, time, back) => {
    const { container } = await renderGoPage('warning-rate-limited', locale);
    const log = await spoken(container);
    expect(has(log, title)).toBe(true);
    expect(has(log, label)).toBe(true);
    expect(has(log, time)).toBe(true);
    expect(has(log, back)).toBe(true);
    expect(log.some((p) => /alert/i.test(p))).toBe(false);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });
});
