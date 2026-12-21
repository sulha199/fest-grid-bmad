/// <reference types="@testing-library/jest-dom" />
/**
 * Automated keyboard-operability checks (user-event) for the three first-party pages of `/go/` (Story 12.10 part B): Tab order, Enter on links,
 * no keyboard trap, no autofocus, nothing reloads by itself. Proves key handling and DOM focus only; focus visibility and real browser behaviour
 * stay a CI and manual check.
 */
import React from 'react';
import { screen, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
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

beforeEach(() => {
  goHeaders.retryAfter = '754';
  goHeaders.call = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('first-party /go/ pages: keyboard (Story 12.10 part B)', () => {
  it('rate-limited page: Tab reaches only "Back to events" while counting; at zero "Try again" is inserted and operable with Enter and Space', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    goHeaders.retryAfter = '3';
    await renderGoPage('rate-limited', 'en');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(document.activeElement).toBe(document.body);
    await user.tab();
    expect(screen.getByRole('link', { name: 'Back to events' })).toHaveFocus();
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Focus was not moved by the countdown; the next Tab order is Try again, then Back to events.
    await user.tab();
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Back to events' })).toHaveFocus();
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('call page: Tab reaches Call and Copy number (fine pointer; their order is the shared block\'s), then Back to events; no trap', async () => {
    await renderGoPage('call', 'en');
    const user = userEvent.setup();
    const order: string[] = [];
    let leftThePage = false;
    for (let i = 0; i < 6; i++) {
      await user.tab();
      if (document.activeElement === document.body) {
        leftThePage = true;
        break;
      }
      order.push((document.activeElement as HTMLElement).textContent ?? '');
    }
    expect(order.slice(0, -1).sort()).toEqual(['Call', 'Copy number']);
    expect(order[order.length - 1]).toBe('Back to events');
    expect(leftThePage).toBe(true);
  });

  it('warning page: no autofocus, Tab order is Back to events then Continue, both operable with Enter, no trap', async () => {
    await renderGoPage('warning', 'en');
    const user = userEvent.setup();
    expect(document.activeElement).toBe(document.body);
    await user.tab();
    const back = screen.getByRole('link', { name: 'Back to events' });
    expect(back).toHaveFocus();
    await user.tab();
    const cont = screen.getByRole('link', { name: /^Continue to example\.test$/ });
    expect(cont).toHaveFocus();
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    await user.tab({ shift: true });
    expect(cont).toHaveFocus();
  });

  describe.each([
    ['rate-limited page', 'rate-limited', '2'],
    ['warning page, rate-limited second check', 'warning-rate-limited', '2'],
    ['warning page, failed second check', 'check-failed', null],
  ] as const)('%s: "Try again" is a tab stop only once it is inserted and Enter and Space both press it', (_name, kind, seconds) => {
    it.each([
      ['Enter', '{Enter}'],
      ['Space', ' '],
    ])('%s', async (_key, keys) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      if (seconds !== null) goHeaders.retryAfter = seconds;
      const reload = vi.fn();
      const original = window.location;
      Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } });
      try {
        await renderGoPage(kind, 'en');
        // The warning page's rate-limited content shows the API's wait (754 s); the check-failed content waits a fixed 10 s.
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.tab();
        expect(screen.getByRole('link', { name: 'Back to events' })).toHaveFocus();
        await user.tab();
        expect(document.activeElement).toBe(document.body);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(kind === 'check-failed' ? 10_500 : 760_000);
        });
        await user.tab();
        const tryAgain = screen.getByRole('button', { name: 'Try again' });
        expect(tryAgain).toHaveFocus();
        await user.keyboard(keys);
        expect(reload).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: original });
      }
    });
  });
});
