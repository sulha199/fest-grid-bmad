/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PersonalizationPanel } from '@/app/[locale]/settings/privacy/personalization-panel';
import enMessages from '../../locales/en.json';
import { describeViolations, wcagViolations } from './axe-helper';

describe('WCAG automated ratchet: personalization panel (Story 15.10)', () => {
  afterEach(cleanup);

  it('the panel and its open reset confirmation: zero axe violations, the switch named and described', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <PersonalizationPanel enabled />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    const sw = screen.getByRole('switch', { name: 'Personalize the Discover order' });
    expect(sw).toHaveAccessibleDescription(/not based on your interests/);
    const closed = await wcagViolations(document.body);
    expect(closed, '\n' + describeViolations(closed)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Reset personalization' }));
    await screen.findByRole('alertdialog', { name: 'Reset personalization?' });
    const open = await wcagViolations(document.body);
    expect(open, '\n' + describeViolations(open)).toEqual([]);
  });
});
