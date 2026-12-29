'use client';

import { useMemo } from 'react';
import type { ScoutFilter } from '@festgrid/shared-types';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { graphqlClient } from '@/lib/graphql-client';
import { useGetMyScoutFiltersQuery } from '@/generated/graphql';
import { mapScoutFilter } from './map-scout-filter';

export const SCOUT_FILTERS_QUERY_KEY = ['scout-filters'] as const;

export interface UseScoutFiltersResult {
  /** Active filters, in `position` order. */
  filters: ScoutFilter[];
  /** The server's cap; `null` for a moderator (no cap) and while nothing has loaded. */
  limit: number | null;
  status: 'pending' | 'error' | 'success';
}

/** Story 16.8 (AC 19): `getMyScoutFilters` under `['scout-filters']`; requested only with a session. Story 16.10 consumes it. */
export function useScoutFilters(): UseScoutFiltersResult {
  const { session } = useAuthSession();
  const query = useGetMyScoutFiltersQuery(graphqlClient, undefined, { queryKey: SCOUT_FILTERS_QUERY_KEY, enabled: !!session });
  const data = query.data;
  const filters = useMemo(() => (data ? data.myScoutFilters.items.map(mapScoutFilter).sort((a, b) => a.position - b.position) : []), [data]);
  return { filters, limit: data?.myScoutFilters.limit ?? null, status: query.status };
}
