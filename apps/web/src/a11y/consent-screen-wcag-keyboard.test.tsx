/// <reference types="@testing-library/jest-dom" />
import React from "react";
import { vi } from "vitest";

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth: { signOut: vi.fn() } }) }));
vi.mock("@/lib/graphql-client", () => ({ graphqlClient: { request: vi.fn() } }));
class MockResizeObserver { observe() {} unobserve() {} disconnect() {} }
global.ResizeObserver = MockResizeObserver;

import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { ConsentScreenHarness, SettingsConfirmHarness } from './consent-screen-support';

describe('keyboard: consent screen and Settings confirmation (Story 17.1a)', () => {
  afterEach(cleanup);

  it('focus starts on the heading; Tab goes required box, Terms, Privacy, optional box, Continue (once enabled), Sign out, then stays inside; Escape does nothing', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    const dialog = await screen.findByRole('dialog');
    await screen.findByRole('checkbox', { name: /I am 18 or older/ });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Before you continue' })).toHaveFocus());

    await user.tab();
    expect(screen.getByRole('checkbox', { name: /I accept the Terms of Service/ })).toHaveFocus();
    await user.keyboard(' ');
    expect(screen.getByRole('checkbox', { name: /I accept the Terms of Service/ })).toBeChecked();
    await user.tab();
    expect(screen.getByRole('link', { name: /Terms of Service/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: /Privacy Policy/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('checkbox', { name: /I am 18 or older/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Continue is skipped while disabled: Tab from the optional box goes to Sign out', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await screen.findByRole('checkbox', { name: /I am 18 or older/ });
    screen.getByRole('checkbox', { name: /I am 18 or older/ }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
  });

  it('Settings: the switch opens the confirmation, Confirm is disabled until the box is ticked with Space, Escape cancels and returns focus to the switch', async () => {
    const user = userEvent.setup();
    render(<SettingsConfirmHarness />);
    const sw = screen.getByRole('switch', { name: 'Personalize the Discover order' });
    sw.focus();
    await user.keyboard(' ');
    const dialog = await screen.findByRole('alertdialog', { name: 'Turn on personalization?' });
    expect(within(dialog).getByRole('button', { name: 'Turn on' })).toBeDisabled();
    const box = within(dialog).getByRole('checkbox', { name: /I am 18 or older/ });
    box.focus();
    await user.keyboard(' ');
    expect(box).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Turn on' })).toBeEnabled();
    for (let i = 0; i < 5; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(sw).toHaveFocus();
  });
});
