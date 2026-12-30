'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSoftDeleteWithUndo } from '@festgrid/ui';
import { graphqlClient } from '@/lib/graphql-client';
import { SoftDeleteAction, useDeleteScoutFilterMutation, type GetMyScoutFiltersQuery } from '@/generated/graphql';
import { readScoutFilterError } from './scout-filter-error';
import { trackComingSoonChange } from '@/features/coming-soon/coming-soon-analytics';
import { toChange } from '@/features/coming-soon/use-feature-interest';
import { applyBellInterestChange, SCOUT_BELL_FEATURE_ID } from './scout-bell-cache';
import { SCOUT_FILTERS_QUERY_KEY } from './use-scout-filters';

/**
 * Story 16.10 (AC 8, owner 2026-12-30): Delete for a stored filter this version cannot read. The delete runs under the Blocking loader
 * (`isDeleting`), then the app's undo toast offers Restore. An undo refused at the cap says so (`restoreCap`), any other failure says
 * `restoreError`; the list of filters is invalidated after each. No message, toast or log line holds a part of the filter or its id.
 */
export function useDeleteUnreadableFilter(): { deleteUnreadable: (id: string) => Promise<void>; isDeleting: boolean } {
  const t = useTranslations('ScoutPage');
  const queryClient = useQueryClient();
  const { mutateAsync } = useDeleteScoutFilterMutation(graphqlClient);
  const { markPending } = useSoftDeleteWithUndo<string>();
  // How many deletes are under way (review round 2): one boolean let the Blocking loader go while another delete still ran.
  const [deleting, setDeleting] = useState(0);
  // Ids with a delete under way: a second press on the same row (a double click, Enter held) must not start a second delete.
  const inFlight = useRef<Set<string>>(new Set());

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
  }, [queryClient]);

  // The stored bell entry followed the delete or the restore (Story 16.11, B4): the cache follows and one event is sent; `UNCHANGED` sends none.
  const followEntry = useCallback(
    (answer: string) => {
      try {
        const change = toChange(answer);
        applyBellInterestChange(queryClient, change);
        trackComingSoonChange(change, { featureId: SCOUT_BELL_FEATURE_ID, surface: 'scout_filter_row' });
      } catch {
        // best effort: the delete or restore is already done
      }
    },
    [queryClient],
  );

  const deleteUnreadable = useCallback(
    async (id: string) => {
      if (inFlight.current.has(id)) return;
      inFlight.current.add(id);
      setDeleting((count) => count + 1);
      try {
        const deleted = await mutateAsync({ id, action: SoftDeleteAction.Delete });
        followEntry(deleted.deleteScoutFilter.interestChange);
      } catch (err) {
        const failure = readScoutFilterError(err);
        // Already gone elsewhere: nothing to undo, the refreshed list drops the row. Any other failure says so.
        if (failure.kind === 'not-found' || failure.kind === 'invalid-state') invalidate();
        else toast.error(t('unreadableDeleteError'));
        inFlight.current.delete(id);
        setDeleting((count) => Math.max(0, count - 1));
        return;
      }
      // The server has deleted: nothing below may report a failure. The cache step is best effort (the invalidate puts the truth back).
      try {
        await queryClient.cancelQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
        queryClient.setQueryData<GetMyScoutFiltersQuery>(SCOUT_FILTERS_QUERY_KEY, (old) =>
          old ? { ...old, myScoutFilters: { ...old.myScoutFilters, items: old.myScoutFilters.items.filter((f) => f.id !== id) } } : old,
        );
      } catch {
        // best effort
      }
      invalidate();
      inFlight.current.delete(id);
      setDeleting((count) => Math.max(0, count - 1));
      try {
        markPending(
          id,
          async () => {
            try {
              const restored = await mutateAsync({ id, action: SoftDeleteAction.Restore });
              followEntry(restored.deleteScoutFilter.interestChange);
              invalidate();
            } catch (err) {
              const failure = readScoutFilterError(err);
              invalidate();
              toast.error(failure.kind === 'cap' && failure.cap !== null ? t('restoreCap', { cap: failure.cap }) : t('restoreError'));
              // The hook logs what it catches: a raw ClientError carries the request variables (the id), so throw a message-only error.
              throw new Error('Restoring a Scout filter failed');
            }
          },
          { message: t('unreadableDeleted'), undoLabel: t('undo') },
        );
      } catch {
        // the toast is the only thing that failed; the filter is deleted
      }
    },
    [mutateAsync, queryClient, invalidate, markPending, followEntry, t],
  );

  return { deleteUnreadable, isDeleting: deleting > 0 };
}
