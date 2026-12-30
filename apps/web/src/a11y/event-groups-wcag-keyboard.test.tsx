/// <reference types="@testing-library/jest-dom" />
/**
 * Automated keyboard-operability checks (user-event) for the "Event groups" tab (Story 13.1 part B): Tab order of the list and the detail, Enter
 * to open a group and to submit the rename, the kind selector, the dissolve dialog's focus trap, Escape and focus return. Proves key handling and
 * DOM focus only; focus visibility stays a CI and manual check.
 */
import React from 'react';
import { screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { GROUP_ID, eventGroupsCalls, renderEventGroups, resetEventGroups } from './event-groups-support';

vi.mock('../app/[locale]/moderator/tools/event-groups-hooks', async () => (await import('./event-groups-mock-state')).eventGroupsHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

beforeEach(() => resetEventGroups());
afterEach(cleanup);

describe('Event groups tab: keyboard (Story 13.1 part B)', () => {
  it('Tab order in the list: each group in list order', async () => {
    renderEventGroups('en');
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sample Run' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sample Fest' })).toHaveFocus();
  });

  it('Enter on a group opens its detail', async () => {
    renderEventGroups('en');
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: 'Back to groups' })).toBeInTheDocument();
  });

  it('Tab order in the detail: back, mark reviewed, kind, dissolve, name, rename, then each member link and Detach', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    for (const expected of [
      () => screen.getByRole('button', { name: 'Back to groups' }),
      () => screen.getByRole('button', { name: 'Mark reviewed' }),
      () => screen.getByLabelText('Change kind'),
      () => screen.getByRole('button', { name: 'Dissolve group' }),
      () => screen.getByLabelText('Group name'),
      () => screen.getByRole('button', { name: 'Rename' }),
      () => screen.getByRole('link', { name: 'Sample Run One, Event page, opens in a new tab' }),
      () => screen.getByRole('button', { name: 'Detach: Sample Run One' }),
    ]) {
      await user.tab();
      expect(expected()).toHaveFocus();
    }
  });

  it('Enter in the name field submits the rename', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    const input = screen.getByLabelText('Group name');
    await user.clear(input);
    await user.type(input, 'Renamed{Enter}');
    await waitFor(() => expect(eventGroupsCalls.rename).toHaveBeenCalledWith({ id: GROUP_ID, name: 'Renamed' }));
  });

  it('the kind selector is a native select: focusable, and choosing an option changes the kind (jsdom does not run the arrow key on a select)', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    const select = screen.getByLabelText('Change kind');
    select.focus();
    expect(select).toHaveFocus();
    await user.selectOptions(select, 'PROGRAMME');
    await waitFor(() => expect(eventGroupsCalls.changeKind).toHaveBeenCalledWith({ id: GROUP_ID, kind: 'PROGRAMME' }));
  });

  it('the dissolve dialog takes focus, keeps Tab inside, closes on Escape and returns focus to the button', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Dissolve group' });
    await user.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    for (let i = 0; i < 5; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(eventGroupsCalls.dissolve).not.toHaveBeenCalled();
  });

  it('Enter on the confirm button dissolves the group', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' });
    confirm.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(eventGroupsCalls.dissolve).toHaveBeenCalledWith(GROUP_ID));
  });

  it('focus is never stranded on <body>: opening a group, Mark reviewed, Dissolve and a dissolving detach each move it to a heading', async () => {
    renderEventGroups('en');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Sample Run' }));
    const heading = await screen.findByRole('heading', { name: 'Sample Run', level: 2 });
    await waitFor(() => expect(heading).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() => expect(eventGroupsCalls.markReviewed).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Event groups', level: 2 })).toHaveFocus());
    cleanup();
    eventGroupsCalls.detach.mockResolvedValue({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
    renderEventGroups('en', 'detail');
    await user.click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Event groups', level: 2 })).toHaveFocus());
  });
});
