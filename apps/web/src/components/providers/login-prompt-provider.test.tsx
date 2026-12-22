import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { LoginPromptProvider, useLoginPrompt } from './login-prompt-provider';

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

function setup(onResult = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LoginPromptProvider>
        <Asker onResult={onResult} />
      </LoginPromptProvider>
    </NextIntlClientProvider>,
  );
  return onResult;
}

describe('LoginPromptProvider', () => {
  beforeEach(() => {
    mockSession = null;
  });
  afterEach(cleanup);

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

  it('a second request while the dialog is open settles the first as false', async () => {
    const first = vi.fn();
    const second = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LoginPromptProvider>
          <Asker onResult={first} />
          <Asker onResult={second} />
        </LoginPromptProvider>
      </NextIntlClientProvider>,
    );
    const [a, b] = screen.getAllByText('ask');
    await act(async () => {
      fireEvent.click(a);
    });
    await act(async () => {
      fireEvent.click(b);
    });
    await waitFor(() => expect(first).toHaveBeenCalledWith(false));
    expect(second).not.toHaveBeenCalled();
  });

  it('outside a provider a request is refused', async () => {
    const onResult = vi.fn();
    render(<Asker onResult={onResult} />);
    fireEvent.click(screen.getByText('ask'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });
});
