/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { virtual } from '@guidepup/virtual-screen-reader';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../locales/en.json';
import { LegalFooter } from '@/features/legal/legal-footer';
import { describeViolations, wcagViolations } from './axe-helper';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: React.ComponentProps<'a'>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const footer = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <LegalFooter />
    </NextIntlClientProvider>,
  );

describe('WCAG: legal links at the end of the home page', () => {
  afterEach(cleanup);

  it('has zero axe violations', async () => {
    footer();
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('is reached with Tab, Terms first, and back with Shift+Tab', async () => {
    const user = userEvent.setup();
    footer();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveFocus();
  });

  it('is spoken as a named navigation with two links, without the separator', async () => {
    const { container } = footer();
    await virtual.start({ container });
    for (let i = 0; i < 8; i++) await virtual.next();
    const log = (await virtual.spokenPhraseLog()) as string[];
    await virtual.stop();

    expect(log).toContain('navigation, Legal');
    expect(log).toContain('link, Terms of Service');
    expect(log).toContain('link, Privacy Policy');
    expect(log.some((phrase) => phrase.includes('·'))).toBe(false);
  });
});
