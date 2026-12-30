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

import { act, render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { graphqlClient } from '@/lib/graphql-client';
import { ConsentScreenHarness, SettingsConfirmHarness, driveAccept } from './consent-screen-support';

describe('keyboard: consent screen and Settings confirmation (Story 17.1a)', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(graphqlClient.request).mockReset();
  });

  it('focus starts on the heading; Tab goes required box, Terms, Privacy, the order question, Continue (once answered), Sign out, then stays inside; Escape does nothing', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    const dialog = await screen.findByRole('dialog');
    await screen.findByRole('radiogroup', { name: 'How should Discover be ordered?' });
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
    expect(screen.getByRole('radio', { name: /By my interests/ })).toHaveFocus();
    expect(screen.getByRole('radio', { name: /By my interests/ })).not.toBeChecked();
    await user.keyboard(' ');
    expect(screen.getByRole('radio', { name: /By my interests/ })).toBeChecked();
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

  it('Continue is skipped while disabled: Tab from the unanswered question goes to Sign out', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await screen.findByRole('radiogroup', { name: 'How should Discover be ordered?' });
    act(() => screen.getByRole('radio', { name: /By my interests/ }).focus());
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
  });

  it('arrow keys move the choice between the two options', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await screen.findByRole('radiogroup', { name: 'How should Discover be ordered?' });
    act(() => screen.getByRole('radio', { name: /By my interests/ }).focus());
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: /General order/ })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(screen.getByRole('radio', { name: /By my interests/ })).not.toBeChecked();
  });

  it('after a failed save the alert is announced and focus is back on Continue (it was lost while the controls were disabled); a changed version puts it on the required box', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await driveAccept(user, 'error', { personal: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus());
    cleanup();

    render(<ConsentScreenHarness />);
    await driveAccept(user, 'version-mismatch');
    expect(await screen.findByRole('alert')).toHaveTextContent('The terms were updated.');
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /I accept the Terms of Service/ })).toHaveFocus());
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
