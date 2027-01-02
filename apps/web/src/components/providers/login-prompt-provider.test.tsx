import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LoginPromptProvider, useLoginPrompt } from './login-prompt-provider';
import { useConsentGateStore } from '@/lib/state/consent-gate-store';

let mockPathname = '/';
vi.mock('@/i18n/navigation', () => ({ usePathname: () => mockPathname }));

let mockSession: { user: { id: string } } | null = null;
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession }),
}));
// The Google button itself is covered in the login-flow tests; here it is a stand-in that reports a finished sign-in.
vi.mock('@/app/[locale]/login/login-content', () => ({
  LoginContent: ({ onSignedIn }: { onSignedIn?: () => void }) => (
    <button type="button" onClick={onSignedIn}>
      finish sign-in
    </button>
  ),
}));

const messages = { Auth: { heading: 'Welcome back', copy: 'Sign in to continue.' } };

function Asker({ onResult }: { onResult: (signedIn: boolean) => void }) {
  const { requestLogin } = useLoginPrompt();
  return (
    <button type="button" onClick={() => void requestLogin().then(onResult)}>
      ask
    </button>
  );
}

const queryClient = new QueryClient();
function tree(...askers: Array<(signedIn: boolean) => void>) {
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <LoginPromptProvider>
          {askers.map((onResult, index) => (
            <Asker key={index} onResult={onResult} />
          ))}
        </LoginPromptProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function setup(onResult = vi.fn()) {
  render(tree(onResult));
  return onResult;
}

describe('LoginPromptProvider', () => {
  beforeEach(() => {
    mockSession = null;
    mockPathname = '/';
    useConsentGateStore.getState().reset();
    // The real gate is always mounted and asserts its phase for the new session; these tests stand in for it (idle on a page it does not cover).
    useConsentGateStore.getState().assertGate('idle', true);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('refetches the active queries before answering that the visitor signed in', async () => {
    let finishRefetch: () => void = () => undefined;
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockReturnValue(new Promise<void>((done) => (finishRefetch = done)));
    const onResult = setup();
    fireEvent.click(screen.getByText('ask'));
    fireEvent.click(await screen.findByText('finish sign-in'));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => finishRefetch());
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });

  describe('the consent screen (Story 17.1a AC 10a)', () => {
    async function signInWithGate(phase: 'pending' | 'failed-open' | 'answered' | 'loading') {
      vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
      const onResult = setup();
      fireEvent.click(screen.getByText('ask'));
      useConsentGateStore.getState().assertGate(phase, true);
      fireEvent.click(await screen.findByText('finish sign-in'));
      return onResult;
    }

    it('waits while the screen is pending and answers true once it is answered', async () => {
      const onResult = await signInWithGate('pending');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(onResult).not.toHaveBeenCalled();
      act(() => useConsentGateStore.getState().setPhase('answered'));
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    });

    it('waits for the gate to see the new session, however late its commit comes (no timer guess)', async () => {
      vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
      useConsentGateStore.getState().assertGate('idle', false);
      const onResult = setup();
      fireEvent.click(screen.getByText('ask'));
      fireEvent.click(await screen.findByText('finish sign-in'));
      // The gate still reads `idle` (it has not committed the session): several macrotasks pass and the answer must not be `true`.
      for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 5));
      expect(onResult).not.toHaveBeenCalled();
      act(() => useConsentGateStore.getState().assertGate('pending', true));
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(onResult).not.toHaveBeenCalled();
      act(() => useConsentGateStore.getState().assertGate('answered', true));
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    });

    it('answers true when the gate has seen the session on an exempt page (idle, nothing to show)', async () => {
      const onResult = await signInWithGate('answered');
      act(() => useConsentGateStore.getState().assertGate('idle', true));
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    });

    it('waits while the status is loading', async () => {
      const onResult = await signInWithGate('loading');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(onResult).not.toHaveBeenCalled();
      act(() => useConsentGateStore.getState().setPhase('failed-open'));
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    });

    it('does not wait on a failed status read', async () => {
      const onResult = await signInWithGate('failed-open');
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    });

    it('answers false when the visitor signs out from the screen', async () => {
      const onResult = await signInWithGate('pending');
      await new Promise((resolve) => setTimeout(resolve, 30));
      act(() => useConsentGateStore.getState().reset());
      await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    });
  });

  it('closes and answers false when the page changes under the prompt', async () => {
    const onResult = vi.fn();
    const view = render(tree(onResult));
    fireEvent.click(screen.getByText('ask'));
    await screen.findByRole('dialog');
    mockPathname = '/feed';
    view.rerender(tree(onResult));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a page that asks as it replaces another one gets its own prompt, not the old page\'s refusal', async () => {
    function AsksOnMount({ onResult }: { onResult: (signedIn: boolean) => void }) {
      const { requestLogin } = useLoginPrompt();
      useEffect(() => {
        let active = true;
        void requestLogin().then((ok) => active && onResult(ok));
        return () => {
          active = false;
        };
      }, [requestLogin, onResult]);
      return null;
    }
    const onResult = vi.fn();
    const page = () => (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <LoginPromptProvider>
            <AsksOnMount key={mockPathname} onResult={onResult} />
          </LoginPromptProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    mockPathname = '/feed';
    const view = render(page());
    await screen.findByRole('dialog');
    mockPathname = '/favorites';
    await act(async () => view.rerender(page()));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('answers false when the visitor leaves the page while the queries are refetched', async () => {
    let finishRefetch: () => void = () => undefined;
    vi.spyOn(queryClient, 'invalidateQueries').mockReturnValue(new Promise<void>((done) => (finishRefetch = done)));
    const onResult = vi.fn();
    const view = render(tree(onResult));
    fireEvent.click(screen.getByText('ask'));
    fireEvent.click(await screen.findByText('finish sign-in'));
    mockPathname = '/events/other';
    view.rerender(tree(onResult));
    await act(async () => finishRefetch());
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });

  it('opens a named dialog and resolves true when sign-in finishes', async () => {
    const onResult = setup();
    fireEvent.click(screen.getByText('ask'));
    expect(await screen.findByRole('dialog', { name: 'Welcome back' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('finish sign-in'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('gives focus back to the element that asked when the dialog is closed without signing in', async () => {
    setup();
    const asker = screen.getByText('ask');
    asker.focus();
    fireEvent.click(asker);
    await screen.findByRole('dialog');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(asker).toHaveFocus());
  });

  it('resolves false when the visitor closes the dialog', async () => {
    const onResult = setup();
    fireEvent.click(screen.getByText('ask'));
    await screen.findByRole('dialog');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });

  it('resolves true at once, without a dialog, when there is already a session', async () => {
    mockSession = { user: { id: 'u1' } };
    const onResult = setup();
    fireEvent.click(screen.getByText('ask'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['answers true once it is answered', () => useConsentGateStore.getState().setPhase('answered'), true],
    ['answers false on a sign-out', () => useConsentGateStore.getState().reset(), false],
  ])('with a session it still waits for the consent screen and %s', async (_name, finish, expected) => {
    mockSession = { user: { id: 'u1' } };
    useConsentGateStore.getState().assertGate('pending', true);
    const onResult = setup();
    fireEvent.click(screen.getByText('ask'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(onResult).not.toHaveBeenCalled();
    act(finish);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(expected));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('requests made while the dialog is open share it and its answer', async () => {
    const first = vi.fn();
    const second = vi.fn();
    render(tree(first, second));
    const [a, b] = screen.getAllByText('ask');
    await act(async () => {
      fireEvent.click(a);
    });
    await act(async () => {
      fireEvent.click(b);
    });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(first).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(first).toHaveBeenCalledWith(false));
    expect(second).toHaveBeenCalledWith(false);
  });

  it('outside a provider a request is refused', async () => {
    const onResult = vi.fn();
    render(<Asker onResult={onResult} />);
    fireEvent.click(screen.getByText('ask'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });
});
