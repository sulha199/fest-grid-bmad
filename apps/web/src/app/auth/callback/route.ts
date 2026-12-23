import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { routing } from '@/i18n/routing';
import { AUTH_CHANNEL, AUTH_MODE_COOKIE, AUTH_NEXT_COOKIE, isSafeNextPath } from '@/lib/auth/login-constants';

/**
 * The page a sign-in popup ends on: it tells the window that opened it (same-origin `BroadcastChannel`, see `lib/auth/login-flow.ts`) and closes itself.
 * No user text is placed in the page; the status is one of two fixed words.
 */
function popupDonePage(status: 'ok' | 'error'): Response {
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>FestGrid</title></head><body>` +
    `<script>try{var c=new BroadcastChannel(${JSON.stringify(AUTH_CHANNEL)});c.postMessage({status:${JSON.stringify(status)}});c.close()}catch(e){}window.close()</script>` +
    `<noscript>You can close this window.</noscript></body></html>`;
  const response = new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  response.cookies.set(AUTH_MODE_COOKIE, '', { path: '/', maxAge: 0 });
  return response;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');

  const cookieStore = await cookies();
  const nextLocaleCookie = cookieStore.get('NEXT_LOCALE');
  const locale = nextLocaleCookie?.value ?? routing.defaultLocale;
  const isPopup = cookieStore.get(AUTH_MODE_COOKIE)?.value === 'popup';
  // `?next=` wins; else the path the page stored before leaving for Google (a locale-less same-site path, never a full URL).
  const storedNext = cookieStore.get(AUTH_NEXT_COOKIE)?.value;
  const nextCandidate = requestUrl.searchParams.get('next') ?? (storedNext ? decodeURIComponent(storedNext) : null);
  const next = isSafeNextPath(nextCandidate) ? nextCandidate : '/';

  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        if (isPopup) return popupDonePage('ok');
        // Successful authentication. Redirect to localized page
        const response = NextResponse.redirect(`${requestUrl.origin}/${locale}${next}`);
        response.cookies.set(AUTH_NEXT_COOKIE, '', { path: '/', maxAge: 0 });
        return response;
      }
    } catch (e) {
      console.error('OAuth callback error during exchange:', e);
    }
  }

  if (isPopup) return popupDonePage('error');
  // On exchange failure, redirect to localized login page with error param
  return NextResponse.redirect(`${requestUrl.origin}/${locale}/login?error=auth_failed`);
}
