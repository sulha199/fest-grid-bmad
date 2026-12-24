/// <reference types="@testing-library/jest-dom" />
/**
 * Automated keyboard-operability checks (user-event) for the "Link blocks" tab (Story 12.4a): Tab order, arrow keys in the kind group, Enter
 * to submit, the dialog's focus trap, Escape and focus return, focus after a removal. Proves key handling and DOM focus only; focus visibility
 * stays a CI and manual check.
 */
import React from 'react';
import { screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { EVENT_LINK_ID, LINK_ENTRY, MockResizeObserver, OPTION_ENTRY, linkBlocksCalls, linkBlocksState, renderLinkBlocks, resetLinkBlocks } from './link-blocks-support';

vi.mock('../app/[locale]/moderator/tools/link-blocks-hooks', async () => (await import('./link-blocks-mock-state')).linkBlocksHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/generated/graphql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/generated/graphql')>()),
  useMeQuery: () => ({ data: { me: { id: 'user-me' } } }),
}));
(globalThis as any).ResizeObserver = MockResizeObserver;

beforeEach(() => resetLinkBlocks());
afterEach(cleanup);

describe('Link blocks tab: keyboard (Story 12.4a)', () => {
  it('Tab order: kind group, destination, reason, Add, then each Remove in list order', async () => {
    renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('radio', { name: 'A whole host' })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Host or web address')).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Reason')).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Add block' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Remove block blocked.example' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: `Remove block ${EVENT_LINK_ID}` })).toHaveFocus();
  });

  it('arrow keys move between the two kinds, Space chooses one and the label of the field follows', async () => {
    renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'One link' })).toHaveFocus();
    // jsdom does not run Radix's select-on-arrow click, so Space chooses the focused option (a real browser selects on the arrow itself).
    await user.keyboard(' ');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'One link' })).toHaveAttribute('aria-checked', 'true'));
    expect(await screen.findByLabelText('Link address')).toBeInTheDocument();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: 'A whole host' })).toHaveFocus();
  });

  it('Enter in a field submits the form; an invalid form puts focus on the first invalid field', async () => {
    renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Host or web address'), '*{Enter}');
    await waitFor(() => expect(screen.getByLabelText('Host or web address')).toHaveFocus());
    expect(screen.getByLabelText('Host or web address')).toHaveAttribute('aria-invalid', 'true');
    expect(linkBlocksCalls.add).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText('Host or web address'));
    await user.type(screen.getByLabelText('Host or web address'), 'bad.example');
    await user.type(screen.getByLabelText('Reason'), 'Scam{Enter}');
    await waitFor(() => expect(linkBlocksCalls.add).toHaveBeenCalledWith({ kind: 'HOST', host: 'bad.example', reason: 'Scam' }));
    await waitFor(() => expect(screen.getByLabelText('Host or web address')).toHaveFocus());
  });

  it('the dialog takes focus, keeps Tab inside, closes on Escape and returns focus to the Remove button', async () => {
    renderLinkBlocks('en');
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Remove block blocked.example' });
    await user.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(linkBlocksCalls.remove).not.toHaveBeenCalled();
  });

  it('Enter on the confirm button removes and focus lands on the list heading, never on body', async () => {
    // The server no longer lists the removed entry, so the Remove button that opened the dialog is gone (as in the real page).
    linkBlocksCalls.remove.mockImplementation(async () => {
      linkBlocksState.entries = [LINK_ENTRY, OPTION_ENTRY];
    });
    renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Remove block' });
    confirm.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(linkBlocksCalls.remove).toHaveBeenCalledWith('b1'));
    // AC 4: focus moves to the list heading, never to <body>.
    await waitFor(() => expect(screen.getByRole('heading', { name: /Current blocks/ })).toHaveFocus());
  });
});
