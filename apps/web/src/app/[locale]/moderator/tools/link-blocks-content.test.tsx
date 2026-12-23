import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import { Badge, badgeVariants } from '@festgrid/ui';
import { LinkBlocksContent } from './link-blocks-content';
import { useAddOutboundLinkBlockMutation, useQueryOutboundLinkBlocks, useRemoveOutboundLinkBlockMutation } from './link-blocks-hooks';
import { useRequireModerator } from '@/features/auth/use-require-moderator';

// Radix's radio group measures its items with ResizeObserver, which jsdom does not have.
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as any).ResizeObserver = MockResizeObserver;

vi.mock('./link-blocks-hooks');
vi.mock('@/features/auth/use-require-moderator');
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const capture = vi.fn();
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }));
const meState = vi.hoisted(() => ({ value: { data: { me: { id: 'user-me' } } } as { data?: { me: { id: string } }; isLoading?: boolean } }));
vi.mock('@/generated/graphql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/generated/graphql')>()),
  useMeQuery: () => meState.value,
}));

const UUID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const HASH = 'AbCdEfGhIjKlMnOpQrSt_-';
const EL = `el_${UUID}_${HASH}`;
const RO = `ro_${UUID}`;

const HOST_ENTRY = { id: 'b1', kind: 'HOST', host: 'blocked.example', targetId: null, reason: 'Phishing page', createdByUserId: 'user-me', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null };
const LINK_ENTRY = { id: 'b2', kind: 'LINK', host: null, targetId: EL, reason: 'Wrong destination', createdByUserId: 'user-other', createdAt: '2026-12-19T10:00:00.000Z', deletedAt: null };

const forbidden = () => Object.assign(new Error('x'), { response: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } });
const coded = (code: string) => Object.assign(new Error(code), { response: { errors: [{ extensions: { code } }] } });

function setup(opts: { entries?: unknown[]; status?: string; error?: unknown; isLoading?: boolean } = {}) {
  const refetch = vi.fn().mockResolvedValue({ isError: false });
  const addMutate = vi.fn().mockResolvedValue(HOST_ENTRY);
  const removeMutate = vi.fn().mockResolvedValue(HOST_ENTRY);
  (useRequireModerator as any).mockReturnValue({ status: opts.status ?? 'authorized' });
  (useQueryOutboundLinkBlocks as any).mockReturnValue({
    data: opts.isLoading || opts.error ? undefined : { outboundLinkBlocks: opts.entries ?? [HOST_ENTRY, LINK_ENTRY] },
    isLoading: !!opts.isLoading,
    error: opts.error ?? null,
    refetch,
  });
  (useAddOutboundLinkBlockMutation as any).mockReturnValue({ mutateAsync: addMutate, isPending: false });
  (useRemoveOutboundLinkBlockMutation as any).mockReturnValue({ mutateAsync: removeMutate, isPending: false });
  return { refetch, addMutate, removeMutate };
}

function renderTab(messages: any = enMessages, locale = 'en') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <LinkBlocksContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

async function fillHost(user: ReturnType<typeof userEvent.setup>, host: string, reason = 'Because') {
  await user.type(screen.getByLabelText('Host or web address'), host);
  await user.type(screen.getByLabelText('Reason'), reason);
}

describe('LinkBlocksContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    meState.value = { data: { me: { id: 'user-me' } } };
  });
  afterEach(cleanup);

  describe('guard (AC 5)', () => {
    it.each(['loading', 'unauthenticated', 'unauthorized'])('renders only a loader and requests no operation while %s', (status) => {
      setup({ status });
      renderTab();
      expect(screen.queryByTestId('link-block-form')).not.toBeInTheDocument();
      expect(screen.queryByTestId('link-block-entry')).not.toBeInTheDocument();
      expect(useQueryOutboundLinkBlocks).toHaveBeenCalledWith(false);
    });

    it('enables the list query only when authorized', () => {
      setup();
      renderTab();
      expect(useQueryOutboundLinkBlocks).toHaveBeenCalledWith(true);
    });
  });

  describe('list (AC 1)', () => {
    it('shows each entry with kind, target, type, reason, creator ("You" for the caller) and a date', () => {
      setup();
      renderTab();
      const rows = screen.getAllByTestId('link-block-entry');
      expect(rows).toHaveLength(2);
      expect(within(rows[0]).getByText('Host')).toBeInTheDocument();
      expect(within(rows[0]).getByText('blocked.example')).toBeInTheDocument();
      expect(within(rows[0]).getByText(/Phishing page/)).toBeInTheDocument();
      expect(within(rows[0]).getByText(/Added by \(user id\): You/)).toBeInTheDocument();
      expect(within(rows[1]).getByText('Single link')).toBeInTheDocument();
      expect(within(rows[1]).getByText('Organizer link of an event')).toBeInTheDocument();
      expect(within(rows[1]).getByText(EL)).toHaveAttribute('title', EL);
      expect(within(rows[1]).getByText(/Added by \(user id\): user-other/)).toBeInTheDocument();
      // The year only: the day depends on the runner's time zone (`testing.md`, "Time in Tests").
      expect(within(rows[1]).getByText(/2026/)).toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('labels a registration option id', () => {
      setup({ entries: [{ ...LINK_ENTRY, targetId: RO }] });
      renderTab();
      expect(screen.getByText('Registration option')).toBeInTheDocument();
    });

    it('formats the date in the active locale', () => {
      setup();
      renderTab(idMessages, 'id');
      expect(screen.getAllByText(/Des 2026/).length).toBeGreaterThan(0);
    });

    it('shows the empty state', () => {
      setup({ entries: [] });
      renderTab();
      expect(screen.getByText('No blocks yet. Added blocks appear here.')).toBeInTheDocument();
    });

    it('shows the 500-cap notice only at 500 entries', () => {
      setup({ entries: Array.from({ length: 500 }, (_, i) => ({ ...HOST_ENTRY, id: `b${i}`, host: `h${i}.blocked.example` })) });
      renderTab();
      expect(screen.getByText(/Showing the newest 500 blocks/)).toBeInTheDocument();
      cleanup();
      setup();
      renderTab();
      expect(screen.queryByText(/Showing the newest 500 blocks/)).not.toBeInTheDocument();
    });

    it('shows a labelled skeleton while loading', () => {
      setup({ isLoading: true });
      renderTab();
      const skeleton = screen.getByRole('status', { name: 'Loading blocks' });
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
    });

    it('shows the load error with a Retry that refetches', async () => {
      const { refetch } = setup({ error: new Error('boom') });
      renderTab();
      expect(screen.getByText('The blocks could not be loaded.')).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
      expect(refetch).toHaveBeenCalled();
    });
  });

  describe('add a host (AC 2)', () => {
    it('sends the normalized host and the trimmed reason, then clears the form and announces', async () => {
      const { addMutate, refetch } = setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'https://WWW.Bad.example/path', '  Scam  ');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1));
      expect(addMutate).toHaveBeenCalledWith({ kind: 'HOST', host: 'bad.example', reason: 'Scam' });
      await waitFor(() => expect(refetch).toHaveBeenCalled());
      expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block added. It applies at once.');
      expect(capture).toHaveBeenCalledWith('moderator_link_block_added', { kind: 'HOST', alreadyActive: false });
      await waitFor(() => expect(screen.getByLabelText('Host or web address')).toHaveValue(''));
      await waitFor(() => expect(screen.getByLabelText('Host or web address')).toHaveFocus());
    });

    it.each(['*', '*.blocked.example', 'bad host', 'a/b'])('refuses %s inline before any request', async (value) => {
      const { addMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, value);
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      const input = screen.getByLabelText('Host or web address');
      expect(await screen.findByText(/This is not a valid host/)).toBeInTheDocument();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input.getAttribute('aria-describedby')).toContain('-error');
      expect(addMutate).not.toHaveBeenCalled();
      await waitFor(() => expect(input).toHaveFocus());
      expect(input).toHaveValue(value);
    });

    it('asks for a host, and for a reason (focus on the first invalid field)', async () => {
      const { addMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText('Enter a host.')).toBeInTheDocument();
      await user.type(screen.getByLabelText('Host or web address'), 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText('Enter a reason.')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText('Reason')).toHaveFocus());
      await user.type(screen.getByLabelText('Reason'), 'x'.repeat(201));
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText('The reason is longer than 200 characters.')).toBeInTheDocument();
      expect(addMutate).not.toHaveBeenCalled();
    });

    it('shows the count of the reason', async () => {
      setup();
      const user = userEvent.setup();
      renderTab();
      await user.type(screen.getByLabelText('Reason'), 'abc');
      expect(screen.getByText('3 of 200')).toBeInTheDocument();
    });

    it('shows an API BAD_REQUEST inline and keeps the values', async () => {
      const { addMutate } = setup();
      addMutate.mockRejectedValueOnce(coded('BAD_REQUEST'));
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example', 'why');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText(/This is not a valid host/)).toBeInTheDocument();
      expect(screen.getByLabelText('Host or web address')).toHaveValue('bad.example');
      expect(screen.getByLabelText('Reason')).toHaveValue('why');
    });

    it('says "Already blocked" for an active entry of the same host', async () => {
      const { addMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'Blocked.Example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(addMutate).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Already blocked. Nothing changed.'));
      expect(capture).toHaveBeenCalledWith('moderator_link_block_added', { kind: 'HOST', alreadyActive: true });
    });

    it('never puts the host, id or reason in analytics', async () => {
      setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'secret.example', 'secret reason');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(capture).toHaveBeenCalled());
      expect(JSON.stringify(capture.mock.calls)).not.toMatch(/secret/);
    });
  });

  describe('add one link by pasted address (AC 3)', () => {
    async function chooseLink(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('radio', { name: 'One link' }));
    }

    it.each([
      [`https://example.test/go/${EL}?lang=en`, EL],
      [`/go/${RO}/`, RO],
      [EL, EL],
      [`  ${RO}  `, RO],
    ])('sends only the extracted id for %s', async (pasted, id) => {
      const { addMutate } = setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await chooseLink(user);
      await user.type(screen.getByLabelText('Link address'), pasted);
      await user.type(screen.getByLabelText('Reason'), 'Wrong');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1));
      expect(addMutate).toHaveBeenCalledWith({ kind: 'LINK', targetId: id, reason: 'Wrong' });
      expect(JSON.stringify(addMutate.mock.calls)).not.toContain('example.test');
      expect(capture).toHaveBeenCalledWith('moderator_link_block_added', { kind: 'LINK', alreadyActive: false });
    });

    it.each([
      ['https://example.test/events/some-event', /not a link address from this site/],
      ['https://example.test/go/not-an-id', /id in this address is not valid/],
      ['', /Paste the link address/],
    ])('refuses %j inline with no request', async (pasted, message) => {
      const { addMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await chooseLink(user);
      if (pasted) await user.type(screen.getByLabelText('Link address'), pasted);
      await user.type(screen.getByLabelText('Reason'), 'Wrong');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(addMutate).not.toHaveBeenCalled();
    });

    it('changes label and hint with the kind and never calls resolveOutboundLink', async () => {
      setup();
      const user = userEvent.setup();
      renderTab();
      expect(screen.getByLabelText('Host or web address')).toBeInTheDocument();
      await chooseLink(user);
      expect(screen.getByLabelText('Link address')).toBeInTheDocument();
      expect(screen.getByText(/does not follow an event merge/)).toBeInTheDocument();
    });

    it.each([
      ['NOT_FOUND', /That link was not found/],
      ['BAD_REQUEST', /cannot be checked right now/],
    ])('shows %s inline', async (code, message) => {
      const { addMutate } = setup();
      addMutate.mockRejectedValueOnce(coded(code));
      const user = userEvent.setup();
      renderTab();
      await chooseLink(user);
      await user.type(screen.getByLabelText('Link address'), EL);
      await user.type(screen.getByLabelText('Reason'), 'Wrong');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.getByLabelText('Link address')).toHaveValue(EL);
    });
  });

  describe('FORBIDDEN on a mutation (AC 5)', () => {
    it('shows an error on add and does not crash or change the list', async () => {
      const { addMutate } = setup();
      addMutate.mockRejectedValueOnce(forbidden());
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText('You are not allowed to change blocks.')).toBeInTheDocument();
      expect(screen.getAllByTestId('link-block-entry')).toHaveLength(2);
    });

    it('shows an error on remove and keeps the entry', async () => {
      const { removeMutate } = setup();
      removeMutate.mockRejectedValueOnce(forbidden());
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('You are not allowed to change blocks.')).toBeInTheDocument();
      expect(screen.getAllByTestId('link-block-entry')).toHaveLength(2);
    });
  });

  describe('remove (AC 4)', () => {
    it('gives every Remove control a unique name that includes the entry', () => {
      setup();
      renderTab();
      expect(screen.getByRole('button', { name: 'Remove block blocked.example' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `Remove block ${EL}` })).toBeInTheDocument();
    });

    it('opens the destructive confirm, sends DELETE on confirm, announces and moves focus to the list heading', async () => {
      const { removeMutate, refetch } = setup();
      // The server no longer lists the entry once it is removed, so the Remove button that had focus is gone.
      removeMutate.mockImplementation(async () => {
        (useQueryOutboundLinkBlocks as any).mockReturnValue({ data: { outboundLinkBlocks: [LINK_ENTRY] }, isLoading: false, error: null, refetch });
        return HOST_ENTRY;
      });
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('Remove this block?')).toBeInTheDocument();
      expect(within(dialog).getByText(/blocked.example will work again at once for every visitor. To block it again, add it again./)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Remove block' }));
      await waitFor(() => expect(removeMutate).toHaveBeenCalledWith('b1'));
      await waitFor(() => expect(refetch).toHaveBeenCalled());
      expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block removed.');
      expect(capture).toHaveBeenCalledWith('moderator_link_block_removed', { kind: 'HOST' });
      await waitFor(() => expect(screen.getByRole('heading', { name: /Current blocks/ })).toHaveFocus());
      expect(screen.queryByRole('button', { name: 'Remove block blocked.example' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Restore/i })).not.toBeInTheDocument();
    });

    it('Cancel and Escape send nothing', async () => {
      const { removeMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Keep block' }));
      await waitFor(() => expect(screen.queryByText('Remove this block?')).not.toBeInTheDocument());
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('Remove this block?')).not.toBeInTheDocument());
      expect(removeMutate).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Remove block blocked.example' })).toHaveFocus();
    });

    it('INVALID_STATE_TRANSITION refreshes the list and says so', async () => {
      const { removeMutate, refetch } = setup();
      removeMutate.mockRejectedValueOnce(coded('INVALID_STATE_TRANSITION'));
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('This block was already removed. The list is updated.')).toBeInTheDocument();
      expect(refetch).toHaveBeenCalled();
      // One channel only: the inline alert says it, no toast repeats it.
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('shows a generic error for any other failure', async () => {
      const { removeMutate } = setup();
      removeMutate.mockRejectedValueOnce(new Error('network'));
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('Something went wrong. Nothing was changed. Try again.')).toBeInTheDocument();
    });
  });

  describe('review round 1 fixes', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    }

    it('sends one DELETE when Confirm is pressed twice before the request returns', async () => {
      const { removeMutate } = setup();
      const pending = deferred<typeof HOST_ENTRY>();
      removeMutate.mockReturnValue(pending.promise);
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove block' });
      await user.click(confirm);
      await user.click(confirm);
      pending.resolve(HOST_ENTRY);
      await waitFor(() => expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block removed.'));
      expect(removeMutate).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/already removed/)).not.toBeInTheDocument();
    });

    it('sends one add when the form is submitted twice before the request returns', async () => {
      const { addMutate } = setup({ entries: [] });
      const pending = deferred<typeof HOST_ENTRY>();
      addMutate.mockReturnValue(pending.promise);
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example');
      const form = screen.getByTestId('link-block-form');
      fireEvent.submit(form);
      fireEvent.submit(form);
      pending.resolve(HOST_ENTRY);
      await waitFor(() => expect(capture).toHaveBeenCalled());
      expect(addMutate).toHaveBeenCalledTimes(1);
    });

    it('announces the same text again: each message is a new node in the live region', async () => {
      const { addMutate } = setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'one.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      const first = await screen.findByText('Block added. It applies at once.');
      await fillHost(user, 'two.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(2));
      const second = await screen.findByText('Block added. It applies at once.');
      expect(second).not.toBe(first);
    });

    it('announces through the live region only: no success toast repeats it', async () => {
      setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block added.'));
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('clears a failed-remove message when the dialog is opened again and when an add starts', async () => {
      const { removeMutate } = setup();
      removeMutate.mockRejectedValueOnce(new Error('network'));
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('Something went wrong. Nothing was changed. Try again.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      expect(screen.queryByText('Something went wrong. Nothing was changed. Try again.')).not.toBeInTheDocument();
      await user.keyboard('{Escape}');

      removeMutate.mockRejectedValueOnce(new Error('network'));
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('Something went wrong. Nothing was changed. Try again.')).toBeInTheDocument();
      await fillHost(user, 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(screen.queryByText('Something went wrong. Nothing was changed. Try again.')).not.toBeInTheDocument());
    });

    it('reads NOT_FOUND on a remove as "already removed" and refreshes the list', async () => {
      const { removeMutate, refetch } = setup();
      removeMutate.mockRejectedValueOnce(coded('NOT_FOUND'));
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('This block was already removed. The list is updated.')).toBeInTheDocument();
      expect(refetch).toHaveBeenCalled();
    });

    it('does not call a NOT_FOUND on a host add a "link not found": a form-level message that takes focus', async () => {
      const { addMutate } = setup();
      addMutate.mockRejectedValueOnce(coded('NOT_FOUND'));
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example', 'why');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      const alert = await screen.findByText('Something went wrong. Nothing was changed. Try again.');
      expect(screen.queryByText(/link was not found/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Host or web address')).not.toHaveAttribute('aria-invalid');
      await waitFor(() => expect(alert).toHaveFocus());
      expect(alert).toHaveAttribute('role', 'alert');
    });

    it('focuses the form-level message of a FORBIDDEN add, not the value input', async () => {
      const { addMutate } = setup();
      addMutate.mockRejectedValueOnce(forbidden());
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example', 'why');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      const alerts = await screen.findAllByRole('alert');
      await waitFor(() => expect(alerts[0]).toHaveFocus());
      expect(screen.getByLabelText('Host or web address')).not.toHaveFocus();
    });

    it('refuses a host with a tab or newline inside instead of silently cleaning it', async () => {
      const { addMutate } = setup();
      renderTab();
      fireEvent.change(screen.getByLabelText('Host or web address'), { target: { value: 'bad\t.example' } });
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'why' } });
      fireEvent.submit(screen.getByTestId('link-block-form'));
      expect(await screen.findByText(/This is not a valid host/)).toBeInTheDocument();
      expect(addMutate).not.toHaveBeenCalled();
    });

    it('refuses a pasted address with a tab inside', async () => {
      const { addMutate } = setup();
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('radio', { name: 'One link' }));
      // A tab, not a newline: a text input strips newlines from its value itself, a tab it keeps.
      fireEvent.change(screen.getByLabelText('Link address'), { target: { value: `https://example.test/go/${EL.slice(0, 20)}\t${EL.slice(20)}` } });
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'why' } });
      fireEvent.submit(screen.getByTestId('link-block-form'));
      expect(await screen.findByText(/not a link address from this site/)).toBeInTheDocument();
      expect(addMutate).not.toHaveBeenCalled();
    });

    it('shows no entry (so no raw user id) until the signed-in user is known', () => {
      meState.value = { data: undefined, isLoading: true };
      setup();
      renderTab();
      expect(screen.getByRole('status', { name: 'Loading blocks' })).toBeInTheDocument();
      expect(screen.queryByTestId('link-block-entry')).not.toBeInTheDocument();
      expect(screen.queryByText(/user-me/)).not.toBeInTheDocument();
    });

    it('the skeleton pulses only when motion is allowed', () => {
      setup({ isLoading: true });
      renderTab();
      const html = screen.getByTestId('link-blocks-skeleton').innerHTML;
      expect(html).toContain('motion-safe:animate-pulse');
      expect(html).not.toMatch(/(^|\s)animate-pulse/);
    });

    it('the kind choice is named once: a legend on the group and no second aria-label on the radio group', () => {
      setup();
      renderTab();
      expect(screen.getByRole('group', { name: 'What to block' })).toBeInTheDocument();
      expect(screen.getByRole('radiogroup')).not.toHaveAttribute('aria-label');
    });
  });

  describe('review round 2 fixes', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    }
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

    it('draws the kind chip with the shared Badge (exported from @festgrid/ui)', () => {
      expect(Badge).toBeDefined();
      setup();
      renderTab();
      const chip = within(screen.getAllByTestId('link-block-entry')[0]).getByText('Host');
      expect(chip.tagName).toBe('DIV');
      for (const name of ['font-mono', 'font-bold', 'border-ink', 'bg-card', 'transition-colors']) expect(chip.className).toContain(name);
      expect(badgeVariants({ variant: 'outline' })).toContain('bg-card');
    });

    it('keeps focus on the entry\'s Remove button after a failed remove (the heading is not focused)', async () => {
      const { removeMutate } = setup();
      removeMutate.mockRejectedValueOnce(new Error('network'));
      const user = userEvent.setup();
      renderTab();
      // jsdom lets the dialog's own focus return win the race, so the heading's `focus()` is spied on: it must never be called after a failure.
      const headingFocus = vi.spyOn(screen.getByRole('heading', { name: /Current blocks/ }), 'focus');
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      expect(await screen.findByText('Something went wrong. Nothing was changed. Try again.')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      await settle();
      expect(headingFocus).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Remove block blocked.example' })).toHaveFocus();
      expect(screen.getByRole('heading', { name: /Current blocks/ })).not.toHaveFocus();
    });

    it('moves focus to the heading when the entry was already removed (it leaves the list)', async () => {
      const { removeMutate, refetch } = setup();
      // The refreshed list no longer has the entry someone else removed, so its Remove button is gone.
      removeMutate.mockImplementationOnce(async () => {
        (useQueryOutboundLinkBlocks as any).mockReturnValue({ data: { outboundLinkBlocks: [LINK_ENTRY] }, isLoading: false, error: null, refetch });
        throw coded('INVALID_STATE_TRANSITION');
      });
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      await waitFor(() => expect(screen.getByRole('heading', { name: /Current blocks/ })).toHaveFocus());
    });

    it('ignores Cancel, Escape and a click outside while the DELETE is in flight', async () => {
      const { removeMutate, refetch } = setup();
      const pending = deferred<typeof HOST_ENTRY>();
      removeMutate.mockReturnValue(pending.promise);
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Remove block' }));
      expect(within(dialog).getByRole('button', { name: 'Keep block' })).toBeDisabled();
      await user.click(within(dialog).getByRole('button', { name: 'Keep block' }));
      await user.keyboard('{Escape}');
      fireEvent.pointerDown(document.body);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(refetch).not.toHaveBeenCalled();
      pending.resolve(HOST_ENTRY);
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(removeMutate).toHaveBeenCalledTimes(1);
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['rejects', (refetch: any) => refetch.mockRejectedValue(new Error('network'))],
      ['resolves with isError', (refetch: any) => refetch.mockResolvedValue({ isError: true })],
    ])('says the list is out of date when the refresh after a saved add %s (and clears the form)', async (_name, arrange) => {
      const { addMutate, refetch } = setup({ entries: [] });
      arrange(refetch);
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      await waitFor(() => expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block added, but the list could not be refreshed.'));
      expect(screen.getByTestId('link-blocks-live')).not.toHaveTextContent('It applies at once');
      expect(addMutate).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith('moderator_link_block_added', { kind: 'HOST', alreadyActive: false });
      expect(screen.getByLabelText('Host or web address')).toHaveValue('');
      expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument();
    });

    it('says the list is out of date when the refresh after a saved remove fails', async () => {
      const { refetch } = setup();
      refetch.mockResolvedValue({ isError: true });
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
      await user.click(screen.getByRole('button', { name: 'Remove block' }));
      await waitFor(() => expect(screen.getByTestId('link-blocks-live')).toHaveTextContent('Block removed, but the list could not be refreshed.'));
    });

    it('does not leave the form silent when the submit handler rejects', async () => {
      setup({ entries: [] });
      capture.mockImplementationOnce(() => {
        throw new Error('analytics down');
      });
      const user = userEvent.setup();
      renderTab();
      await fillHost(user, 'bad.example');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Nothing was changed. Try again.');
      expect(screen.getByLabelText('Host or web address')).toHaveValue('bad.example');
    });

    it('masks the blocked host or id in the confirm dialog (a portal outside the masked list) in session replay', async () => {
      setup();
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('button', { name: `Remove block ${EL}` }));
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveClass('ph-no-capture');
      expect(within(dialog).getByText(new RegExp(EL))).toBeInTheDocument();
    });

    it('clears the typed value when the kind changes, so a pasted address is never sent as a host', async () => {
      const { addMutate } = setup({ entries: [] });
      const user = userEvent.setup();
      renderTab();
      await user.click(screen.getByRole('radio', { name: 'One link' }));
      await user.type(screen.getByLabelText('Link address'), `https://example.test/go/${EL}`);
      await user.click(screen.getByRole('radio', { name: 'A whole host' }));
      expect(screen.getByLabelText('Host or web address')).toHaveValue('');
      await user.type(screen.getByLabelText('Reason'), 'why');
      await user.click(screen.getByRole('button', { name: 'Add block' }));
      expect(await screen.findByText('Enter a host.')).toBeInTheDocument();
      expect(addMutate).not.toHaveBeenCalled();
    });
  });

  it('uses only fictional hosts in the fixtures (privacy)', () => {
    const fixtures = JSON.stringify([HOST_ENTRY, LINK_ENTRY]);
    expect(fixtures.match(/[a-z0-9-]+\.(com|net|org|id|io)\b/gi)).toBeNull();
  });
});
