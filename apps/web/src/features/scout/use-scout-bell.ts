'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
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

/** A bell can take focus only when it is on the page and shown: `[hidden]` and CSS (`display: none`, `hidden lg:block`) both count. */
function isShown(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  // `checkVisibilityCSS` makes `visibility: hidden` (a closing sheet) count as not shown. The fallback (no `checkVisibility`) reads the
  // computed style: `display: none` on the bell or an ancestor, `[hidden]`, or `visibility: hidden`. (`getClientRects` would be empty for
  // every element in jsdom, which has no layout.)
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ checkVisibilityCSS: true });
  if (getComputedStyle(el).visibility === 'hidden') return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (node.hidden || getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

function findBell(target: { filterId: string; surface: BellSurface }): HTMLElement | null {
  const bells = Array.from(document.querySelectorAll<HTMLElement>('[data-scout-bell-id]')).filter((el) => el.dataset.scoutBellId === target.filterId && isShown(el));
  const inSheet = (el: HTMLElement) => el.closest('[data-sheet-header]') !== null;
  return (target.surface === 'scout_filter_editor' ? bells.find(inSheet) : bells.find((el) => !inSheet(el))) ?? null;
}

export interface ScoutBellState {
  /** The popup is open for this filter from this place. */
  open: { filterId: string; surface: BellSurface } | null;
  setOpen(open: boolean): void;
  /** The bell of a saved filter, for a row or for the editor header. */
  bellFor(filter: ScoutFilter, number: number, surface: BellSurface): ScoutBellProps;
  /** The popup's source for the filter that is open: its stored bell, the status of the call, and a save that answers `interestChange`. */
  interest: FeatureInterestSource;
  /** The place of the popup: the open one, or the last one while the popup fades out (so the closing frames and a late save keep it). */
  surface: BellSurface;
  /** Where focus goes when the popup closes: the bell of THIS filter, found again in the page (the row may have been drawn anew); else the page's own place. */
  restoreFocusTo: RefObject<HTMLElement | null>;
}

/**
 * Story 16.11 (B1, B5): the bell of each Scout filter. The popup state is local; the stored state is the filter's `notificationRequested`
 * in the `['scout-filters']` cache, which the answer of `setScoutFilterNotification` updates in place together with the
 * `['feature-interests']` entry. The switch never flips before the answer; a failed save keeps the old state and says so (`status`
 * `'error'`). Nothing is sent to anyone (PRO, not built). No id, keyword or place goes into a message, log or event.
 */
export function useScoutBell(filters: ScoutFilter[], fallbackFocus?: () => HTMLElement | null): ScoutBellState {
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

  const fallbackFocusRef = useRef(fallbackFocus);
  fallbackFocusRef.current = fallbackFocus;

  // While the popup fades out `open` is already null: the switch and the surface keep showing the filter it was open for.
  const shownFor = open ?? lastOpenRef.current;
  const openFilterId = shownFor?.filterId ?? null;
  const surface: BellSurface = shownFor?.surface ?? 'scout_filter_row';
  const requestedNow = openFilterId ? (filters.find((f) => f.id === openFilterId)?.notificationRequested ?? false) : false;

  // The filter of an open popup left the list (deleted or unreadable after a refetch, another tab): its switch would show off and a press
  // would be NOT_FOUND, so the popup closes.
  const openGone = open !== null && !filters.some((f) => f.id === open.filterId);
  useEffect(() => {
    if (openGone) setOpenState(null);
  }, [openGone]);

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
        if (userIdRef.current !== startedFor) {
          // The new user's lists were not written: they are read again.
          void queryClient.invalidateQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
          return 'UNCHANGED';
        }
        const result = answer.setScoutFilterNotification;
        // The answer, not the tap, decides what the switch shows. A refetch that started before the answer must not win.
        await queryClient.cancelQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
        await queryClient.cancelQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
        if (userIdRef.current !== startedFor) {
          void queryClient.invalidateQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: FEATURE_INTERESTS_QUERY_KEY });
          return 'UNCHANGED';
        }
        queryClient.setQueryData<GetMyScoutFiltersQuery>(SCOUT_FILTERS_QUERY_KEY, (old) => {
          if (!old || !old.myScoutFilters.items.some((item) => item.id === result.filter.id)) return old;
          return { ...old, myScoutFilters: { ...old.myScoutFilters, items: old.myScoutFilters.items.map((item) => (item.id === result.filter.id ? result.filter : item)) } };
        });
        // Always read again after the targeted write: the cancelled refetch may have carried a change from another tab (or the write found
        // no list or no item), and only the pressed filter was written.
        void queryClient.invalidateQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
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
        const found = target ? findBell(target) : null;
        // No bell of this filter that can take focus (deleted, the editor closed first, the other layout): the page's own place.
        return found ?? fallbackFocusRef.current?.() ?? null;
      },
    }),
    [],
  );

  return { open, setOpen, bellFor, interest, surface, restoreFocusTo };
}
