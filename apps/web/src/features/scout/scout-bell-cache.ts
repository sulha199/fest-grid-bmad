import type { QueryClient } from '@tanstack/react-query';
import type { FeatureInterestChange } from '@festgrid/shared-types';
import { FEATURE_INTERESTS_QUERY_KEY } from '@/features/coming-soon/use-feature-interest';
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
  queryClient.setQueryData<GetMyFeatureInterestsQuery>(FEATURE_INTERESTS_QUERY_KEY, (old) => {
    if (!old) return old;
    const others = old.myFeatureInterests.filter((id) => id !== SCOUT_BELL_FEATURE_ID);
    return { myFeatureInterests: change === 'CREATED' ? [...others, SCOUT_BELL_FEATURE_ID] : others };
  });
}
