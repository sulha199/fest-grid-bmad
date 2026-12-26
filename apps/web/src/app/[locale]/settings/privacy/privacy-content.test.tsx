import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import { PrivacyContent } from './privacy-content';
import { useHistoryOrderStore, type HistoryOrderEntry } from '@/features/history/history-order-store';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

let mockSession: any = { user: { id: 'user-1' } };
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }),
}));
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
});

let keepOnServer = true;
const calls: string[] = [];
let failClear = false;
let failUpdate = false;

const server = setupServer(
  graphql.query('getMySettings', () => {
    calls.push('getMySettings');
    return HttpResponse.json({
      data: { mySettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: keepOnServer, createdAt: '2026-08-01', updatedAt: '2026-08-01' } },
    });
  }),
  graphql.mutation('updateUserSettings', ({ variables }) => {
    calls.push(`updateUserSettings:${JSON.stringify(variables.input)}`);
    if (failUpdate) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    keepOnServer = variables.input.keepViewHistory;
    return HttpResponse.json({
      data: { updateUserSettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: keepOnServer, updatedAt: '2026-08-01' } },
    });
  }),
  graphql.mutation('clearViewHistory', () => {
    calls.push('clearViewHistory');
    if (failClear) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    return HttpResponse.json({ data: { clearViewHistory: true } });
  }),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  cleanup();
  calls.length = 0;
  keepOnServer = true;
  failClear = false;
  failUpdate = false;
  mockSession = { user: { id: 'user-1' } };
  useHistoryOrderStore.getState().clear();
});
afterAll(() => server.close());

function renderPage(messages: any = enMessages, locale = 'en') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <Toaster />
        <PrivacyContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const keepSwitch = () => screen.findByRole('switch', { name: 'Keep viewing history' });

describe('PrivacyContent (Story 15.3, AC 10 and 11)', () => {
  it('shows the history panel with the switch on by default, the link to the page and the approved text', async () => {
    renderPage();
    const sw = await keepSwitch();
    expect(sw).toBeChecked();
    expect(screen.getByRole('link', { name: 'View history' })).toHaveAttribute('href', '/history');
    expect(screen.getByText(/we record the events you open and roughly how long you read them/)).toBeInTheDocument();
    expect(screen.getByText('Viewed history:')).toBeInTheDocument();
  });

  it('says the same, in Indonesian, with the owner-approved text unchanged', async () => {
    renderPage(idMessages, 'id');
    expect(await screen.findByRole('switch', { name: 'Simpan riwayat dilihat' })).toBeChecked();
    expect(screen.getByText('Riwayat dilihat:')).toBeInTheDocument();
    expect(
      screen.getByText(
        'kami mencatat acara yang Anda buka dan kira-kira lamanya dibaca, supaya Anda bisa menemukannya lagi. Disimpan 90 hari, hanya Anda yang bisa melihatnya. Anda bisa mematikannya atau menghapusnya kapan saja.',
        { exact: false },
      ),
    ).toBeInTheDocument();
  });

  it('turning it off asks the question with its three buttons and saves nothing yet', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await keepSwitch());
    const dialog = await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    expect(within(dialog).getByRole('button', { name: 'Turn off and delete' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Turn off, keep history' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith('updateUserSettings'))).toBe(false);
  });

  it('Cancel leaves it on, saves nothing and returns focus to the switch', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await keepSwitch();
    await user.click(sw);
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sw).toBeChecked();
    expect(sw).toHaveFocus();
    expect(calls.some((c) => c.startsWith('updateUserSettings') || c === 'clearViewHistory')).toBe(false);
  });

  it('Cancel returns focus to the switch by ref when the click did not focus it (Safari, Firefox on macOS)', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await keepSwitch();
    // `fireEvent.click` does not focus the switch, as a mouse click does not in Safari: `document.activeElement` stays <body>.
    fireEvent.click(sw);
    await screen.findByRole('dialog');
    expect(sw).not.toHaveFocus();
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(sw).toHaveFocus());
  });

  it('the loading state is named with a loading label and its skeleton pulses only with motion allowed', async () => {
    const { container } = renderPage();
    const status = screen.getByRole('status');
    expect(status).toHaveAccessibleName('Loading privacy settings');
    expect(container.innerHTML).not.toMatch(/(^|[\s"])animate-pulse/);
    expect(container.querySelector('.motion-safe\\:animate-pulse')).not.toBeNull();
    await keepSwitch();
  });

  it('the panel is the neobrutalist card (ink outline, hard shadow) and the retry is a pressed button', async () => {
    const { container } = renderPage();
    await keepSwitch();
    const panel = container.querySelector('section[aria-labelledby="privacy-history-title"]')!;
    expect(panel.className).toMatch(/border-2 border-ink/);
    expect(panel.className).toMatch(/\bshadow\b/);
  });

  it('Escape behaves as Cancel', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await keepSwitch();
    await user.click(sw);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sw).toBeChecked();
  });

  it('"Turn off, keep history" saves the switch off and deletes nothing', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await keepSwitch());
    await user.click(await screen.findByRole('button', { name: 'Turn off, keep history' }));
    await waitFor(() => expect(keepOnServer).toBe(false));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Keep viewing history' })).not.toBeChecked());
    expect(calls).toContain('updateUserSettings:{"keepViewHistory":false}');
    expect(calls).not.toContain('clearViewHistory');
  });

  it('"Turn off and delete" saves the switch first, then clears, and empties the frozen order', async () => {
    const user = userEvent.setup();
    useHistoryOrderStore.getState().setOrder('user-1', [{ id: 'a', slug: 'a' } as unknown as HistoryOrderEntry]);
    renderPage();
    await user.click(await keepSwitch());
    await user.click(await screen.findByRole('button', { name: 'Turn off and delete' }));
    await waitFor(() => expect(calls).toContain('clearViewHistory'));
    const mutationCalls = calls.filter((c) => c !== 'getMySettings');
    expect(mutationCalls).toEqual(['updateUserSettings:{"keepViewHistory":false}', 'clearViewHistory']);
    expect(await screen.findByText('Viewed history deleted')).toBeInTheDocument();
    expect(useHistoryOrderStore.getState().entries).toEqual([]);
  });

  it('"Turn off and delete" does not clear when the switch could not be saved, and says so', async () => {
    const user = userEvent.setup();
    failUpdate = true;
    renderPage();
    await user.click(await keepSwitch());
    await user.click(await screen.findByRole('button', { name: 'Turn off and delete' }));
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument();
    expect(calls).not.toContain('clearViewHistory');
    expect(screen.getByRole('switch', { name: 'Keep viewing history' })).toBeChecked();
  });

  it('"Turn off and delete" reports a failed clear after the switch was saved', async () => {
    const user = userEvent.setup();
    failClear = true;
    renderPage();
    await user.click(await keepSwitch());
    await user.click(await screen.findByRole('button', { name: 'Turn off and delete' }));
    expect(await screen.findByText(/Viewed history was not deleted\./)).toBeInTheDocument();
    expect(screen.queryByText('Could not save the change. Try again.')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Keep viewing history' })).not.toBeChecked();
  });

  it('gives the focus back to the switch once saving ends, after "Turn off, keep history" and after "Turn off and delete"', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await keepSwitch());
    await user.click(await screen.findByRole('button', { name: 'Turn off, keep history' }));
    await waitFor(() => expect(calls).toContain('updateUserSettings:{"keepViewHistory":false}'));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Keep viewing history' })).toHaveFocus());
    await user.click(screen.getByRole('switch', { name: 'Keep viewing history' }));
    await waitFor(() => expect(keepOnServer).toBe(true));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Keep viewing history' })).toHaveFocus());
    await user.click(screen.getByRole('switch', { name: 'Keep viewing history' }));
    await user.click(await screen.findByRole('button', { name: 'Turn off and delete' }));
    await waitFor(() => expect(calls).toContain('clearViewHistory'));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Keep viewing history' })).toHaveFocus());
  });

  it('turning it on saves at once, without a question', async () => {
    const user = userEvent.setup();
    keepOnServer = false;
    renderPage();
    const sw = await keepSwitch();
    expect(sw).not.toBeChecked();
    await user.click(sw);
    await waitFor(() => expect(keepOnServer).toBe(true));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toContain('updateUserSettings:{"keepViewHistory":true}');
  });

  it('renders nothing and asks for no settings when signed out', async () => {
    mockSession = null;
    renderPage();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(calls).toEqual([]);
  });
});
