import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { AUTH_CHANNEL, AUTH_MODE_COOKIE, AUTH_NEXT_COOKIE, isSafeNextPath } from './login-constants';

/**
 * Google sign-in in a small popup window, so the page behind it (filters, scroll, open drawer) is never reloaded.
 *
 * Flow: the page opens a blank popup inside the click (a popup blocker only allows that), asks Supabase for the OAuth URL
 * (`skipBrowserRedirect`), points the popup at it, and waits. The server route `/auth/callback` sees the short-lived cookie
 * `fg_auth_mode=popup`, finishes the code exchange and answers a tiny page that tells this window over a same-origin
 * `BroadcastChannel` (Google's pages cut `window.opener`, so `postMessage` to the opener is not reliable) and closes itself.
 * Cookies are the only state shared between the two windows, so the redirect URL stays the one Supabase already allows.
 *
 * When the browser blocks the popup (or has none, as many in-app browsers) the same call falls back to the full-page redirect and
 * comes back to the page it started on (`fg_auth_next`).
 */

const COOKIE_SECONDS = 600;
const POPUP_NAME = 'festgrid-login';

export interface AuthChannelMessage {
  status: 'ok' | 'error';
}

export type LoginOutcome = 'signed-in' | 'cancelled' | 'redirecting' | 'error';

export interface LoginResult {
  outcome: LoginOutcome;
  message?: string;
}

function setCookie(name: string, value: string, seconds: number): void {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${seconds}; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
}

function clearCookie(name: string): void {
  setCookie(name, '', 0);
}

/** Reads the session the popup stored in the shared cookies and hands it to this window's client, which announces `SIGNED_IN` to the app. */
export async function adoptSessionFromCookies(): Promise<boolean> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return false;
  await supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  return true;
}

export interface PopupLogin {
  /** Resolves once: signed in, cancelled or failed. */
  result: Promise<LoginResult>;
  /** Stops waiting (the dialog's Cancel button) and closes the popup when the browser lets us. */
  cancel: () => void;
}

/**
 * Starts the Google sign-in. `next` is the locale-less path to come back to in the redirect fallback.
 * Must be called from a click handler (the popup is opened synchronously).
 */
export function startGoogleLogin({ next }: { next?: string } = {}): PopupLogin {
  let cancelled = false;
  let stop: () => void = () => undefined;
  let finishWait: ((value: LoginResult) => void) | null = null;

  const result = (async (): Promise<LoginResult> => {
    const supabase = getSupabaseBrowserClient();
    const popup = window.open('', POPUP_NAME, 'popup=yes,width=480,height=680,menubar=no,toolbar=no,location=yes,status=no');
    if (popup) setCookie(AUTH_MODE_COOKIE, 'popup', COOKIE_SECONDS);
    else clearCookie(AUTH_MODE_COOKIE);
    if (isSafeNextPath(next)) setCookie(AUTH_NEXT_COOKIE, next, COOKIE_SECONDS);

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback`, skipBrowserRedirect: !!popup },
    });
    if (error || (popup && !data?.url)) {
      popup?.close();
      clearCookie(AUTH_MODE_COOKIE);
      return { outcome: 'error', message: error?.message };
    }
    // No popup: Supabase has already started the full-page redirect.
    if (!popup) return { outcome: 'redirecting' };
    popup.location.href = data.url;

    return new Promise<LoginResult>((resolve) => {
      const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(AUTH_CHANNEL);
      let settled = false;
      const finish = (value: LoginResult) => {
        if (settled) return;
        settled = true;
        stop();
        resolve(value);
      };
      finishWait = finish;
      const checkSession = async () => {
        try {
          if (await adoptSessionFromCookies()) finish({ outcome: 'signed-in' });
        } catch {
          /* a later signal retries */
        }
      };
      const onMessage = (event: MessageEvent<AuthChannelMessage>) => {
        if (event.data?.status === 'ok') void checkSession();
        else if (event.data?.status === 'error') finish({ outcome: 'error' });
      };
      // The popup can finish without a message arriving (a browser that blocks BroadcastChannel storage): coming back to this window checks the cookies.
      const onFocus = () => void checkSession();
      channel?.addEventListener('message', onMessage);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onFocus);
      const timeout = window.setTimeout(() => finish({ outcome: 'cancelled' }), COOKIE_SECONDS * 1000);
      stop = () => {
        channel?.removeEventListener('message', onMessage);
        channel?.close();
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onFocus);
        window.clearTimeout(timeout);
        clearCookie(AUTH_MODE_COOKIE);
        try {
          popup.close();
        } catch {
          /* a popup in another browsing context group cannot be closed from here */
        }
      };
      if (cancelled) finish({ outcome: 'cancelled' });
    });
  })();

  return {
    result,
    cancel: () => {
      cancelled = true;
      // Settles a pending wait as cancelled (which also stops it); before the popup is wired the flag does it.
      if (finishWait) finishWait({ outcome: 'cancelled' });
      else stop();
    },
  };
}
