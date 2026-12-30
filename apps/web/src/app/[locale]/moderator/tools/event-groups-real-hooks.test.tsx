import '@testing-library/jest-dom/vitest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { graphqlClient } from '@/lib/graphql-client';
import { DETAIL, GROUP_ID, LIST_GROUP, LIST_GROUP_2, renderEventGroups } from '@/a11y/event-groups-support';

/**
 * Story 13.1 part B, review follow-up: the screen over the REAL hooks module (`event-groups-hooks.ts`: query keys, `enabled` gating,
 * `keepPreviousData`, the generated mutation hooks and their field names) with only `graphqlClient.request` and the moderator guard replaced.
 * The other test file mocks the hooks module whole, so a wrong generated-hook name or a wrong argument would pass there.
 * Fictional fixtures only.
 */
const auth = vi.hoisted(() => ({ status: 'authorized' as string }));
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: { request: vi.fn() } }));
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: auth.status }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const capture = vi.fn();
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }));
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

type Call = { op: string; variables: Record<string, unknown> | undefined };
const calls: Call[] = [];
/** Per-operation answers; a function may return a promise (held requests) or throw. */
let answers: Record<string, (variables: any, count: number) => unknown> = {};
const count = (op: string) => calls.filter((c) => c.op === op).length;
const lastOf = (op: string) => calls.filter((c) => c.op === op).at(-1)?.variables;

const connection = (nodes: unknown[], hasNextPage = false) => ({
  moderatorEventGroups: { edges: nodes.map((node, i) => ({ node, cursor: `c${i + 1}` })), pageInfo: { hasNextPage, endCursor: nodes.length ? `c${nodes.length}` : null } },
});

beforeEach(() => {
  auth.status = 'authorized';
  calls.length = 0;
  capture.mockReset();
  vi.mocked(toast.error).mockReset();
  answers = {
    ModeratorEventGroups: () => connection([LIST_GROUP, LIST_GROUP_2]),
    ModeratorEventGroup: () => ({ moderatorEventGroup: DETAIL }),
    DetachEventFromGroup: () => ({ detachEventFromGroup: { id: GROUP_ID, status: 'ACTIVE', memberCount: 1 } }),
    RenameEventGroup: () => ({ renameEventGroup: { id: GROUP_ID, name: 'x' } }),
    ChangeEventGroupKind: () => ({ changeEventGroupKind: { id: GROUP_ID, kind: 'PROGRAMME' } }),
    DissolveEventGroup: () => ({ dissolveEventGroup: { id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 } }),
    MarkEventGroupReviewed: () => ({ markEventGroupReviewed: { id: GROUP_ID, needsReview: false } }),
  };
  vi.mocked(graphqlClient.request).mockImplementation(((arg: any) => {
    const op = /(?:query|mutation)\s+(\w+)/.exec(String(arg.document))?.[1] ?? 'unknown';
    calls.push({ op, variables: arg.variables });
    try {
      return Promise.resolve(answers[op]?.(arg.variables, calls.filter((c) => c.op === op).length));
    } catch (err) {
      return Promise.reject(err);
    }
  }) as never);
});
afterEach(cleanup);

describe('Event groups tab over the real hooks (Story 13.1 part B)', () => {
  it('asks for the first page with the page size and no cursor, and shows what the API answers', async () => {
    renderEventGroups('en');
    expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
    expect(lastOf('ModeratorEventGroups')).toEqual({ first: 10, after: undefined });
    expect(count('ModeratorEventGroup')).toBe(0);
  });

  it('a moderator who is not (yet) authorised sends no request at all', async () => {
    for (const status of ['loading', 'unauthorized', 'unauthenticated']) {
      auth.status = status;
      const { unmount } = renderEventGroups('en');
      await new Promise((r) => setTimeout(r, 20));
      expect(calls, status).toEqual([]);
      expect(screen.queryByRole('button', { name: 'Sample Run' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('an open group (?group=) fetches that group only, by id, and not the list', async () => {
    renderEventGroups('en', 'detail');
    expect(await screen.findByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
    expect(lastOf('ModeratorEventGroup')).toEqual({ id: GROUP_ID });
    expect(count('ModeratorEventGroups')).toBe(0);
  });

  it('each action calls its own mutation with its own arguments, and reads its own answer field', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Sample Run', level: 2 });

    await user.click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
    await screen.findByText('Event detached.');
    expect(lastOf('DetachEventFromGroup')).toEqual({ eventId: 'e2' });

    await user.type(screen.getByLabelText('Group name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(lastOf('RenameEventGroup')).toEqual({ id: GROUP_ID, name: 'Sample Run 2' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled());

    await user.selectOptions(screen.getByLabelText('Change kind'), 'PROGRAMME');
    await waitFor(() => expect(lastOf('ChangeEventGroupKind')).toEqual({ id: GROUP_ID, kind: 'PROGRAMME' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() => expect(lastOf('MarkEventGroupReviewed')).toEqual({ id: GROUP_ID }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
    await waitFor(() => expect(lastOf('DissolveEventGroup')).toEqual({ id: GROUP_ID }));
    expect(capture).toHaveBeenCalledWith('moderator_event_group_dissolved', { groupId: GROUP_ID, memberCount: 2 });
    expect(await screen.findByRole('button', { name: 'Sample Run' })).toBeInTheDocument();
  });

  it('keeps the previous page on screen, dimmed and with Next off, while the next page loads', async () => {
    let release: (v: unknown) => void = () => {};
    answers.ModeratorEventGroups = (variables) =>
      variables.after
        ? new Promise((resolve) => { release = resolve; })
        : connection([LIST_GROUP, LIST_GROUP_2], true);
    renderEventGroups('en');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastOf('ModeratorEventGroups')).toEqual({ first: 10, after: 'c2' }));
    const row = screen.getByRole('button', { name: 'Sample Run' });
    expect(row.closest('.opacity-60')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
    await act(async () => release(connection([{ ...LIST_GROUP_2, id: 'g3', name: 'Sample Third' }])));
    expect(await screen.findByRole('button', { name: 'Sample Third' })).toBeInTheDocument();
  });

  it('a successful action whose detail refetch then fails keeps the detail (data stays), tells the moderator, and the draft survives', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.ModeratorEventGroup = (_v, n) => {
      if (n > 1) throw new Error('network');
      return { moderatorEventGroup: DETAIL };
    };
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Sample Run', level: 2 });
    await user.type(screen.getByLabelText('Group name'), ' draft');
    await user.click(screen.getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Try again.'));
    expect(screen.getByRole('heading', { name: 'Sample Run', level: 2 })).toBeInTheDocument();
    expect(screen.getByLabelText('Group name')).toHaveValue('Sample Run draft');
    expect(capture).toHaveBeenCalledWith('moderator_event_group_reviewed', { groupId: GROUP_ID });
    spy.mockRestore();
  });

  it('a rename and a kind change whose detail refetch fails still show what the server saved (the answer is written to the cache first)', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.ModeratorEventGroup = (_v, n) => {
      if (n > 1) throw new Error('network');
      return { moderatorEventGroup: DETAIL };
    };
    answers.RenameEventGroup = (v) => ({ renameEventGroup: { id: v.id, name: v.name } });
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Sample Run', level: 2 });
    await user.clear(screen.getByLabelText('Group name'));
    await user.type(screen.getByLabelText('Group name'), 'Saved Name');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Saved Name', level: 2 })).toBeInTheDocument();
    expect(screen.getByLabelText('Group name')).toHaveValue('Saved Name');
    await waitFor(() => expect(screen.getByLabelText('Change kind')).toBeEnabled());
    await user.selectOptions(screen.getByLabelText('Change kind'), 'PROGRAMME');
    await waitFor(() => expect(lastOf('ChangeEventGroupKind')).toEqual({ id: GROUP_ID, kind: 'PROGRAMME' }));
    await waitFor(() => expect(screen.getByLabelText('Change kind')).toHaveValue('PROGRAMME'));
    spy.mockRestore();
  });

  it('after Dissolve the cached detail is gone: reopening the group shows the loading state, never the old ACTIVE detail with live buttons', async () => {
    renderEventGroups('en');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sample Run' }));
    await screen.findByRole('heading', { name: 'Sample Run', level: 2 });
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dissolve group' }));
    await screen.findByRole('button', { name: 'Sample Run' });
    // The group is open again (link or browser Back) and its detail request is slow.
    answers.ModeratorEventGroup = () => new Promise(() => {});
    await user.click(screen.getByRole('button', { name: 'Sample Run' }));
    expect(await screen.findByRole('status', { name: 'Loading groups' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dissolve group' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Detach/ })).not.toBeInTheDocument();
  });

  it('two activations in one tick send one mutation through the real mutation hook', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    const input = await screen.findByLabelText('Group name');
    await user.type(input, ' 2');
    const form = input.closest('form') as HTMLFormElement;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(count('RenameEventGroup')).toBe(1));
  });
});
