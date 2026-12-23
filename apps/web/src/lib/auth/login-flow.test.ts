import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const signInWithOAuth = vi.fn();
const getSession = vi.fn();
const setSession = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  getSupabaseBrowserClient: () => ({ auth: { signInWithOAuth, getSession, setSession } }),
}));

import { startGoogleLogin } from './login-flow';

/** A same-process stand-in for BroadcastChannel (the test window and the "popup" share the listeners of one name). */
class FakeChannel {
  static listeners = new Set<(event: MessageEvent) => void>();
  addEventListener(_: string, listener: (event: MessageEvent) => void) {
    FakeChannel.listeners.add(listener);
  }
  removeEventListener(_: string, listener: (event: MessageEvent) => void) {
    FakeChannel.listeners.delete(listener);
  }
  close() {}
  static emit(data: unknown) {
    FakeChannel.listeners.forEach((listener) => listener({ data } as MessageEvent));
  }
}

const popup = () => ({ location: { href: '' }, close: vi.fn() });

describe('startGoogleLogin', () => {
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    FakeChannel.listeners.clear();
    signInWithOAuth.mockReset();
    getSession.mockReset();
    setSession.mockReset();
    document.cookie = 'fg_auth_mode=; Max-Age=0; Path=/';
    document.cookie = 'fg_auth_next=; Max-Age=0; Path=/';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('falls back to the full-page redirect when the browser blocks the popup, and remembers where to come back to', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    signInWithOAuth.mockResolvedValue({ data: { url: 'https://accounts.example/o' }, error: null });

    const { result } = startGoogleLogin({ next: '/favorites?x=1' });

    await expect(result).resolves.toEqual({ outcome: 'redirecting' });
    expect(signInWithOAuth.mock.calls[0][0].options.skipBrowserRedirect).toBe(false);
    expect(document.cookie).toContain('fg_auth_next=' + encodeURIComponent('/favorites?x=1'));
    expect(document.cookie).not.toContain('fg_auth_mode');
  });

  it('never stores an unsafe return path', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    signInWithOAuth.mockResolvedValue({ data: { url: 'u' }, error: null });

    await startGoogleLogin({ next: '//evil.example' }).result;

    expect(document.cookie).not.toContain('fg_auth_next');
  });

  it('points the popup at the OAuth url and resolves signed-in when the popup reports success and the session is in the cookies', async () => {
    const win = popup();
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    signInWithOAuth.mockResolvedValue({ data: { url: 'https://accounts.example/o' }, error: null });
    getSession.mockResolvedValue({ data: { session: { access_token: 'a', refresh_token: 'r' } } });
    setSession.mockResolvedValue({});

    const { result } = startGoogleLogin();
    await vi.waitFor(() => expect(win.location.href).toBe('https://accounts.example/o'));
    expect(signInWithOAuth.mock.calls[0][0].options.skipBrowserRedirect).toBe(true);
    expect(document.cookie).toContain('fg_auth_mode=popup');

    FakeChannel.emit({ status: 'ok' });

    await expect(result).resolves.toEqual({ outcome: 'signed-in' });
    expect(setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' });
    expect(win.close).toHaveBeenCalled();
    expect(document.cookie).not.toContain('fg_auth_mode');
  });

  it('resolves error when the popup reports a failed exchange', async () => {
    vi.spyOn(window, 'open').mockReturnValue(popup() as unknown as Window);
    signInWithOAuth.mockResolvedValue({ data: { url: 'u' }, error: null });

    const { result } = startGoogleLogin();
    await vi.waitFor(() => expect(signInWithOAuth).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    FakeChannel.emit({ status: 'error' });

    await expect(result).resolves.toEqual({ outcome: 'error' });
  });

  it('resolves cancelled when the visitor cancels the wait, and closes the popup', async () => {
    const win = popup();
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    signInWithOAuth.mockResolvedValue({ data: { url: 'u' }, error: null });

    const flow = startGoogleLogin();
    await vi.waitFor(() => expect(win.location.href).toBe('u'));
    flow.cancel();
    // a late message from the popup must not turn the cancelled wait into a sign-in
    await expect(Promise.race([flow.result, new Promise((resolve) => setTimeout(() => resolve('pending'), 50))])).resolves.toMatchObject({ outcome: 'cancelled' });
    expect(win.close).toHaveBeenCalled();
  });

  it('closes the popup and reports the message when Supabase refuses to start', async () => {
    const win = popup();
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    signInWithOAuth.mockResolvedValue({ data: null, error: { message: 'provider disabled' } });

    await expect(startGoogleLogin().result).resolves.toEqual({ outcome: 'error', message: 'provider disabled' });
    expect(win.close).toHaveBeenCalled();
  });
});
