'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BlockingLoader, ScoutFilterEditor, useSoftDeleteWithUndo, ConfirmActionDialog, type ScoutBellProps, type ScoutFilterEditorLabels } from '@festgrid/ui';
import { EventCategory, EventType, withoutHeldInputValues, type ScoutFilter, type ScoutFilterParts } from '@festgrid/shared-types';
import { normalizeScoutFilterParts, validateScoutFilterParts, SCOUT_KEYWORD_MAX_LENGTH, type ScoutFilterIssue } from '@festgrid/domain/scout';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { graphqlClient } from '@/lib/graphql-client';
import {
  SoftDeleteAction,
  useCreateScoutFilterMutation,
  useDeleteScoutFilterMutation,
  useGetMyLocationsQuery,
  useUpdateScoutFilterMutation,
  type GetMyScoutFiltersQuery,
} from '@/generated/graphql';
import { ComingSoon, useComingSoonFeatureText } from '@/features/coming-soon/ComingSoon';
import { trackComingSoonChange } from '@/features/coming-soon/coming-soon-analytics';
import { toChange } from '@/features/coming-soon/use-feature-interest';
import { applyBellInterestChange, SCOUT_BELL_FEATURE_ID } from './scout-bell-cache';
import { ScoutLocationDialogConnected } from './ScoutLocationDialogConnected';
import { describeScoutLocation, isScoutSavedLocationGone } from './describe-scout-location';
import { mapScoutFilter, toScoutFilterInput } from './map-scout-filter';
import { readScoutFilterError } from './scout-filter-error';
import { focusOpenerOrFallback } from './focus-after-close';
import { partsDiffer } from './scout-parts-differ';
import { SCOUT_FILTERS_QUERY_KEY } from './use-scout-filters';

export interface ScoutFilterEditorConnectedProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The filter to edit; `null` is a new one. */
  filter: ScoutFilter | null;
  filterNumber: number;
  /** The control that opened the sheet: focus goes back to it on close (also on the cap path, where the popup opens). */
  restoreFocusTo?: RefObject<HTMLElement | null>;
  /** Story 16.11: the bell of the filter being edited, shown in the header; absent for a new filter. The page builds it (the popup is the page's). */
  bell?: ScoutBellProps;
}

const EMPTY_PARTS: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };

type CachedList = GetMyScoutFiltersQuery;
type CachedFilter = CachedList['myScoutFilters']['items'][number];

const partsOf = (filter: ScoutFilter | null): ScoutFilterParts =>
  filter
    ? { types: [...filter.types], categories: [...filter.categories], keyword: filter.keyword, time: filter.time, location: filter.location }
    : EMPTY_PARTS;

/** Puts one filter into the cached list: replaces by id, else inserts; the list stays in `position` order. */
function upsertCached(old: CachedList | undefined, item: CachedFilter): CachedList | undefined {
  if (!old) return old;
  const items = old.myScoutFilters.items.some((f) => f.id === item.id)
    ? old.myScoutFilters.items.map((f) => (f.id === item.id ? item : f))
    : [...old.myScoutFilters.items, item];
  return { ...old, myScoutFilters: { ...old.myScoutFilters, items: [...items].sort((a, b) => a.position - b.position) } };
}

/**
 * Wires `ScoutFilterEditor` to the app (Story 16.8, AD-73): the draft is local state, applied on Save (a form, not a list
 * filter: AD-18 does not apply). Its only analytics: a Delete or an Undo sends `coming_soon_unsubscribed` / `coming_soon_subscribed`
 * when the answer says the stored bell entry was removed or made (AD-74 rule 3, Story 16.11); the other events of its flow come from `ComingSoon`. No message, toast or log line holds a keyword, place, coordinate or id.
 */
export function ScoutFilterEditorConnected({ open, onOpenChange, filter, filterNumber, restoreFocusTo, bell }: ScoutFilterEditorConnectedProps) {
  const t = useTranslations('ScoutFilterEditor');
  const tType = useTranslations('EventType');
  const tCategory = useTranslations('EventCategory');
  const queryClient = useQueryClient();
  const { session } = useAuthSession();

  // The filter this opening edits, frozen at open: a refetched or swapped `filter` prop never changes what Save, Delete or Undo act on.
  const [target, setTarget] = useState<ScoutFilter | null>(filter);
  const [baseline, setBaseline] = useState<ScoutFilterParts>(() => partsOf(filter));
  const [draft, setDraft] = useState<ScoutFilterParts>(() => partsOf(filter));
  const [serverIssues, setServerIssues] = useState<ScoutFilterIssue[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<'save' | 'delete'>('save');
  // The filter was deleted elsewhere (an update answered not-found or invalid-state): Save stays off, the sheet says why.
  const [filterGone, setFilterGone] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [capOpen, setCapOpen] = useState(false);
  const [capPending, setCapPending] = useState(false);
  const locationRowRef = useRef<HTMLButtonElement | null>(null);

  // Every opening starts again from `filter` (during render, so the first frame of the sheet is never a stale draft).
  const [wasOpen, setWasOpen] = useState(false);
  // True once this opening has seen a fresh answer for the saved places; it never goes back to false during the opening.
  const [locationsSettled, setLocationsSettled] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const initial = partsOf(filter);
      setTarget(filter);
      setBaseline(initial);
      setDraft(initial);
      setServerIssues([]);
      setSaveError(null);
      setFilterGone(false);
      setLocationsSettled(false);
    } else {
      setLocationOpen(false);
      setDiscardOpen(false);
    }
  }

  const hasSession = !!session;
  const savedQuery = useGetMyLocationsQuery(graphqlClient, {}, { enabled: open && hasSession });
  // A cached list can be stale on opening (a place added on another device): the first judgment waits for a fresh answer. After that a
  // background refetch (window focus, the invalidate after the location dialog) keeps the last answer, so nothing flickers.
  if (open && !locationsSettled && savedQuery.data !== undefined && !savedQuery.isFetching) setLocationsSettled(true);
  const savedLocations = useMemo(
    () => (savedQuery.data ? savedQuery.data.myLocations.map((l) => ({ id: l.id, name: l.name })) : null),
    [savedQuery.data],
  );

  const { mutateAsync: createFilter } = useCreateScoutFilterMutation(graphqlClient);
  const { mutateAsync: updateFilter } = useUpdateScoutFilterMutation(graphqlClient);
  const { mutateAsync: deleteFilter } = useDeleteScoutFilterMutation(graphqlClient);

  const invalidateList = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
  }, [queryClient]);
  // Every list write first cancels a fetch that is still in flight, so its older answer cannot overwrite the write; the caller
  // invalidates after it, so the server's answer is the last word.
  const writeToList = useCallback(
    async (item: CachedFilter) => {
      await queryClient.cancelQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
      queryClient.setQueryData<CachedList>(SCOUT_FILTERS_QUERY_KEY, (old) => upsertCached(old, item));
    },
    [queryClient],
  );
  const removeFromList = useCallback(
    async (id: string) => {
      await queryClient.cancelQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY });
      queryClient.setQueryData<CachedList>(SCOUT_FILTERS_QUERY_KEY, (old) =>
        old ? { ...old, myScoutFilters: { ...old.myScoutFilters, items: old.myScoutFilters.items.filter((f) => f.id !== id) } } : old,
      );
    },
    [queryClient],
  );

  const { markPending } = useSoftDeleteWithUndo<string>();

  // Before the first fresh answer, and when the query failed with no data at all, nothing is judged: an unknown list never marks a
  // place gone (and never blocks Save on its own).
  const knownLocations = locationsSettled ? savedLocations : null;

  // Issues: the one validator, plus a saved place that is gone (an id missing from the loaded list), plus the last server refusal.
  const issues = useMemo(() => {
    const found = validateScoutFilterParts(normalizeScoutFilterParts(draft));
    const all = [...found, ...serverIssues];
    if (isScoutSavedLocationGone(draft.location, knownLocations)) all.push('LOCATION_SHAPE_INVALID');
    return [...new Set(all)];
  }, [draft, serverIssues, knownLocations]);

  const isDirty = useMemo(() => partsDiffer(draft, baseline), [draft, baseline]);

  const changeDraft = (next: ScoutFilterParts) => {
    setDraft(next);
    setServerIssues([]);
    // A filter that is gone stays gone: its reason is the description of the switched-off Save until a new opening.
    if (!filterGone) setSaveError(null);
  };

  const busy = isSaving;
  const handleOpenChange = (next: boolean) => {
    if (next) {
      onOpenChange(true);
      return;
    }
    if (busy) return; // the sheet cannot be closed while a write runs
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  };

  // The cap path: focus must be on the opener when the popup is asked for, and the sheet's focus trap would pull it back while the
  // sheet is still mounted. So the sheet closes first; in the next commit (sheet gone) focus moves to the opener and the popup opens.
  useEffect(() => {
    if (open || !capPending) return;
    setCapPending(false);
    focusOpenerOrFallback(restoreFocusTo?.current);
    setCapOpen(true);
  }, [open, capPending, restoreFocusTo]);

  const handleSave = async () => {
    if (busy || filterGone || issues.length > 0) return;
    if (target && !isDirty) {
      onOpenChange(false); // nothing changed: no request
      return;
    }
    setBusyAction('save');
    setIsSaving(true);
    setSaveError(null);
    try {
      const input = toScoutFilterInput(normalizeScoutFilterParts(draft));
      const saved = target
        ? (await updateFilter({ id: target.id, input })).updateScoutFilter
        : (await createFilter({ input })).createScoutFilter;
      await writeToList(saved);
      invalidateList();
      onOpenChange(false);
    } catch (err) {
      const failure = readScoutFilterError(err);
      if (failure.kind === 'cap' && !target) {
        invalidateList();
        setCapPending(true);
        onOpenChange(false);
      } else if (failure.kind === 'invalid') {
        setServerIssues(failure.issues);
      } else if (failure.kind === 'location-gone') {
        setServerIssues(['LOCATION_NOT_FOUND']);
        void savedQuery.refetch(); // the query's own key, never a hand-written copy of it
      } else if (target && (failure.kind === 'not-found' || failure.kind === 'invalid-state')) {
        // An update of a filter that is gone elsewhere: say so in the sheet, switch Save off, refresh the list.
        setFilterGone(true);
        setSaveError(t('saveError.notFound'));
        invalidateList();
      } else {
        setSaveError(t('saveError.generic'));
      }
    } finally {
      setIsSaving(false);
    }
  };

  // The stored entry changed with the filter (its last bell went or came back): the cache follows and one event is sent. `UNCHANGED` sends none.
  const trackBellEntryChange = (answer: string) => {
    try {
      const change = toChange(answer);
      applyBellInterestChange(queryClient, change);
      trackComingSoonChange(change, { featureId: SCOUT_BELL_FEATURE_ID, surface: 'scout_filter_row' });
    } catch {
      // the delete or restore is already done: nothing here may report a failure
    }
  };

  const handleDelete = async () => {
    if (busy || !target) return;
    setBusyAction('delete');
    setIsSaving(true);
    setSaveError(null);
    const doomed = target;
    try {
      const deleted = await deleteFilter({ id: doomed.id, action: SoftDeleteAction.Delete });
      trackBellEntryChange(deleted.deleteScoutFilter.interestChange);
    } catch (err) {
      const failure = readScoutFilterError(err);
      if (failure.kind === 'not-found' || failure.kind === 'invalid-state') {
        // Already gone elsewhere: close, refresh the list, no undo.
        invalidateList();
        onOpenChange(false);
      } else {
        setSaveError(t('deleteError'));
      }
      setIsSaving(false);
      return;
    }
    // The server has deleted: nothing below may report a failure. The cache steps are best effort (the invalidate puts the truth back).
    try {
      await removeFromList(doomed.id);
    } catch {
      // best effort
    }
    invalidateList();
    onOpenChange(false);
    setIsSaving(false);
    try {
      markPending(
        doomed.id,
        async () => {
          try {
            const restored = await deleteFilter({ id: doomed.id, action: SoftDeleteAction.Restore });
            trackBellEntryChange(restored.deleteScoutFilter.interestChange);
            try {
              if (restored.deleteScoutFilter.filter) await writeToList(restored.deleteScoutFilter.filter);
            } catch {
              // best effort: the invalidate below refreshes the list
            }
            invalidateList();
          } catch (err) {
            const failure = readScoutFilterError(err);
            // The cache may lack a filter that was restored elsewhere: refresh, so a retry is judged on the truth.
            invalidateList();
            toast.error(failure.kind === 'cap' && failure.cap !== null ? t('restoreCap', { cap: failure.cap }) : t('restoreError'));
            // The hook logs what it catches: a raw ClientError carries the request variables (the id), so throw a message-only error.
            throw new Error('Restoring a Scout filter failed');
          }
        },
        { message: t('deletedToast', { number: filterNumber }), undoLabel: t('undo') },
      );
    } catch {
      // the toast is the only thing that failed; the filter is deleted
    }
  };

  const typeOptions = useMemo(
    () => withoutHeldInputValues(Object.values(EventType), baseline.types).map((value) => ({ value, label: safeLabel(tType, value) })),
    [baseline.types, tType],
  );
  const categoryOptions = useMemo(
    () => withoutHeldInputValues(Object.values(EventCategory), baseline.categories).map((value) => ({ value, label: safeLabel(tCategory, value) })),
    [baseline.categories, tCategory],
  );

  const labels: ScoutFilterEditorLabels = {
    title: t('title', { number: filterNumber }),
    description: t('description'),
    close: t('close'),
    rule: t('rule'),
    keywordLabel: t('keywordLabel'),
    keywordPlaceholder: t('keywordPlaceholder'),
    timeLabel: t('timeLabel'),
    time: {
      ANYTIME: t('time.ANYTIME'),
      TODAY: t('time.TODAY'),
      NEXT_7_DAYS: t('time.NEXT_7_DAYS'),
      THIS_WEEKEND: t('time.THIS_WEEKEND'),
      THIS_MONTH: t('time.THIS_MONTH'),
    },
    locationLabel: t('locationLabel'),
    locationChoose: t('locationChoose'),
    typeLabel: t('typeLabel'),
    categoryLabel: t('categoryLabel'),
    save: t('save'),
    saving: t('saving'),
    deleting: t('deleting'),
    delete: t('delete'),
    reason: {
      EMPTY_FILTER: t('reason.EMPTY_FILTER'),
      KEYWORD_INVALID: t('reason.KEYWORD_INVALID'),
      KEYWORD_TOO_LONG: t('reason.KEYWORD_TOO_LONG', { max: SCOUT_KEYWORD_MAX_LENGTH }),
      RADIUS_OUT_OF_RANGE: t('reason.RADIUS_OUT_OF_RANGE'),
      PLACE_INVALID: t('reason.PLACE_INVALID'),
      LOCATION_SHAPE_INVALID: t('reason.LOCATION_SHAPE_INVALID'),
      LOCATION_NOT_FOUND: t('reason.LOCATION_NOT_FOUND'),
    },
  };

  const locationSummary = describeScoutLocation(
    { location: draft.location, savedLocations: knownLocations },
    {
      everywhere: t('location.everywhere'),
      currentPosition: t('location.currentPosition'),
      savedGone: t('location.savedGone'),
      saved: t('location.saved'),
      radius: (km) => t('location.radius', { km }),
    },
  );

  const capText = useComingSoonFeatureText('scout_extra_filter');

  return (
    <>
      <ScoutFilterEditor
        open={open}
        onOpenChange={handleOpenChange}
        filterNumber={filterNumber}
        value={draft}
        onChange={changeDraft}
        issues={issues}
        isSaving={isSaving}
        busyAction={busyAction}
        saveBlocked={filterGone}
        saveError={saveError}
        locationSummary={locationSummary}
        onOpenLocation={() => setLocationOpen(true)}
        typeOptions={typeOptions}
        categoryOptions={categoryOptions}
        onSave={() => void handleSave()}
        onDelete={target ? () => void handleDelete() : undefined}
        bell={target ? bell : undefined}
        locationRowRef={locationRowRef}
        onCloseAutoFocus={(event) => {
          // Radix would focus the trigger it knows (none here): put focus on the opener, or on the page's heading when the opener is gone.
          event.preventDefault();
          focusOpenerOrFallback(restoreFocusTo?.current);
        }}
        labels={labels}
      />

      {/* Siblings of the sheet, never children: each opens over it and Escape closes only the top layer. */}
      <ScoutLocationDialogConnected
        open={open && locationOpen}
        onOpenChange={setLocationOpen}
        value={draft.location}
        onConfirm={(location) => changeDraft({ ...draft, location })}
        restoreFocusTo={locationRowRef}
      />

      <ConfirmActionDialog
        open={open && discardOpen}
        title={t('discard.title')}
        description={t('discard.description')}
        confirmLabel={t('discard.confirm')}
        cancelLabel={t('discard.cancel')}
        confirmVariant="destructive"
        onConfirm={() => {
          setDiscardOpen(false);
          onOpenChange(false);
        }}
        onCancel={() => setDiscardOpen(false)}
      />

      {/* The loader is the one live region of a write: the editor's own status line stays quiet while saving. */}
      <BlockingLoader active={isSaving} label={busyAction === 'delete' ? t('deleting') : t('saving')} />

      <ComingSoon
        featureId="scout_extra_filter"
        surface="scout_filter_editor"
        open={capOpen}
        onOpenChange={setCapOpen}
        title={capText.title}
        description={capText.description}
        showProBadge
      />
    </>
  );
}

function safeLabel(translate: (key: string) => string, value: string): string {
  try {
    return translate(value) || value;
  } catch {
    return value;
  }
}
