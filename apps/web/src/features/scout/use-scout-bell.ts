'use client';

import { useCallback, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ComingSoonSurface, FeatureInterestChange, ScoutFilter } from '@festgrid/shared-types';
import type { ScoutBellProps } from '@festgrid/ui';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { graphqlClient } from '@/lib/graphql-client';
import { useSetScoutFilterNotificationMutation, type GetMyScoutFiltersQuery } from '@/generated/graphql';
import { FEATURE_INTERESTS_QUERY_KEY, toChange, type FeatureInterestSource } from '@/features/coming-soon/use-feature-interest';
import { applyBellInterestChange } from './scout-bell-cache';
import { SCOUT_FILTERS_QUERY_KEY } from './use-scout-filters';

type BellSurface = Extract<ComingSoonSurface, 'scout_filter_row' | 'scout_filter_editor'>;

export interface ScoutBellState {
  /** The popup is open for this filter from this place. */
  open: { filterId: string; surface: BellSurface } | null;
  setOpen(open: boolean): void;
  /** The bell of a saved filter, for a row or for the editor header. */
  bellFor(filter: ScoutFilter, number: number, surface: BellSurface): ScoutBellProps;
  /** The popup's source for the filter that is open: its stored bell, the status of the call, and a save that answers `interestChange`. */
  interest: FeatureInterestSource;
  /** Where focus goes when the popup closes: the bell of THIS filter, found again in the page (the row may have been drawn anew). */
  restoreFocusTo: RefObject<HTMLElement | null>;
}

/**
 * Story 16.11 (B1, B5): the bell of each Scout filter. The popup state is local; the stored state is the filter's `notificationRequested`
 * in the `['scout-filters']` cache, which the answer of `setScoutFilterNotification` updates in place together with the
 * `['feature-interests']` entry. The switch never flips before the answer; a failed save keeps the old state and says so (`status`
 * `'error'`). Nothing is sent to anyone (PRO, not built). No id, keyword or place goes into a message, log or event.
 */
export function useScoutBell(filters: ScoutFilter[]): ScoutBellState {
  const t = useTranslations('ScoutPage');
  const queryClient = useQueryClient();
  const { session } = useAuthSession();
  const userId = session?.user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const { mutateAsync, isPending } = useSetScoutFilterNotificationMutation(graphqlClient);
  const [open, setOpenState] = useState<ScoutBellState['open']>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  // Kept after the popup closed: Radix gives focus back in a later task, when `open` is already null.
  const lastOpenRef = useRef(open);
  if (open) lastOpenRef.current = open;

  const openFilterId = open?.filterId ?? null;
  const requestedNow = openFilterId ? (filters.find((f) => f.id === openFilterId)?.notificationRequested ?? false) : false;

  const setOpen = useCallback((next: boolean) => {
    if (!next) setOpenState(null);
  }, []);

  const bellFor = useCallback(
    (filter: ScoutFilter, number: number, surface: BellSurface): ScoutBellProps => ({
      requested: filter.notificationRequested,
      name: t('bellName', { number }),
      waitingText: t('bellWaiting'),
      proLabel: t('bellPro'),
      bellId: filter.id,
      onPress: (event: MouseEvent<HTMLButtonElement>) => {
        // Safari and Firefox on macOS do not focus a button on click: the popup gives focus back to what had it when it was asked for.
        event.currentTarget.focus();
        setSaveFailed(false);
        setOpenState({ filterId: filter.id, surface });
      },
    }),
    [t],
  );

  const set = useCallback(
    async (next: boolean): Promise<FeatureInterestChange> => {
      const target = openRef.current;
      if (!target) return 'UNCHANGED';
      setSaveFailed(false);
      const startedFor = userIdRef.current;
      try {
        const answer = await mutateAsync({ id: target.filterId, requested: next });
        // A session that changed while the save was in flight: the answer belongs to the earlier user and is not written anywhere.
        if (userIdRef.current !== startedFor) return 'UNCHANGED';
        const result = answer.setScoutFilterNotification;
        // The answer, not the tap, decides what the switch shows. A refetch that started before the answer must not win.
        await queryClient.cancelQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
        await queryClient.cancelQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
        if (userIdRef.current !== startedFor) return 'UNCHANGED';
        queryClient.setQueryData<GetMyScoutFiltersQuery>(SCOUT_FILTERS_QUERY_KEY, (old) =>
          old
            ? { ...old, myScoutFilters: { ...old.myScoutFilters, items: old.myScoutFilters.items.map((item) => (item.id === result.filter.id ? result.filter : item)) } }
            : old,
        );
        const change = toChange(result.interestChange);
        applyBellInterestChange(queryClient, change);
        return change;
      } catch (error) {
        // A save that finishes after the popup closed fails silently: nobody looks at the error.
        if (openRef.current) setSaveFailed(true);
        throw error;
      }
    },
    [mutateAsync, queryClient],
  );

  const interest: FeatureInterestSource = useMemo(
    () => ({ interested: requestedNow, status: isPending ? 'saving' : saveFailed ? 'error' : 'ready', set }),
    [requestedNow, isPending, saveFailed, set],
  );

  const restoreFocusTo = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current(): HTMLElement | null {
        const target = lastOpenRef.current;
        if (!target) return null;
        const bells = Array.from(document.querySelectorAll<HTMLElement>('[data-scout-bell-id]')).filter((el) => el.dataset.scoutBellId === target.filterId && el.isConnected);
        const inSheet = (el: HTMLElement) => el.closest('[data-sheet-header]') !== null;
        return (target.surface === 'scout_filter_editor' ? bells.find(inSheet) : bells.find((el) => !inSheet(el) && !el.closest('[hidden]'))) ?? null;
      },
    }),
    [],
  );

  return { open, setOpen, bellFor, interest, restoreFocusTo };
}
