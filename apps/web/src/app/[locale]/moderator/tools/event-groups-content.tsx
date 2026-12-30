'use client';

import React, { useId, useRef, useState } from 'react';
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

const PAGE_SIZE = 10;
const NO_FILTERS = {};
const NAME_MAX = 120;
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

export function EventGroupsContent() {
  const t = useTranslations('ModeratorToolsPage');
  const locale = useLocale();
  const posthog = usePostHog();
  const { status: authStatus } = useRequireModerator();
  const enabled = authStatus === 'authorized';
  const [groupId, setGroupId] = useQueryState('group', parseAsString);
  const uid = useId();

  const pagination = useListPaginationController<typeof NO_FILTERS, string | undefined>({ filterKey: NO_FILTERS, initialCursor: undefined });
  const list = useQueryEventGroups(PAGE_SIZE, pagination.cursor, enabled && !groupId);
  const detail = useQueryEventGroup(groupId, enabled);
  const connection = list.data?.moderatorEventGroups;
  useReportConnectionPageMeta(pagination, list.isPlaceholderData ? undefined : connection);
  const paginationLabels = usePaginationLabels(pagination.pageIndex, pagination.totalCount, PAGE_SIZE);

  const detach = useDetachEventMutation();
  const rename = useRenameGroupMutation();
  const changeKind = useChangeGroupKindMutation();
  const dissolve = useDissolveGroupMutation();
  const markReviewed = useMarkGroupReviewedMutation();
  const busy = detach.isPending || rename.isPending || changeKind.isPending || dissolve.isPending || markReviewed.isPending;

  const [dissolveOpen, setDissolveOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const [announcement, setAnnouncement] = useState({ text: '', n: 0 });
  const membersHeadingRef = useRef<HTMLHeadingElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  if (!enabled) return <RouteLoader />;

  const announce = (text: string) => setAnnouncement((p) => ({ text, n: p.n + 1 }));
  const refreshAll = async () => {
    await Promise.allSettled([list.refetch(), detail.refetch()]);
  };
  const backToList = () => {
    setNameDraft(null);
    setNameError(false);
    void setGroupId(null);
  };
  const fail = (err: unknown, what: string) => {
    console.error(`Failed to ${what}`, err);
    toast.error(t('eventGroupsErrorGeneric'));
  };

  const group = detail.data?.moderatorEventGroup ?? null;
  const members = (group?.members ?? []) as GroupMember[];

  const kindLabel = (kind: GroupSummary['kind']) => t(KIND_KEY[kind]);
  const memberCountLabel = (count: number) => t('eventGroupsMemberCount', { count });
  const windowLabel = (start?: string | null, end?: string | null) => {
    if (!start) return null;
    const fmt = (d: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
    return end && end !== start ? `${fmt(start)} – ${fmt(end)}` : fmt(start);
  };

  const handleDetach = async (member: GroupMember) => {
    if (!group) return;
    try {
      const result = await detach.mutateAsync(member.id);
      const groupDissolved = result.status === EventGroupStatus.Dissolved;
      posthog.capture('moderator_event_group_detached', { groupId: group.id, eventId: member.id, groupDissolved });
      announce(t('eventGroupsDetached'));
      await refreshAll();
      if (groupDissolved) backToList();
      else membersHeadingRef.current?.focus();
    } catch (err) {
      fail(err, 'detach an event from its group');
    }
  };

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!group) return;
    const name = (nameDraft ?? group.name).trim();
    if (name.length < 1 || name.length > NAME_MAX) {
      setNameError(true);
      return;
    }
    setNameError(false);
    try {
      await rename.mutateAsync({ id: group.id, name });
      posthog.capture('moderator_event_group_renamed', { groupId: group.id });
      setNameDraft(null);
      announce(t('eventGroupsRenamed'));
      await refreshAll();
    } catch (err) {
      fail(err, 'rename an event group');
    }
  };

  const handleChangeKind = async (kind: EventGroupKind) => {
    if (!group || kind === group.kind) return;
    try {
      await changeKind.mutateAsync({ id: group.id, kind });
      posthog.capture('moderator_event_group_kind_changed', { groupId: group.id, fromKind: group.kind, toKind: kind });
      announce(t('eventGroupsKindChanged'));
      await refreshAll();
    } catch (err) {
      fail(err, 'change the kind of an event group');
    }
  };

  const handleMarkReviewed = async () => {
    if (!group) return;
    try {
      await markReviewed.mutateAsync(group.id);
      posthog.capture('moderator_event_group_reviewed', { groupId: group.id });
      announce(t('eventGroupsReviewed'));
      await refreshAll();
    } catch (err) {
      fail(err, 'mark an event group reviewed');
    }
  };

  const handleDissolve = async () => {
    if (!group) return;
    const memberCount = group.memberCount;
    try {
      await dissolve.mutateAsync(group.id);
      posthog.capture('moderator_event_group_dissolved', { groupId: group.id, memberCount });
      setDissolveOpen(false);
      toast.success(t('eventGroupsDissolved'));
      await refreshAll();
      backToList();
    } catch (err) {
      setDissolveOpen(false);
      fail(err, 'dissolve an event group');
    }
  };

  const liveRegion = (
    <div role="status" aria-live="polite" data-testid="event-groups-live" className="text-sm text-muted-foreground">
      <span key={announcement.n}>{announcement.text}</span>
    </div>
  );

  const errorBlock = (
    <div role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-4">
      <h3 className="font-semibold">{t('eventGroupsErrorGeneric')}</h3>
      <Button variant="outline" className="mt-3" onClick={() => void refreshAll()}>
        {t('eventGroupsRetry')}
      </Button>
    </div>
  );

  const skeleton = (
    <div role="status" aria-busy="true" aria-label={t('eventGroupsLoading')} className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg border bg-muted/50" />
      ))}
    </div>
  );

  // ---- Detail view
  if (groupId) {
    if (detail.isLoading) return skeleton;
    if (detail.error) return errorBlock;
    if (!group || group.status !== EventGroupStatus.Active) {
      return (
        <div className="space-y-4">
          <p>{t('eventGroupsNotFound')}</p>
          <Button variant="outline" ref={backRef} onClick={backToList}>
            {t('eventGroupsBack')}
          </Button>
        </div>
      );
    }
    const isActivity = group.kind === EventGroupKind.Activity;
    const nameValue = nameDraft ?? group.name;
    const window = windowLabel(group.windowStartDate, group.windowEndDate);
    const nameId = `${uid}-name`;
    const nameErrorId = `${nameId}-error`;
    const kindId = `${uid}-kind`;
    return (
      <div className="space-y-6">
        <Button variant="outline" ref={backRef} onClick={backToList}>
          {t('eventGroupsBack')}
        </Button>
        <header className="space-y-2">
          <h2 className="text-2xl font-bold">{group.name}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{kindLabel(group.kind as GroupSummary['kind'])}</Badge>
            <span className="text-sm text-muted-foreground">{t(SOURCE_KEY[group.source as GroupSummary['source']])}</span>
            <span className="font-mono text-sm">{memberCountLabel(group.memberCount)}</span>
            {window && <span className="font-mono text-sm text-muted-foreground">{window}</span>}
            {group.needsReview && <StatusBadge variant="pendingReview" label={t('eventGroupsWaitingForReview')} />}
          </div>
          {isActivity && group.anchorEvent && (
            <p className="text-sm">
              {t('eventGroupsAnchor')}:{' '}
              <a href={`/events/${group.anchorEvent.slug}`} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">
                {group.anchorEvent.eventName}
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
              <select
                id={kindId}
                className={INPUT_CLASS}
                value={group.kind}
                disabled={busy}
                onChange={(e) => void handleChangeKind(e.target.value as EventGroupKind)}
              >
                <option value={EventGroupKind.Series}>{t('eventGroupsKindSeries')}</option>
                <option value={EventGroupKind.Programme}>{t('eventGroupsKindProgramme')}</option>
              </select>
            </div>
          )}
          <Button variant="destructive" disabled={busy} onClick={() => setDissolveOpen(true)}>
            {t('eventGroupsDissolve')}
          </Button>
        </div>

        <form onSubmit={(e) => void handleRename(e)} noValidate className="space-y-2">
          <label htmlFor={nameId} className="block text-sm font-medium">
            {t('eventGroupsRenameLabel')}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id={nameId}
              className={INPUT_CLASS}
              value={nameValue}
              maxLength={NAME_MAX + 40}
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
            <p id={nameErrorId} className="text-sm text-destructive">
              {t('eventGroupsRenameError')}
            </p>
          )}
        </form>

        {liveRegion}

        <EventGroupMembers
          members={members}
          locale={locale}
          disabled={busy}
          headingRef={membersHeadingRef}
          labels={{ heading: t('eventGroupsMembersHeading'), detach: t('eventGroupsDetach'), viewEvent: t('eventGroupsViewEvent') }}
          onDetach={(m) => void handleDetach(m)}
        />

        <ConfirmActionDialog
          open={dissolveOpen}
          title={t('eventGroupsDissolveConfirmTitle')}
          description={t('eventGroupsDissolveConfirmBody')}
          confirmLabel={t('eventGroupsDissolve')}
          cancelLabel={t('eventGroupsCancel')}
          confirmVariant="destructive"
          onConfirm={() => void handleDissolve()}
          onCancel={() => setDissolveOpen(false)}
        />
        <BlockingLoader active={busy} />
      </div>
    );
  }

  // ---- List view
  if (list.isLoading) return skeleton;
  const edges = connection?.edges ?? [];
  const isEmpty = edges.length === 0 && !pagination.hasPrevPage;
  const endCursor = connection?.pageInfo?.endCursor;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t('eventGroupsDescription')}</p>
      {list.error ? errorBlock : null}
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
              const window = windowLabel(g.windowStartDate, g.windowEndDate);
              return (
                <li key={g.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                  <button
                    type="button"
                    className="min-h-11 self-start text-start text-lg font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => void setGroupId(g.id)}
                  >
                    {g.name}
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{kindLabel(g.kind)}</Badge>
                    <span className="text-sm text-muted-foreground">{t(SOURCE_KEY[g.source])}</span>
                    <span className="font-mono text-sm">{memberCountLabel(g.memberCount)}</span>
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
}
