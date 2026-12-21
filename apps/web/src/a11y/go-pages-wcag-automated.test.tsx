/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the three first-party pages of `/go/` (Story 12.10 part B): the calm rate-limited page, the
 * call page and the warning page, EN and ID. No rule is switched off beyond what `axe-helper` documents. It cannot see contrast or real browser
 * behaviour; a violation found by the first CI run is a finding in the new code, never a loosened rule.
 */
import React from 'react';
import { screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { renderGoPage, goHeaders, GO_TEST_ID } from './go-pages-support';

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

describe('first-party /go/ pages: axe (Story 12.10 part B)', () => {
  it.each(['en', 'id'] as const)('rate-limited page with a countdown, %s', async (locale) => {
    const { container } = await renderGoPage('rate-limited', locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('rate-limited page with an unknown wait', async () => {
    goHeaders.retryAfter = null;
    const { container } = await renderGoPage('rate-limited', 'en');
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it.each(['en', 'id'] as const)('call page, %s', async (locale) => {
    const { container } = await renderGoPage('call', locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it.each(['en', 'id'] as const)('warning page with a very long address, %s', async (locale) => {
    const { container } = await renderGoPage('warning', locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(GO_TEST_ID).toMatch(/^ro_/);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it.each(['en', 'id'] as const)('warning page, rate-limited second check (calm wait content), %s', async (locale) => {
    const { container } = await renderGoPage('warning-rate-limited', locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it.each(['en', 'id'] as const)('warning page, failed second check ("could not check this link" content), %s', async (locale) => {
    const { container } = await renderGoPage('check-failed', locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });
});
