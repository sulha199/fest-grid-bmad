import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import { useQueryState, parseAsString } from 'nuqs';
import { EventGroupKind, EventGroupSource } from '@/generated/graphql';
import { KIND_KEY, SOURCE_KEY } from './event-groups-format';
import { ACTIVITY_DETAIL, DETAIL, FAILURE, GROUP_ID, LIST_GROUP, LIST_GROUP_2, OTHER_GROUP_ID, eventGroupsCalls, eventGroupsState, renderEventGroups, resetEventGroups } from '@/a11y/event-groups-support';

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
    const link = screen.getByRole('link', { name: 'Sample Run One, Event page, opens in a new tab' });
    expect(link).toHaveAttribute('href', '/en/events/sample-run-one');
    expect(link).toHaveTextContent(/^Sample Run One/);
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
    expect(screen.getByRole('link', { name: 'Sample Main, Event page, opens in a new tab' })).toHaveAttribute('href', '/en/events/sample-main');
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

  it('EN and ID carry the same keys and the same placeholders in the whole ModeratorToolsPage namespace, and the ID tab renders', () => {
    const ns = (m: Record<string, unknown>) => m.ModeratorToolsPage as Record<string, string>;
    const keys = (m: Record<string, unknown>) => Object.keys(ns(m)).sort();
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
    expect(keys(idMessages)).toEqual(keys(enMessages));
    for (const key of keys(enMessages)) expect(placeholders(ns(idMessages)[key]), key).toEqual(placeholders(ns(enMessages)[key]));
    expect(keys(enMessages).filter((k) => k.startsWith('eventGroups'))).toEqual([
      'eventGroupsAnchor', 'eventGroupsBack', 'eventGroupsCancel', 'eventGroupsChangeKind', 'eventGroupsChangedElsewhere', 'eventGroupsDescription', 'eventGroupsDetach', 'eventGroupsDetached',
      'eventGroupsDissolve', 'eventGroupsDissolveConfirmBody', 'eventGroupsDissolveConfirmTitle', 'eventGroupsDissolved', 'eventGroupsEmpty', 'eventGroupsErrorGeneric',
      'eventGroupsKindActivity', 'eventGroupsKindChanged', 'eventGroupsKindProgramme', 'eventGroupsKindSeries', 'eventGroupsLoading', 'eventGroupsMarkReviewed',
      'eventGroupsMemberCount', 'eventGroupsMembersHeading', 'eventGroupsMembersHidden', 'eventGroupsNoMembers', 'eventGroupsNotFound', 'eventGroupsOpensInNewTab', 'eventGroupsRename', 'eventGroupsRenameError',
      'eventGroupsRenameLabel', 'eventGroupsRenamed', 'eventGroupsRetry', 'eventGroupsReviewed', 'eventGroupsSourceActivityType', 'eventGroupsSourceProgrammeTitle',
      'eventGroupsSourceSeriesContainment', 'eventGroupsSourceSeriesCrossAccount', 'eventGroupsSourceSeriesExact', 'eventGroupsTabLabel', 'eventGroupsUnknownValue', 'eventGroupsViewEvent',
      'eventGroupsWaitingForReview',
    ]);
    expect(ns(idMessages).pageDescription).toContain('grup event');
    renderEventGroups('id');
    expect(screen.getByText('Menunggu tinjauan')).toBeInTheDocument();
    expect(screen.getByText('2 anggota')).toBeInTheDocument();
  });

  describe('round 4 follow-up (the review patches of part B)', () => {
    it('lists the groups in the order the API gives (newest first) and carries the privacy class on the screen', () => {
      resetEventGroups({ list: [LIST_GROUP_2, LIST_GROUP] });
      renderEventGroups('en');
      const names = screen.getAllByRole('button').map((b) => b.textContent);
      expect(names.indexOf('Sample Fest')).toBeLessThan(names.indexOf('Sample Run'));
      expect(screen.getByRole('button', { name: 'Sample Run' }).closest('.ph-no-capture')).not.toBeNull();
      cleanup();
      renderEventGroups('en', 'detail');
      expect(screen.getByLabelText('Group name').closest('.ph-no-capture')).not.toBeNull();
    });

    it('pages with Next and Previous, and an empty later page shows the notice with Previous still there', async () => {
      resetEventGroups({ hasNextPage: true, page2: [{ ...LIST_GROUP_2, id: 'g3', name: 'Sample Third' }] });
      renderEventGroups('en');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByRole('button', { name: 'Sample Third' })).toBeInTheDocument();
      expect(eventGroupsCalls.listQuery).toHaveBeenLastCalledWith(10, '2');
      await user.click(screen.getByRole('button', { name: 'Previous' }));
      expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
      cleanup();
      resetEventGroups({ hasNextPage: true, page2: [] });
      renderEventGroups('en');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Nothing is left on this page. Use Previous to go back.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Previous' })).toBeInTheDocument();
    });

    it('a window with an unreadable date shows it as text instead of crashing the list', () => {
      resetEventGroups({ list: [{ ...LIST_GROUP, windowStartDate: 'garbage', windowEndDate: '2026-06-14' }] });
      renderEventGroups('en');
      expect(screen.getByText(/garbage – Jun 14, 2026/)).toBeInTheDocument();
    });

    it('the detail error and the detail skeleton have a Back control, and Try again refetches the detail, not the list', async () => {
      resetEventGroups({ error: FAILURE });
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
      expect(eventGroupsCalls.refetchDetail).toHaveBeenCalled();
      expect(eventGroupsCalls.refetchList).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Back to groups' }));
      cleanup();
      resetEventGroups({ isLoading: true });
      renderEventGroups('en', 'detail');
      expect(screen.getByRole('status', { name: 'Loading groups' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Back to groups' })).toBeInTheDocument();
    });

    it('a name typed for one group is not shown, or sent, for another when ?group= changes', async () => {
      const Probe = () => {
        const [, setGroup] = useQueryState('group', parseAsString);
        return <button onClick={() => void setGroup(OTHER_GROUP_ID)}>probe-go-other</button>;
      };
      renderEventGroups('en', 'detail', <Probe />);
      const user = userEvent.setup();
      await user.clear(screen.getByLabelText('Group name'));
      await user.type(screen.getByLabelText('Group name'), 'Draft for A');
      await user.click(screen.getByRole('button', { name: 'probe-go-other' }));
      await waitFor(() => expect(screen.getByLabelText('Group name')).toHaveValue('Sample Fest'));
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      expect(eventGroupsCalls.rename).not.toHaveBeenCalled();
    });

    it('Dissolve and a dissolving detach refetch the list only, leave at once, and the announcement is still spoken', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
      expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
      expect(eventGroupsCalls.refetchList).toHaveBeenCalled();
      expect(eventGroupsCalls.refetchDetail).not.toHaveBeenCalled();
      cleanup();
      eventGroupsCalls.refetchList.mockClear();
      eventGroupsCalls.detach.mockResolvedValue({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
      expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
      expect(eventGroupsCalls.refetchDetail).not.toHaveBeenCalled();
      expect(eventGroupsCalls.refetchList).toHaveBeenCalled();
      expect(screen.getByTestId('event-groups-live')).toHaveTextContent('Event detached.');
    });

    it('every control stays disabled until the refetch after an action has finished', async () => {
      let finishRefetch: (v: unknown) => void = () => {};
      renderEventGroups('en', 'detail');
      eventGroupsCalls.refetchList.mockReturnValue(new Promise((resolve) => { finishRefetch = resolve; }));
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Mark reviewed' }));
      await waitFor(() => expect(eventGroupsCalls.markReviewed).toHaveBeenCalled());
      await waitFor(() => expect(eventGroupsCalls.refetchList).toHaveBeenCalled());
      expect(screen.getByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detach: Sample Run One' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Dissolve group' })).toBeDisabled();
      expect(screen.getByLabelText('Change kind')).toBeDisabled();
      finishRefetch({ isError: false });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled());
    });

    it('a failed action refreshes the detail and the list, so another moderator\'s change is seen', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      eventGroupsCalls.detach.mockRejectedValue(FAILURE);
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
      await waitFor(() => expect(eventGroupsCalls.refetchDetail).toHaveBeenCalled());
      expect(eventGroupsCalls.refetchList).toHaveBeenCalled();
      spy.mockRestore();
    });

    it.each([
      ['rename', async (user: ReturnType<typeof userEvent.setup>) => {
        await user.type(screen.getByLabelText('Group name'), ' 2');
        await user.click(screen.getByRole('button', { name: 'Rename' }));
      }, () => eventGroupsCalls.rename],
      ['change kind', (user: ReturnType<typeof userEvent.setup>) => user.selectOptions(screen.getByLabelText('Change kind'), 'PROGRAMME'), () => eventGroupsCalls.changeKind],
      ['mark reviewed', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Mark reviewed' })), () => eventGroupsCalls.markReviewed],
      ['dissolve', async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
      }, () => eventGroupsCalls.dissolve],
    ])('a failed %s shows the generic toast, fires no analytics, closes the dialog and keeps the screen', async (_name, act, mock) => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mock().mockRejectedValue(FAILURE);
      renderEventGroups('en', 'detail');
      await act(userEvent.setup());
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Try again.'));
      expect(capture).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
      spy.mockRestore();
    });

    it('renaming to the unchanged name sends nothing, announces nothing and fires no analytics', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Group name'), '  ');
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      expect(eventGroupsCalls.rename).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
      expect(screen.getByTestId('event-groups-live')).toHaveTextContent('');
    });

    it('the rename length counts characters, not UTF-16 units: 120 emoji pass, 121 are refused', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      const input = screen.getByLabelText('Group name');
      // `maxLength` (240 units) cuts a typed or pasted 121st emoji, so the 121-character value is set directly, as a script or a past value could.
      fireEvent.change(input, { target: { value: '😀'.repeat(121) } });
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      expect(eventGroupsCalls.rename).not.toHaveBeenCalled();
      expect(screen.getByText('Enter a name of 1 to 120 characters.')).toBeInTheDocument();
      await user.clear(input);
      await user.paste('😀'.repeat(120));
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      await waitFor(() => expect(eventGroupsCalls.rename).toHaveBeenCalledWith({ id: GROUP_ID, name: '😀'.repeat(120) }));
    });

    it('the rename error also has its dark-theme colour', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.clear(screen.getByLabelText('Group name'));
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      expect(screen.getByText('Enter a name of 1 to 120 characters.')).toHaveClass('text-destructive', 'dark:text-red-400');
    });
  });

  describe('round 2 of part B follow-up (the review patches)', () => {
    const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

    it('a failed background refetch after a successful action keeps the detail and the typed draft, and says so in a toast', async () => {
      const spy = quiet();
      eventGroupsCalls.refetchDetail.mockImplementation(async () => {
        eventGroupsState.detailRefetchError = true;
        return { isError: true };
      });
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Group name'), ' draft');
      await user.click(screen.getByRole('button', { name: 'Mark reviewed' }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Try again.'));
      expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
      expect(screen.getByLabelText('Group name')).toHaveValue('Sample Run draft');
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      spy.mockRestore();
    });

    it('an analytics call that throws does not turn a successful action into a failed one', async () => {
      const spy = quiet();
      capture.mockImplementation(() => { throw new Error('blocked'); });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      expect(await screen.findByText('Event detached.')).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
      expect(eventGroupsCalls.refetchDetail).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('two activations in the same tick send one mutation (rename form, dissolve Confirm)', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      const input = screen.getByLabelText('Group name');
      await user.type(input, ' 2');
      const form = input.closest('form') as HTMLFormElement;
      // One `act` for both: React renders between two separate `fireEvent` calls, which would hide the stale `working` of the closure.
      act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
      });
      await waitFor(() => expect(eventGroupsCalls.rename).toHaveBeenCalledTimes(1));
      await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
      const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' });
      act(() => {
        fireEvent.click(confirm);
        fireEvent.click(confirm);
      });
      await waitFor(() => expect(eventGroupsCalls.dissolve).toHaveBeenCalledTimes(1));
    });

    it('a dissolved group drops its cached detail (Dissolve and a dissolving detach); an ordinary detach does not', async () => {
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      await screen.findByText('Event detached.');
      expect(eventGroupsCalls.dropDetail).not.toHaveBeenCalled();
      cleanup();
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
      await waitFor(() => expect(eventGroupsCalls.dropDetail).toHaveBeenCalledWith(GROUP_ID));
      cleanup();
      eventGroupsCalls.dropDetail.mockClear();
      eventGroupsCalls.detach.mockResolvedValue({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run One' }));
      await waitFor(() => expect(eventGroupsCalls.dropDetail).toHaveBeenCalledWith(GROUP_ID));
    });

    it('every control is disabled while the detail is fetching (a cached detail shown first)', () => {
      resetEventGroups({ detailFetching: true });
      renderEventGroups('en', 'detail');
      for (const name of ['Mark reviewed', 'Rename', 'Dissolve group', 'Detach: Sample Run One']) expect(screen.getByRole('button', { name })).toBeDisabled();
      expect(screen.getByLabelText('Change kind')).toBeDisabled();
    });

    it('the rename error is an alert, so it is announced without moving focus', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.clear(screen.getByLabelText('Group name'));
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a name of 1 to 120 characters.');
    });

    it('a group opened from the list that turns out to be gone puts focus on a heading, not on <body>', async () => {
      resetEventGroups({ detail: null });
      renderEventGroups('en');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Sample Run' }));
      const heading = await screen.findByRole('heading', { name: 'Event groups', level: 2 });
      await waitFor(() => expect(heading).toHaveFocus());
    });

    it('Back while the list is still loading focuses the list heading at once, and the list arriving later does not pull focus back', async () => {
      const Probe = () => {
        const [, setX] = useQueryState('x', parseAsString);
        return <button onClick={() => void setX('1')}>probe-rerender</button>;
      };
      resetEventGroups({ isLoading: true });
      const view = renderEventGroups('en', 'detail', <Probe />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Back to groups' }));
      const heading = await screen.findByRole('heading', { name: 'Event groups', level: 2 });
      await waitFor(() => expect(heading).toHaveFocus());
      // The moderator moves on to another control; then the list arrives through a real re-render.
      const probe = screen.getByRole('button', { name: 'probe-rerender' });
      probe.focus();
      resetEventGroups();
      await user.click(probe);
      expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
      expect(probe).toHaveFocus();
      view.unmount();
    });

    it('a late Dissolve of group A does not close group B that the moderator opened meanwhile', async () => {
      const Probe = () => {
        const [, setGroup] = useQueryState('group', parseAsString);
        return <button onClick={() => void setGroup(OTHER_GROUP_ID)}>probe-go-other</button>;
      };
      let finish: (v: unknown) => void = () => {};
      eventGroupsCalls.dissolve.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      renderEventGroups('en', 'detail', <Probe />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
      await waitFor(() => expect(eventGroupsCalls.dissolve).toHaveBeenCalled());
      fireEvent.click(screen.getByText('probe-go-other'));
      expect(await screen.findByRole('heading', { name: 'Sample Fest', level: 2 })).toBeInTheDocument();
      await act(async () => finish({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 }));
      expect(screen.getByRole('heading', { name: 'Sample Fest', level: 2 })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sample Run' })).not.toBeInTheDocument();
    });

    it('a background refetch after the first load (window focus) leaves the controls enabled', async () => {
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled();
      eventGroupsState.detailFetching = true;
      await user.type(screen.getByLabelText('Group name'), ' 2');
      for (const name of ['Mark reviewed', 'Rename', 'Dissolve group', 'Detach: Sample Run One']) expect(screen.getByRole('button', { name })).toBeEnabled();
      expect(screen.getByLabelText('Change kind')).toBeEnabled();
    });

    it('a rename or kind change whose refetch fails writes the saved value into the cache first', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      eventGroupsCalls.rename.mockResolvedValue({ id: GROUP_ID, name: 'Saved Name' });
      eventGroupsCalls.changeKind.mockResolvedValue({ id: GROUP_ID, kind: 'PROGRAMME' });
      eventGroupsCalls.refetchDetail.mockResolvedValue({ isError: true });
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Group name'), ' 2');
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      await waitFor(() => expect(eventGroupsCalls.patchDetail).toHaveBeenCalledWith(GROUP_ID, { name: 'Saved Name' }));
      await user.selectOptions(screen.getByLabelText('Change kind'), 'PROGRAMME');
      await waitFor(() => expect(eventGroupsCalls.patchDetail).toHaveBeenCalledWith(GROUP_ID, { kind: 'PROGRAMME' }));
      spy.mockRestore();
    });

    it('a kind the screen has no choice for is shown as the select\'s current value, disabled', () => {
      resetEventGroups({ detail: { ...DETAIL, kind: 'FUTURE_KIND' } });
      renderEventGroups('en', 'detail');
      const select = screen.getByLabelText('Change kind');
      expect(select).toHaveValue('FUTURE_KIND');
      expect(within(select).getByRole('option', { name: 'Other (FUTURE_KIND)' })).toBeDisabled();
    });

    it('after a successful Retry focus is on the heading, not on <body>', async () => {
      resetEventGroups({ error: FAILURE });
      renderEventGroups('en', 'detail');
      eventGroupsCalls.refetchDetail.mockImplementation(async () => {
        eventGroupsState.error = null;
        return { isError: false };
      });
      await userEvent.setup().click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
      const heading = await screen.findByRole('heading', { name: 'Sample Run', level: 2 });
      await waitFor(() => expect(heading).toHaveFocus());
    });

    it('a detach answered for another group hands focus to the heading', async () => {
      eventGroupsCalls.detach.mockResolvedValue({ id: OTHER_GROUP_ID, status: 'ACTIVE', memberCount: 1 });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toHaveFocus());
    });

    it('a failed action whose refresh removes the clicked row hands focus to the heading, and one that leaves its control keeps focus there', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      eventGroupsCalls.detach.mockRejectedValue(FAILURE);
      eventGroupsCalls.refetchDetail.mockImplementation(async () => {
        eventGroupsState.detail = { ...DETAIL, members: [DETAIL.members[0]] };
        return { isError: false };
      });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toHaveFocus());
      cleanup();
      resetEventGroups();
      eventGroupsCalls.rename.mockRejectedValue(FAILURE);
      renderEventGroups('en', 'detail');
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Group name'), ' 2');
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled());
      expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).not.toHaveFocus();
      spy.mockRestore();
    });

    it('a detach answered for ANOTHER group does not act on the open one: it refreshes, tells the moderator, and reports the answer\'s group', async () => {
      eventGroupsCalls.detach.mockResolvedValue({ id: OTHER_GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This group was changed by someone else. The screen was refreshed.'));
      expect(capture).toHaveBeenCalledWith('moderator_event_group_detached', { groupId: OTHER_GROUP_ID, eventId: 'e2', groupDissolved: true });
      expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
      expect(eventGroupsCalls.refetchDetail).toHaveBeenCalled();
      expect(eventGroupsCalls.dropDetail).not.toHaveBeenCalled();
    });

    it('a detach with no answer is handled like a mismatch and does not crash', async () => {
      eventGroupsCalls.detach.mockResolvedValue(null);
      renderEventGroups('en', 'detail');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This group was changed by someone else. The screen was refreshed.'));
      expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
    });

    it('every kind and source the API defines has a key, and a value without one reads "Other (CODE)" instead of breaking the list and the detail', () => {
      expect(Object.keys(KIND_KEY).sort()).toEqual(Object.values(EventGroupKind).sort());
      expect(Object.keys(SOURCE_KEY).sort()).toEqual(Object.values(EventGroupSource).sort());
      resetEventGroups({ list: [{ ...LIST_GROUP, kind: 'FUTURE_KIND', source: 'FUTURE_SOURCE' }], detail: { ...DETAIL, kind: 'FUTURE_KIND', source: 'FUTURE_SOURCE' } });
      renderEventGroups('en');
      expect(screen.getByText('Other (FUTURE_KIND)')).toBeInTheDocument();
      expect(screen.getByText('Other (FUTURE_SOURCE)')).toBeInTheDocument();
      cleanup();
      renderEventGroups('en', 'detail');
      // The badge and the select's disabled current-value option.
      expect(screen.getAllByText('Other (FUTURE_KIND)')).toHaveLength(2);
    });

    it('a group with no members left says so (and can still be dissolved); a shorter list than the count carries a hint', () => {
      resetEventGroups({ detail: { ...DETAIL, members: [] } });
      renderEventGroups('en', 'detail');
      expect(screen.getByText(/No member is left in this group/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Dissolve group' })).toBeEnabled();
      cleanup();
      resetEventGroups({ detail: { ...DETAIL, members: [DETAIL.members[0]] } });
      renderEventGroups('en', 'detail');
      expect(screen.getByText(/Some members are no longer available/)).toBeInTheDocument();
      expect(screen.queryByText(/No member is left/)).not.toBeInTheDocument();
      cleanup();
      resetEventGroups();
      renderEventGroups('en', 'detail');
      expect(screen.queryByText(/Some members are no longer available/)).not.toBeInTheDocument();
    });

    it('while the list shows placeholder data it is dimmed and its pagination is disabled', () => {
      resetEventGroups({ placeholder: true, hasNextPage: true });
      renderEventGroups('en');
      expect(screen.getByRole('button', { name: 'Sample Run' }).closest('.opacity-60')).not.toBeNull();
      expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
    });
  });
});
