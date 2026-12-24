import { useEffect, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { useLoginPrompt } from '@/components/providers/login-prompt-provider';

/**
 * The gate of a page that needs a session. A signed-out visitor keeps the URL and gets the shared sign-in popup over the empty page;
 * signing in leaves them there (the page loads its content), closing the popup goes home. A session that ends while the page is open
 * (logout) goes home without a popup. The page itself renders nothing and fetches nothing while signed out.
 */
export function useRequireSession(): void {
  const router = useRouter();
  const { session, isLoading } = useAuthSession();
  const { requestLogin } = useLoginPrompt();
  const signedIn = !!session;
  const hadSession = useRef(false);
  const dismissed = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    if (signedIn) {
      hadSession.current = true;
      dismissed.current = false;
      return;
    }
    if (hadSession.current) {
      router.replace('/');
      return;
    }
    if (dismissed.current) return;
    // Off once the page is gone, or when the effect runs again (the newer run listens to the same popup).
    let active = true;
    void requestLogin().then((ok) => {
      if (!active || ok) return;
      dismissed.current = true;
      router.replace('/');
    });
    return () => {
      active = false;
    };
  }, [isLoading, signedIn, requestLogin, router]);
}
