import { useCallback, useRef } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { FeatureInterestChange } from '@festgrid/shared-types';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { trackComingSoonChange } from '@/features/coming-soon/coming-soon-analytics';
import { FEATURE_INTERESTS_QUERY_KEY, toChange } from '@/features/coming-soon/use-feature-interest';
import type { GetMyFeatureInterestsQuery } from '@/generated/graphql';

/** The one feature id of the bell (AD-74). The popup, the analytics and the cache all use this literal through here. */
export const SCOUT_BELL_FEATURE_ID = 'scout_filter_notification' as const;

/**
 * The stored entry follows the answer of the server (Story 16.11, B5): `CREATED` puts the id into the cached `['feature-interests']`
 * list, `REMOVED` takes it out, `UNCHANGED` leaves it. Without a cached list there is nothing to correct: a one-item list is never
 * written as if it were the whole one.
 */
export function applyBellInterestChange(queryClient: QueryClient, change: FeatureInterestChange): void {
  if (change === 'UNCHANGED') return;
  let written = false;
  queryClient.setQueryData<GetMyFeatureInterestsQuery>(FEATURE_INTERESTS_QUERY_KEY, (old) => {
    if (!old) return old;
    written = true;
    const others = old.myFeatureInterests.filter((id) => id !== SCOUT_BELL_FEATURE_ID);
    return { myFeatureInterests: change === 'CREATED' ? [...others, SCOUT_BELL_FEATURE_ID] : others };
  });
  // No cached list: a fetch that was cancelled for this answer is not replaced by anything, so the list is read again.
  if (!written) void queryClient.invalidateQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
}

/**
 * The delete and the restore of a filter answer `interestChange`. The read of the answer is inside the try, so a null or odd answer of
 * a delete that has completed never turns into a reported failure. A running `['feature-interests']` fetch is cancelled first, like the
 * bell path does, so it cannot overwrite the answer. One analytics event per entry change; `UNCHANGED` sends none. Never throws.
 */
export async function followBellEntryChange(queryClient: QueryClient, readAnswer: () => string, sameSession: () => boolean = () => true): Promise<void> {
  try {
    const change = toChange(readAnswer());
    // Nothing changed for this request, but the cached list may still be behind: it is read again.
    if (change === 'UNCHANGED') {
      void queryClient.invalidateQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
      return;
    }
    await queryClient.cancelQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
    // The session changed while the delete or restore was in flight: the answer belongs to the earlier user, so it is neither written
    // into the new user's cache nor sent as an event under the new identity. The new user's list is read again.
    if (!sameSession()) {
      void queryClient.invalidateQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
      return;
    }
    applyBellInterestChange(queryClient, change);
    trackComingSoonChange(change, { featureId: SCOUT_BELL_FEATURE_ID, surface: 'scout_filter_row' });
  } catch {
    // best effort: the delete or restore is already done
  }
}

/**
 * `const sameSession = useSessionGuard()`: call `sameSession()` BEFORE a mutation to get a check; the check says whether the signed-in
 * user is still the one who started it (a sign-out or a switch in between gives `false`). Review round 3 (16.11).
 */
export function useSessionGuard(): () => () => boolean {
  const { session } = useAuthSession();
  const userIdRef = useRef(session?.user?.id ?? null);
  userIdRef.current = session?.user?.id ?? null;
  return useCallback(() => {
    const startedFor = userIdRef.current;
    return () => userIdRef.current === startedFor;
  }, []);
}
