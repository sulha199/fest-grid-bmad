import React, { StrictMode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useRequireSession } from './use-require-session';

const mockReplace = vi.fn();
const mockRouter = { replace: mockReplace };
vi.mock('@/i18n/navigation', () => ({ useRouter: () => mockRouter }));

let mockSession: { user: { id: string } } | null = null;
let mockLoading = false;
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: mockLoading }),
}));

// One pending prompt shared by every request, as the provider does it.
let answer: (signedIn: boolean) => void = () => undefined;
let prompt: Promise<boolean> | null = null;
const mockRequestLogin = vi.fn(() => (prompt ??= new Promise<boolean>((resolve) => (answer = resolve))));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: mockRequestLogin }),
}));

const strict = { wrapper: ({ children }: { children: React.ReactNode }) => <StrictMode>{children}</StrictMode> };

describe('useRequireSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = null;
    mockLoading = false;
    prompt = null;
  });

  it('waits for the session check before asking', () => {
    mockLoading = true;
    renderHook(() => useRequireSession());
    expect(mockRequestLogin).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-in visitor', () => {
    mockSession = { user: { id: 'u1' } };
    renderHook(() => useRequireSession());
    expect(mockRequestLogin).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor and goes home once when the popup is closed, also with effects run twice', async () => {
    renderHook(() => useRequireSession(), strict);
    expect(mockRequestLogin).toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => answer(false));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('stays on the page after a sign-in', async () => {
    renderHook(() => useRequireSession());
    await act(async () => answer(true));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('does not navigate when the page is already gone', async () => {
    const { unmount } = renderHook(() => useRequireSession());
    unmount();
    await act(async () => answer(false));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('goes home without a popup when the session ends on the page', () => {
    mockSession = { user: { id: 'u1' } };
    const { rerender } = renderHook(() => useRequireSession());
    mockSession = null;
    rerender();
    expect(mockRequestLogin).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });
});
