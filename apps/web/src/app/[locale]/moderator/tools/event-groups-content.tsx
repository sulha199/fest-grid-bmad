'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryState, parseAsString } from 'nuqs';
import { toast } from 'sonner';
import { usePostHog } from '@festgrid/analytics';
import {
  Badge,
  BlockingLoader,
  Button,
  ConfirmActionDialog,
  PaginationControls,
  RouteLoader,
  StatusBadge,
  useListPaginationController,
} from '@festgrid/ui';
import { useRequireModerator } from '@/features/auth/use-require-moderator';
import { usePaginationLabels } from '@/features/pagination/use-pagination-labels';
import { useReportConnectionPageMeta } from '@/features/pagination/use-report-connection-page-meta';
import { EmptyPageNotice } from '@/features/pagination/empty-page-notice';
import {
  EventGroupKind,
  EventGroupStatus,
  useChangeGroupKindMutation,
  useDetachEventMutation,
  useDissolveGroupMutation,
  useMarkGroupReviewedMutation,
  useQueryEventGroup,
  useQueryEventGroups,
  useRenameGroupMutation,
} from './event-groups-hooks';
import { EventGroupMembers, type GroupMember } from './event-groups-members';
import { dayRangeLabel } from './event-groups-format';

const PAGE_SIZE = 10;
const NO_FILTERS = {};
const NAME_MAX = 120;
/**
 * The input's `maxLength` counts UTF-16 units and the server bound counts characters (code points, at most two units each), so it is twice
 * `NAME_MAX`: no valid name is cut, and an over-long paste still reaches the inline error (`handleRename` counts code points).
 */
const NAME_INPUT_MAX_UNITS = NAME_MAX * 2;
const INPUT_CLASS =
  'min-h-11 w-full rounded-md border-2 border-field-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive';

const KIND_KEY = { SERIES: 'eventGroupsKindSeries', PROGRAMME: 'eventGroupsKindProgramme', ACTIVITY: 'eventGroupsKindActivity' } as const;
const SOURCE_KEY = {
  SERIES_EXACT: 'eventGroupsSourceSeriesExact',
  SERIES_CONTAINMENT: 'eventGroupsSourceSeriesContainment',
  SERIES_CROSS_ACCOUNT: 'eventGroupsSourceSeriesCrossAccount',
  PROGRAMME_TITLE: 'eventGroupsSourceProgrammeTitle',
  ACTIVITY_TYPE: 'eventGroupsSourceActivityType',
} as const;

type GroupSummary = {
  id: string;
  name: string;
  kind: keyof typeof KIND_KEY;
  source: keyof typeof SOURCE_KEY;
  needsReview: boolean;
  memberCount: number;
};

function StatusBlock({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-4">
      <h3 className="font-semibold">{message}</h3>
      <Button variant="outline" className="mt-3" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg border bg-muted/50" />
      ))}
    </div>
  );
}

type DetailProps = {
  groupId: string;
  locale: string;
  announce: (text: string) => void;
  refetchList: () => Promise<unknown>;
  onBack: () => void;
  focusOnOpen: boolean;
  consumeFocusOnOpen: () => void;
};

/** One group. The parent keys it by the group id, so a draft, an error mark or an open dialog never carries over to another group. */
function EventGroupDetail({ groupId, locale, announce, refetchList, onBack, focusOnOpen, consumeFocusOnOpen }: DetailProps) {
  const t = useTranslations('ModeratorToolsPage');
  const posthog = usePostHog();
  const uid = useId();
  const detail = useQueryEventGroup(groupId, true);
  const detach = useDetachEventMutation();
  const rename = useRenameGroupMutation();
  const changeKind = useChangeGroupKindMutation();
  const dissolve = useDissolveGroupMutation();
  const markReviewed = useMarkGroupReviewedMutation();
  // One flag for a whole action: the mutation AND the refetch after it, so nothing can be pressed again on stale data.
  const [working, setWorking] = useState(false);
  const busy = working || detach.isPending || rename.isPending || changeKind.isPending || dissolve.isPending || markReviewed.isPending;
  const [dissolveOpen, setDissolveOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const membersHeadingRef = useRef<HTMLHeadingElement>(null);
  // Focus moves only once the blocking loader is gone (`working` false): while it is up, it holds focus and gives it back to the old control.
  const focusAfterWork = useRef<React.RefObject<HTMLHeadingElement | null> | null>(null);
  useEffect(() => {
    if (!working && focusAfterWork.current) {
      focusAfterWork.current.current?.focus();
      focusAfterWork.current = null;
    }
  }, [working]);

  const group = detail.data?.moderatorEventGroup ?? null;
  const members = (group?.members ?? []) as GroupMember[];
  const loadedId = group?.id;

  // Opened from the list: the list row that held focus is gone, so focus goes to the group's heading.
  useEffect(() => {
    if (focusOnOpen && loadedId && headingRef.current) {
      headingRef.current.focus();
      consumeFocusOnOpen();
    }
  }, [focusOnOpen, loadedId, consumeFocusOnOpen]);

  const refreshAll = async () => {
    await Promise.allSettled([refetchList(), detail.refetch()]);
  };

  /** Runs one action under the `working` flag. A failure (also "another moderator acted first") toasts and refreshes the detail and the list. */
  const run = async (what: string, action: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    try {
      await action();
    } catch (err) {
      console.error(`Failed to ${what}`, err);
      toast.error(t('eventGroupsErrorGeneric'));
      await refreshAll();
    } finally {
      setWorking(false);
    }
  };

  const backButton = (
    <Button variant="outline" onClick={onBack}>
      {t('eventGroupsBack')}
    </Button>
  );

  if (detail.isLoading) {
    return (
      <div className="space-y-4">
        {backButton}
        <Skeleton label={t('eventGroupsLoading')} />
      </div>
    );
  }
  if (detail.error) {
    return (
      <div className="space-y-4">
        {backButton}
        <StatusBlock message={t('eventGroupsErrorGeneric')} retryLabel={t('eventGroupsRetry')} onRetry={() => void detail.refetch()} />
      </div>
    );
  }
  if (!group || group.status !== EventGroupStatus.Active) {
    return (
      <div className="space-y-4">
        <p>{t('eventGroupsNotFound')}</p>
        {backButton}
      </div>
    );
  }

  const handleDetach = (member: GroupMember) =>
    run('detach an event from its group', async () => {
      const result = await detach.mutateAsync(member.id);
      const groupDissolved = result.status === EventGroupStatus.Dissolved;
      posthog.capture('moderator_event_group_detached', { groupId: group.id, eventId: member.id, groupDissolved });
      announce(t('eventGroupsDetached'));
      if (groupDissolved) {
        // The detail has nothing left to show: refresh the list only, then leave (the announcement lives above this component).
        await refetchList();
        onBack();
      } else {
        await refreshAll();
        focusAfterWork.current = membersHeadingRef;
      }
    });

  const handleRename = (event: React.FormEvent) => {
    event.preventDefault();
    const name = (nameDraft ?? group.name).trim();
    const length = [...name].length;
    if (length < 1 || length > NAME_MAX) {
      setNameError(true);
      return;
    }
    setNameError(false);
    if (name === group.name) {
      setNameDraft(null);
      return;
    }
    void run('rename an event group', async () => {
      await rename.mutateAsync({ id: group.id, name });
      posthog.capture('moderator_event_group_renamed', { groupId: group.id });
      setNameDraft(null);
      announce(t('eventGroupsRenamed'));
      await refreshAll();
    });
  };

  const handleChangeKind = (kind: EventGroupKind) => {
    if (kind === group.kind) return;
    void run('change the kind of an event group', async () => {
      await changeKind.mutateAsync({ id: group.id, kind });
      posthog.capture('moderator_event_group_kind_changed', { groupId: group.id, fromKind: group.kind, toKind: kind });
      announce(t('eventGroupsKindChanged'));
      await refreshAll();
    });
  };

  const handleMarkReviewed = () =>
    run('mark an event group reviewed', async () => {
      await markReviewed.mutateAsync(group.id);
      posthog.capture('moderator_event_group_reviewed', { groupId: group.id });
      announce(t('eventGroupsReviewed'));
      await refreshAll();
      // The button that held focus is gone now.
      focusAfterWork.current = headingRef;
    });

  const handleDissolve = () => {
    const memberCount = group.memberCount;
    return run('dissolve an event group', async () => {
      try {
        await dissolve.mutateAsync(group.id);
      } catch (err) {
        setDissolveOpen(false);
        throw err;
      }
      posthog.capture('moderator_event_group_dissolved', { groupId: group.id, memberCount });
      setDissolveOpen(false);
      toast.success(t('eventGroupsDissolved'));
      await refetchList();
      onBack();
    });
  };

  const isActivity = group.kind === EventGroupKind.Activity;
  const nameValue = nameDraft ?? group.name;
  const window = dayRangeLabel(locale, group.windowStartDate, group.windowEndDate);
  const nameId = `${uid}-name`;
  const nameErrorId = `${nameId}-error`;
  const kindId = `${uid}-kind`;
  return (
    <div className="space-y-6">
      {backButton}
      <header className="space-y-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          {group.name}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{t(KIND_KEY[group.kind as GroupSummary['kind']])}</Badge>
          <span className="text-sm text-muted-foreground">{t(SOURCE_KEY[group.source as GroupSummary['source']])}</span>
          <span className="font-mono text-sm">{t('eventGroupsMemberCount', { count: group.memberCount })}</span>
          {window && <span className="font-mono text-sm text-muted-foreground">{window}</span>}
          {group.needsReview && <StatusBadge variant="pendingReview" label={t('eventGroupsWaitingForReview')} />}
        </div>
        {isActivity && group.anchorEvent && (
          <p className="text-sm">
            {t('eventGroupsAnchor')}:{' '}
            <a href={`/${locale}/events/${group.anchorEvent.slug}`} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">
              {group.anchorEvent.eventName}
              <span className="sr-only">{`, ${t('eventGroupsViewEvent')}, ${t('eventGroupsOpensInNewTab')}`}</span>
            </a>
          </p>
        )}
      </header>

      <div className="flex flex-wrap items-end gap-6">
        {group.needsReview && (
          <Button disabled={busy} onClick={() => void handleMarkReviewed()}>
            {t('eventGroupsMarkReviewed')}
          </Button>
        )}
        {!isActivity && (
          <div className="space-y-1">
            <label htmlFor={kindId} className="block text-sm font-medium">
              {t('eventGroupsChangeKind')}
            </label>
            <select id={kindId} className={INPUT_CLASS} value={group.kind} disabled={busy} onChange={(e) => handleChangeKind(e.target.value as EventGroupKind)}>
              <option value={EventGroupKind.Series}>{t('eventGroupsKindSeries')}</option>
              <option value={EventGroupKind.Programme}>{t('eventGroupsKindProgramme')}</option>
            </select>
          </div>
        )}
        <Button variant="destructive" disabled={busy} onClick={() => setDissolveOpen(true)}>
          {t('eventGroupsDissolve')}
        </Button>
      </div>

      <form onSubmit={handleRename} noValidate className="space-y-2">
        <label htmlFor={nameId} className="block text-sm font-medium">
          {t('eventGroupsRenameLabel')}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={nameId}
            className={INPUT_CLASS}
            value={nameValue}
            maxLength={NAME_INPUT_MAX_UNITS}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? nameErrorId : undefined}
            onChange={(e) => {
              setNameDraft(e.target.value);
              setNameError(false);
            }}
          />
          <Button type="submit" variant="outline" disabled={busy}>
            {t('eventGroupsRename')}
          </Button>
        </div>
        {nameError && (
          <p id={nameErrorId} className="text-sm text-destructive dark:text-red-400">
            {t('eventGroupsRenameError')}
          </p>
        )}
      </form>

      <EventGroupMembers
        members={members}
        locale={locale}
        disabled={busy}
        headingRef={membersHeadingRef}
        labels={{
          heading: t('eventGroupsMembersHeading'),
          detach: t('eventGroupsDetach'),
          viewEvent: t('eventGroupsViewEvent'),
          opensInNewTab: t('eventGroupsOpensInNewTab'),
        }}
        onDetach={(m) => void handleDetach(m)}
      />

      <ConfirmActionDialog
        open={dissolveOpen}
        title={t('eventGroupsDissolveConfirmTitle')}
        description={t('eventGroupsDissolveConfirmBody')}
        confirmLabel={t('eventGroupsDissolve')}
        cancelLabel={t('eventGroupsCancel')}
        confirmVariant="destructive"
        confirmDisabled={busy}
        onConfirm={() => void handleDissolve()}
        onCancel={() => setDissolveOpen(false)}
      />
      <BlockingLoader active={busy} />
    </div>
  );
}

export function EventGroupsContent() {
  const t = useTranslations('ModeratorToolsPage');
  const locale = useLocale();
  const { status: authStatus } = useRequireModerator();
  const enabled = authStatus === 'authorized';
  const [groupId, setGroupId] = useQueryState('group', parseAsString);

  const pagination = useListPaginationController<typeof NO_FILTERS, string | undefined>({ filterKey: NO_FILTERS, initialCursor: undefined });
  const list = useQueryEventGroups(PAGE_SIZE, pagination.cursor, enabled && !groupId);
  const connection = list.data?.moderatorEventGroups;
  useReportConnectionPageMeta(pagination, list.isPlaceholderData ? undefined : connection);
  const paginationLabels = usePaginationLabels(pagination.pageIndex, pagination.totalCount, PAGE_SIZE);

  const [announcement, setAnnouncement] = useState({ text: '', n: 0 });
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusListRef = useRef(false);
  const focusDetailRef = useRef(false);

  // After the detail closes, focus goes to the list heading (the detail's controls are gone).
  useEffect(() => {
    if (!groupId && focusListRef.current && listHeadingRef.current) {
      focusListRef.current = false;
      listHeadingRef.current.focus();
    }
  });
  const consumeFocusOnOpen = React.useCallback(() => {
    focusDetailRef.current = false;
  }, []);

  if (!enabled) return <RouteLoader />;

  const announce = (text: string) => setAnnouncement((p) => ({ text, n: p.n + 1 }));
  const openGroup = (id: string) => {
    focusDetailRef.current = true;
    void setGroupId(id);
  };
  const backToList = () => {
    focusDetailRef.current = false;
    focusListRef.current = true;
    void setGroupId(null);
  };

  // The live region sits above the list/detail switch, so an announcement made as the detail closes is still spoken.
  const liveRegion = (
    <div role="status" aria-live="polite" data-testid="event-groups-live" className="text-sm text-muted-foreground">
      <span key={announcement.n}>{announcement.text}</span>
    </div>
  );

  const renderList = () => {
    if (list.isLoading) return <Skeleton label={t('eventGroupsLoading')} />;
    const edges = connection?.edges ?? [];
    const isEmpty = edges.length === 0 && !pagination.hasPrevPage;
    const endCursor = connection?.pageInfo?.endCursor;
    return (
      <div className="space-y-6">
        <h2 ref={listHeadingRef} tabIndex={-1} className="sr-only focus:outline-none">
          {t('eventGroupsTabLabel')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('eventGroupsDescription')}</p>
        {list.error ? <StatusBlock message={t('eventGroupsErrorGeneric')} retryLabel={t('eventGroupsRetry')} onRetry={() => void list.refetch()} /> : null}
        {isEmpty && !list.error && (
          <div className="py-12 text-center">
            <p className="text-lg font-semibold">{t('eventGroupsEmpty')}</p>
          </div>
        )}
        {!isEmpty && (
          <div className={`space-y-4${list.isPlaceholderData ? ' opacity-60 transition-opacity' : ''}`}>
            {edges.length === 0 && !list.error && <EmptyPageNotice />}
            <ul className="space-y-3">
              {edges.map(({ node }) => {
                const g = node as GroupSummary & { windowStartDate?: string | null; windowEndDate?: string | null };
                const window = dayRangeLabel(locale, g.windowStartDate, g.windowEndDate);
                return (
                  <li key={g.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                    <button
                      type="button"
                      className="min-h-11 self-start text-start text-lg font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => openGroup(g.id)}
                    >
                      {g.name}
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{t(KIND_KEY[g.kind])}</Badge>
                      <span className="text-sm text-muted-foreground">{t(SOURCE_KEY[g.source])}</span>
                      <span className="font-mono text-sm">{t('eventGroupsMemberCount', { count: g.memberCount })}</span>
                      {window && <span className="font-mono text-sm text-muted-foreground">{window}</span>}
                      {g.needsReview && <StatusBadge variant="pendingReview" label={t('eventGroupsWaitingForReview')} />}
                    </div>
                  </li>
                );
              })}
            </ul>
            <PaginationControls
              hasPrevPage={pagination.hasPrevPage}
              hasNextPage={pagination.hasNextPage && Boolean(endCursor)}
              onPrev={pagination.goToPrevPage}
              onNext={() => {
                if (endCursor) pagination.goToNextPage(endCursor);
              }}
              disabled={list.isPlaceholderData}
              labels={paginationLabels}
            />
          </div>
        )}
      </div>
    );
  };

  // `ph-no-capture`: group and event names and places are on screen; analytics properties stay ids and counts.
  return (
    <div className="ph-no-capture space-y-6">
      {groupId ? (
        <EventGroupDetail
          key={groupId}
          groupId={groupId}
          locale={locale}
          announce={announce}
          refetchList={() => list.refetch()}
          onBack={backToList}
          focusOnOpen={focusDetailRef.current}
          consumeFocusOnOpen={consumeFocusOnOpen}
        />
      ) : (
        renderList()
      )}
      {liveRegion}
    </div>
  );
}
