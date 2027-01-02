'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { GoogleLoginButton, BlockingLoader } from '@festgrid/ui';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { Link, usePathname } from '@/i18n/navigation';
import { startGoogleLogin, type PopupLogin } from '@/lib/auth/login-flow';

interface LoginContentProps {
  /**
   * `page` (the /login route): the full-page redirect. `dialog` (the shared login prompt): Google opens in a small popup window and this
   * page stays where it is; `onSignedIn` runs when the popup has finished. Without a popup (blocked) it falls back to the redirect
   * and comes back to the same page.
   */
  variant?: 'page' | 'dialog';
  onSignedIn?: () => void;
}

export function LoginContent({ variant = 'page', onSignedIn }: LoginContentProps = {}) {
  const t = useTranslations('Auth');
  const tConsent = useTranslations('Consent');
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const errorParam = searchParams.get('error');
  const [isLoading, setIsLoading] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const flowRef = useRef<PopupLogin | null>(null);

  // Closing the prompt while a popup is pending stops the wait (and closes the popup when the browser allows it).
  useEffect(() => () => flowRef.current?.cancel(), []);

  const handlePopupLogin = async () => {
    setLocalError(null);
    const qs = searchParams.toString();
    const flow = startGoogleLogin({ next: `${pathname}${qs ? `?${qs}` : ''}` });
    flowRef.current = flow;
    setIsWaiting(true);
    const { outcome, message } = await flow.result;
    if (flowRef.current !== flow) return;
    flowRef.current = null;
    setIsWaiting(false);
    if (outcome === 'signed-in') onSignedIn?.();
    else if (outcome === 'redirecting') setIsLoading(true);
    else if (outcome === 'error') setLocalError(message ?? t('authFailedError'));
  };

  const handleCancelWaiting = () => {
    flowRef.current?.cancel();
    flowRef.current = null;
    setIsWaiting(false);
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setLocalError(null);

    try {
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setLocalError(error.message);
        setIsLoading(false);
      }
    } catch (err: any) {
      console.error('Sign-in with Google error:', err);
      setLocalError(err?.message || 'An unexpected error occurred.');
      setIsLoading(false);
    }
  };

  // Story 17.1a (AC 16): acceptance happens on the consent screen after the sign-in, so this says "will be asked", not "you accept".
  const legalLink = (href: '/terms' | '/privacy') => (chunks: React.ReactNode) => (
    <Link href={href} target="_blank" rel="noopener noreferrer" className="inline-block min-h-6 font-semibold underline underline-offset-2">
      {chunks}
      <span className="sr-only"> {tConsent('opensInNewTab')}</span>
    </Link>
  );

  const hasError = errorParam === 'auth_failed' || localError;

  return (
    <div className={variant === 'dialog' ? 'p-6 sm:p-8' : 'flex flex-col items-center justify-center min-h-[60vh] px-4 py-12 sm:px-6 lg:px-8'}>
      <BlockingLoader active={isLoading} label={t('loading')} />

      <div className={variant === 'dialog' ? 'w-full space-y-6' : 'w-full max-w-md space-y-8 bg-white dark:bg-zinc-900 p-8 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm'}>
        <div className="text-center">
          {variant === 'dialog' ? (
            <p className="text-2xl font-extrabold text-gray-900 dark:text-zinc-50 tracking-tight">{t('heading')}</p>
          ) : (
            <h1 className="text-3xl font-extrabold text-gray-900 dark:text-zinc-50 tracking-tight">
              {t('heading')}
            </h1>
          )}
          <p className="mt-3 text-sm text-gray-500 dark:text-zinc-400">
            {t('copy')}
          </p>
        </div>

        {hasError && (
          <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-600 dark:text-red-400 role-alert">
            {localError ? localError : t('authFailedError')}
          </div>
        )}

        <div className={variant === 'dialog' ? 'space-y-4' : 'mt-8 space-y-4'}>
          <GoogleLoginButton onClick={variant === 'dialog' ? handlePopupLogin : handleGoogleLogin} disabled={isLoading || isWaiting}>
            {t('googleButtonLabel')}
          </GoogleLoginButton>
          <p className="text-center text-xs text-gray-600 dark:text-zinc-300">
            {t.rich('legalNotice', { terms: legalLink('/terms'), privacy: legalLink('/privacy') })}
          </p>
          {isWaiting && (
            <div role="status" className="space-y-2 text-center text-sm text-gray-600 dark:text-zinc-300">
              <p>{t('popupWaiting')}</p>
              <button type="button" onClick={handleCancelWaiting} className="min-h-11 px-3 font-semibold underline underline-offset-2">
                {t('popupCancel')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
