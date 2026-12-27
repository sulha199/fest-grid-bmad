'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FEATURE_INTEREST_CHANGES, type ComingSoonFeatureId, type FeatureInterestChange } from '@festgrid/shared-types';
import type { ComingSoonInterestStatus } from '@festgrid/ui';
import { graphqlClient } from '@/lib/graphql-client';
import { useGetMyFeatureInterestsQuery, useSetFeatureInterestMutation, type GetMyFeatureInterestsQuery } from '@/generated/graphql';

export const FEATURE_INTERESTS_QUERY_KEY = ['feature-interests'] as const;

/** What the popup shows and does: the stored state, the status of the call, and a save that answers what happened to the stored entry. */
export interface FeatureInterestSource {
  interested: boolean;
  status: ComingSoonInterestStatus;
  /** Rejects when the save failed. */
  set(next: boolean): Promise<FeatureInterestChange>;
}

/** The generated enum is not assignable to the shared union: this is the one place that maps it. */
function toChange(value: string): FeatureInterestChange {
  return (FEATURE_INTEREST_CHANGES as readonly string[]).includes(value) ? (value as FeatureInterestChange) : 'UNCHANGED';
}

/**
 * Reads `myFeatureInterests` (key `['feature-interests']`) and writes `setFeatureInterest`. The switch never flips before the answer:
 * the cache is updated from the answer of the server. `enabled` is false without a session, while the popup is closed or when the caller
 * brings its own source (the bell), so nothing goes to the network then.
 */
export function useFeatureInterest(featureId: ComingSoonFeatureId, enabled: boolean): FeatureInterestSource {
  const queryClient = useQueryClient();
  const query = useGetMyFeatureInterestsQuery(graphqlClient, undefined, { queryKey: FEATURE_INTERESTS_QUERY_KEY, enabled });
  const mutation = useSetFeatureInterestMutation(graphqlClient);
  const [saveFailed, setSaveFailed] = useState(false);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
    // A failure shown at an earlier opening is not shown again at the next one.
    if (enabled) setSaveFailed(false);
  }, [enabled]);

  const { mutateAsync } = mutation;
  const set = useCallback(
    async (next: boolean): Promise<FeatureInterestChange> => {
      setSaveFailed(false);
      try {
        const answer = await mutateAsync({ featureId, interested: next });
        const result = answer.setFeatureInterest;
        // The answer, not the tap, decides what the switch shows.
        queryClient.setQueryData<GetMyFeatureInterestsQuery>(FEATURE_INTERESTS_QUERY_KEY, (old) => {
          const others = (old?.myFeatureInterests ?? []).filter((id) => id !== result.featureId);
          return { myFeatureInterests: result.interested ? [...others, result.featureId] : others };
        });
        return toChange(result.change);
      } catch (error) {
        // A save still in flight when the dialog closed finishes silently: nobody looks at the error.
        if (enabledRef.current) setSaveFailed(true);
        throw error;
      }
    },
    [featureId, mutateAsync, queryClient],
  );

  let status: ComingSoonInterestStatus = 'ready';
  if (mutation.isPending) status = 'saving';
  else if (saveFailed || query.isError) status = 'error';
  else if (query.isPending) status = 'loading';

  return { interested: query.data?.myFeatureInterests.includes(featureId) ?? false, status, set };
}
