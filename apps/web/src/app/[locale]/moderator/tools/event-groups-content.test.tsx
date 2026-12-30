import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import { ACTIVITY_DETAIL, FAILURE, GROUP_ID, eventGroupsCalls, renderEventGroups, resetEventGroups } from '@/a11y/event-groups-support';

vi.mock('./event-groups-hooks', async () => (await import('@/a11y/event-groups-mock-state')).eventGroupsHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const capture = vi.fn();
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }));
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

beforeEach(() => {
  resetEventGroups();
  capture.mockReset();
  vi.mocked(toast.error).mockReset();
});
afterEach(cleanup);

describe('Event groups tab (Story 13.1 part B, AC 16)', () => {
  it('lists every active group with name, kind, member count, source and the waiting mark only where it applies', () => {
    renderEventGroups('en');
    expect(screen.getByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sample Fest' })).toBeInTheDocument();
    expect(screen.getByText('Series')).toBeInTheDocument();
    expect(screen.getByText('Activity group')).toBeInTheDocument();
    expect(screen.getByText('2 members')).toBeInTheDocument();
    expect(screen.getByText('1 member')).toBeInTheDocument();
    expect(screen.getByText('Similar name, different accounts')).toBeInTheDocument();
    expect(screen.getAllByText('Waiting for review')).toHaveLength(1);
  });

  it('shows the empty state, the skeleton and a load error with a retry', async () => {
    resetEventGroups({ list: [] });
    renderEventGroups('en');
    expect(screen.getByText('No event groups yet.')).toBeInTheDocument();
    cleanup();
    resetEventGroups({ isLoading: true });
    renderEventGroups('en');
    expect(screen.getByRole('status', { name: 'Loading groups' })).toHaveAttribute('aria-busy', 'true');
    cleanup();
    resetEventGroups({ error: FAILURE });
    renderEventGroups('en');
    await userEvent.setup().click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(eventGroupsCalls.refetchList).toHaveBeenCalled();
  });

  it('opens the detail view with the members: name link, date, place and a Detach button named after the event', async () => {
    renderEventGroups('en');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sample Run' }));
    expect(await screen.findByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'View event: Sample Run One' });
    expect(link).toHaveAttribute('href', '/events/sample-run-one');
    expect(screen.getByText('Sample Park')).toBeInTheDocument();
    expect(screen.getAllByText(/Mar 1, 2026/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Jun 13, 2026 – Jun 14, 2026/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Detach: Sample Run Two' })).toBeInTheDocument();
  });

  it('detach calls the mutation with the event id, fires its analytics and stays on the group', async () => {
    renderEventGroups('en', 'detail');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
    await waitFor(() => expect(eventGroupsCalls.detach).toHaveBeenCalledWith('e2'));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_detached', { groupId: GROUP_ID, eventId: 'e2', groupDissolved: false });
    expect(eventGroupsCalls.refetchList).toHaveBeenCalled();
    expect(await screen.findByText('Event detached.')).toBeInTheDocument();
  });

  it('a detach that dissolves the group reports groupDissolved and returns to the list', async () => {
    eventGroupsCalls.detach.mockResolvedValue({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
    renderEventGroups('en', 'detail');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
    await waitFor(() => expect(capture).toHaveBeenCalledWith('moderator_event_group_detached', { groupId: GROUP_ID, eventId: 'e1', groupDissolved: true }));
    expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
  });

  it('rename sends the trimmed text; an empty or 121-character name is refused inline and sends nothing', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    const input = screen.getByLabelText('Group name');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    expect(screen.getByText('Enter a name of 1 to 120 characters.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.clear(input);
    await user.type(input, 'x'.repeat(121));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    expect(eventGroupsCalls.rename).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, '  New Name  ');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(eventGroupsCalls.rename).toHaveBeenCalledWith({ id: GROUP_ID, name: 'New Name' }));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_renamed', { groupId: GROUP_ID });
  });

  it('change kind offers only Series and Programme, and sends the new kind with from and to in analytics', async () => {
    renderEventGroups('en', 'detail');
    const select = screen.getByLabelText('Change kind');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Series', 'Programme']);
    await userEvent.setup().selectOptions(select, 'PROGRAMME');
    await waitFor(() => expect(eventGroupsCalls.changeKind).toHaveBeenCalledWith({ id: GROUP_ID, kind: 'PROGRAMME' }));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_kind_changed', { groupId: GROUP_ID, fromKind: 'SERIES', toKind: 'PROGRAMME' });
  });

  it('an ACTIVITY group shows its main event and no kind selector', () => {
    resetEventGroups({ detail: ACTIVITY_DETAIL });
    renderEventGroups('en', 'detail');
    expect(screen.queryByLabelText('Change kind')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sample Main' })).toHaveAttribute('href', '/events/sample-main');
  });

  it('mark reviewed is offered only while the group waits for review', async () => {
    renderEventGroups('en', 'detail');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() => expect(eventGroupsCalls.markReviewed).toHaveBeenCalledWith(GROUP_ID));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_reviewed', { groupId: GROUP_ID });
    cleanup();
    resetEventGroups({ detail: ACTIVITY_DETAIL });
    renderEventGroups('en', 'detail');
    expect(screen.queryByRole('button', { name: 'Mark reviewed' })).not.toBeInTheDocument();
  });

  it('dissolve asks for confirmation first; Cancel sends nothing, Confirm dissolves, reports the member count and returns to the list', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(eventGroupsCalls.dissolve).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
    await waitFor(() => expect(eventGroupsCalls.dissolve).toHaveBeenCalledWith(GROUP_ID));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_dissolved', { groupId: GROUP_ID, memberCount: 2 });
    expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
  });

  it('a failed action shows the generic error toast, fires no analytics and keeps the screen', async () => {
    eventGroupsCalls.detach.mockRejectedValue(FAILURE);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderEventGroups('en', 'detail');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Try again.'));
    expect(capture).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('a group that is gone or dissolved reads as not found with a way back', () => {
    resetEventGroups({ detail: null });
    renderEventGroups('en', 'detail');
    expect(screen.getByText('This group no longer exists or was dissolved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to groups' })).toBeInTheDocument();
  });

  it('EN and ID carry the same event-group keys, and the ID tab renders', () => {
    const keys = (m: Record<string, unknown>) => Object.keys(m.ModeratorToolsPage as object).filter((k) => k.startsWith('eventGroups')).sort();
    expect(keys(idMessages)).toEqual(keys(enMessages));
    expect(keys(enMessages).length).toBeGreaterThanOrEqual(19);
    renderEventGroups('id');
    expect(screen.getByText('Menunggu tinjauan')).toBeInTheDocument();
    expect(screen.getByText('2 anggota')).toBeInTheDocument();
  });
});
