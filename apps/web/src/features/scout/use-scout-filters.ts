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
  /** Rows the web could not read (a malformed or unknown stored value): left out, so one bad row never takes the list down. */
  unreadableCount: number;
  /** Story 16.10 (owner 2026-12-30): the id and `position` of each unreadable row (`unreadableCount` equals its length), so the page can offer Delete for it. Never a part of the filter. */
  unreadable: { id: string; position: number }[];
  /**
   * `error` only when nothing has ever loaded: TanStack reports `error` with the old data kept when a BACKGROUND refetch fails (after the editor's
   * or a delete's invalidation, a focus refetch), and that must not hide a page that already has its rows (review round 2).
   */
  status: 'pending' | 'error' | 'success';
  /** The first read is waiting for the network (paused, offline): `pending` for ever until the connection returns (review round 2). */
  paused: boolean;
}

/** Story 16.8 (AC 19): `getMyScoutFilters` under `['scout-filters']`; requested only with a session. Story 16.10 consumes it. */
export function useScoutFilters(): UseScoutFiltersResult {
  const { session } = useAuthSession();
  const query = useGetMyScoutFiltersQuery(graphqlClient, undefined, { queryKey: SCOUT_FILTERS_QUERY_KEY, enabled: !!session });
  const data = query.data;
  const { filters, unreadable } = useMemo(() => {
    const readable: ScoutFilter[] = [];
    const unreadable: { id: string; position: number }[] = [];
    for (const item of data?.myScoutFilters.items ?? []) {
      try {
        readable.push(mapScoutFilter(item));
      } catch {
        unreadable.push({ id: item.id, position: item.position }); // the mapper's message holds no filter content, and nothing is logged here
      }
    }
    return { filters: readable.sort((a, b) => a.position - b.position), unreadable: unreadable.sort((a, b) => a.position - b.position) };
  }, [data]);
  return { filters, limit: data?.myScoutFilters.limit ?? null, unreadableCount: unreadable.length, unreadable, status: query.status === 'error' && data ? 'success' : query.status, paused: !data && query.fetchStatus === 'paused' };
}
