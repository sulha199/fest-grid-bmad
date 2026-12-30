'use client';

import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { graphqlClient } from '@/lib/graphql-client';
import { useMeQuery, useUpdateUserTimezoneMutation } from '@/generated/graphql';
import { Session, User, AuthChangeEvent } from '@supabase/supabase-js';
import { usePostHog, resetPostHogIdentity, setAnalyticsUserId } from '@festgrid/analytics';
import { useHistoryOrderStore } from '@/features/history/history-order-store';
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store';
import { useScoutListStore } from '@/lib/state/scout-list-store';
import { useConsentGateStore, waitUntilConsentSettled } from '@/lib/state/consent-gate-store';

interface AuthSessionContextType {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
}

/**
 * First half of emptying the in-memory query cache of the previous user (a shared device must not show their answers to the next
 * visitor). Runs synchronously inside the auth event; the second half, `resetQueries`, runs in an effect after the render that carries
 * the new session (see `dropEpoch`).
 *
 * Why everything and not "the user-specific keys": the cache has no marker for which answers belong to a user. The discovery lists are
 * public queries that carry per-user fields (`isFavorited`), so a key list would miss exactly the leak that matters, and every new query
 * would have to remember to join it.
 *
 * Why cancel + remove the unobserved + RESET the observed, and not `clear()`: `clear()` drops the queries from the cache, but a mounted
 * observer keeps pointing at its removed query (and keeps showing its data, hearts included) until its component happens to render
 * again. `resetQueries` empties each observed query in place, tells its observers, and refetches only the ones that are enabled: a public
 * list reloads as the signed-out visitor, while a query that needs a user is `enabled: !!session` and stays idle (no token, no
 * UNAUTHENTICATED answer, no "Session expired" toast, nothing fetched on a protected page).
 *
 * `cancelQueries` runs first so a request that was in flight for the old user cannot write its late answer into the emptied cache.
 */
function discardCache(queryClient: QueryClient): void {
  void queryClient.cancelQueries();
  // Story 17.1a: the consent gate belongs to the previous account too (a different account signing in in another tab has no `SIGNED_OUT`).
  useConsentGateStore.getState().reset();
  // Story 15.3: the frozen History order is the previous user's too.
  useHistoryOrderStore.getState().clear();
  // Story 15.7: so is the pinned Discovery order (the cards go with the query cache below; their key carries the viewer).
  useDiscoveryListStore.getState().clear();
  // Story 16.9: the Scout list (memory and the entry on the device) is the previous user's too.
  useScoutListStore.getState().clear();
  queryClient.getMutationCache().clear();
  // No observer at all: nobody holds it. (`type: 'inactive'` would also match a query whose observer is merely disabled, e.g. a protected page.)
  queryClient.removeQueries({ predicate: (query) => query.getObserversCount() === 0 });
}

const AuthSessionContext = createContext<AuthSessionContextType | undefined>(undefined);

export function AuthSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const posthog = usePostHog();
  const queryClient = useQueryClient();
  // Counts the cache discards. The `resetQueries` half waits for the render that has the new session: inside the auth event the mounted
  // observers still say `enabled: true`, so a reset there would refetch a protected page's queries with no token (UNAUTHENTICATED).
  const [dropEpoch, setDropEpoch] = useState(0);
  // The last signed-in user of this tab; kept through a sign-out. Only the different-account-without-SIGNED_OUT case (a sign-in finished
  // in another tab, which shares the cookies but not this tab's memory) needs it: every sign-out in this tab empties the cache itself.
  const lastUserId = useRef<string | null>(null);
  const forgetOtherAccount = useCallback(
    (next: Session | null) => {
      const userId = next?.user?.id;
      if (!userId) return;
      if (lastUserId.current && lastUserId.current !== userId) {
        discardCache(queryClient);
        setDropEpoch((n) => n + 1);
      }
      lastUserId.current = userId;
    },
    [queryClient],
  );
  const { mutateAsync: updateUserTimezone } = useUpdateUserTimezoneMutation(graphqlClient);

  // Story 17.1a (AC 10c): the time zone is saved once the consent gate has ended, one call per wait (not one per auth event). The provider sits
  // above the gate, so it reads the zustand store and not a context.
  const timezoneWait = useRef<Promise<void> | null>(null)
  const saveTimezone = useCallback(async () => {
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await updateUserTimezone({ timezone });
    } catch (e) {
      console.warn('Timezone capture failed:', e);
    }
  }, [updateUserTimezone]);

  const captureTimezone = useCallback((): Promise<void> => {
    if (timezoneWait.current) return timezoneWait.current;
    const run = (async () => {
      // `false`: the gate went back to idle while waiting (a sign-out): nothing to save.
      if (!(await waitUntilConsentSettled())) return;
      await saveTimezone();
    })().finally(() => {
      timezoneWait.current = null;
    });
    timezoneWait.current = run;
    return run;
  }, [saveTimezone]);

  // The auth handlers only ask; the call is made from an effect of the commit that carries the new session, so the gate (a layout effect of the
  // same commit) has already moved from `idle` to `loading` when `captureTimezone` reads it.
  const [timezoneAsks, setTimezoneAsks] = useState(0);
  const askTimezone = useCallback(() => setTimezoneAsks((n) => n + 1), []);
  useEffect(() => {
    if (timezoneAsks > 0) void captureTimezone();
  }, [timezoneAsks, captureTimezone]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    // Fetch initial session
    supabase.auth.getSession().then(({ data: { session: initialSession } }: { data: { session: Session | null } }) => {
      forgetOtherAccount(initialSession);
      setSession(initialSession);
      if (initialSession) {
        graphqlClient.setHeader('Authorization', `Bearer ${initialSession.access_token}`);
        localStorage.setItem('festgrid_has_session', 'true');
        askTimezone();
        setAnalyticsUserId(initialSession.user.id);
      } else {
        graphqlClient.setHeader('Authorization', '');
      }
      setIsLoading(false);
    });

    // Listen to changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, currentSession: Session | null) => {
      forgetOtherAccount(currentSession);
      setSession(currentSession);
      if (currentSession) {
        graphqlClient.setHeader('Authorization', `Bearer ${currentSession.access_token}`);
        askTimezone();
        // Kept even before the analytics question is answered, so a later yes is linked to this account (FIND-261227-9k2).
        setAnalyticsUserId(currentSession.user.id);

        if (event === 'SIGNED_IN') {
          // Identify in PostHog
          try {
            if (posthog) {
              posthog.identify(currentSession.user.id);
            }
          } catch (e) {
            console.warn('PostHog identify failed:', e);
          }

          // Check for signup vs login signal
          const hasSessionMarker = localStorage.getItem('festgrid_has_session');
          if (!hasSessionMarker) {
            // First time signing in
            localStorage.setItem('festgrid_has_session', 'true');
            try {
              if (posthog) posthog.capture('user_signed_up');
            } catch (e) {
              console.warn('PostHog capture user_signed_up failed:', e);
            }
          } else {
            // Recurrent sign in
            try {
              if (posthog) posthog.capture('user_logged_in');
            } catch (e) {
              console.warn('PostHog capture user_logged_in failed:', e);
            }
          }
        }
      } else {
        graphqlClient.setHeader('Authorization', '');
        if (event === 'SIGNED_OUT') {
          localStorage.removeItem('festgrid_has_session');
          // The one place all three ways out end: the navbar's signOut(), the automatic one when the API answers UNAUTHENTICATED
          // (graphql-client.ts) and a sign-out in another tab.
          lastUserId.current = null;
          // Story 17.2: end the analytics link to the account (new anonymous id, session and device id). The helper never throws; the
          // try/catch pins that nothing after it is skipped if that ever changes.
          try {
            resetPostHogIdentity();
          } catch (e) {
            console.warn('PostHog reset failed:', e);
          }
          discardCache(queryClient);
          setDropEpoch((n) => n + 1);
        }
      }
      setIsLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [posthog, askTimezone, forgetOtherAccount, queryClient]);

  // Set up me query. Variables must be `undefined` (not `{}`) to share the ['me']
  // cache key with AppShellWrapper/useRequireModerator/EventDetailWrapper — passing
  // `{}` here previously produced a distinct ['me', {}] key, so this provider (mounted
  // for the whole app) fetched `me` a second time on every page that also renders one
  // of those, independently of React Query's normal caching.
  const { refetch } = useMeQuery(
    graphqlClient,
    undefined,
    {
      enabled: !!session,
      retry: false,
    }
  );

  // Children's effects (which hand their new `enabled` to their observers) run before this one, and so does `useMeQuery` above: it must stay above this effect.
  useEffect(() => {
    if (dropEpoch > 0) void queryClient.resetQueries();
  }, [dropEpoch, queryClient]);

  // Re-run query whenever session token changes
  useEffect(() => {
    if (session) {
      refetch();
    }
  }, [session, refetch]);

  const signOut = async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
  };

  return (
    <AuthSessionContext.Provider value={{ session, user: session?.user ?? null, isLoading, signOut }}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession() {
  const context = useContext(AuthSessionContext);
  if (context === undefined) {
    throw new Error('useAuthSession must be used within an AuthSessionProvider');
  }
  return context;
}
