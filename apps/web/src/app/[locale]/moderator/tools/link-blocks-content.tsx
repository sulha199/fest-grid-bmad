'use client';

import React, { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BlockingLoader, Button, ConfirmActionDialog, RouteLoader } from '@festgrid/ui';
import { usePostHog } from '@festgrid/analytics';
import { useRequireModerator } from '@/features/auth/use-require-moderator';
import { OutboundLinkBlockKind, useMeQuery } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { useAddOutboundLinkBlockMutation, useQueryOutboundLinkBlocks, useRemoveOutboundLinkBlockMutation } from './link-blocks-hooks';
import { addErrorProblem, entryTarget, isAlreadyActive, LIST_CAP, removeErrorKey, type BlockEntry, type ErrorKey } from './link-blocks-model';
import { LinkBlockAddForm, type SubmitResult } from './link-block-add-form';
import { LinkBlockEntry } from './link-block-entry';
import { LinkBlocksSkeleton } from './link-blocks-skeleton';

const ERROR_KEYS: ErrorKey[] = [
  'errorHostEmpty', 'errorHostInvalid', 'errorLinkEmpty', 'errorLinkNotGo', 'errorLinkBadId', 'errorLinkNotFound',
  'errorLinkUnavailable', 'errorReasonRequired', 'errorReasonTooLong', 'errorForbidden', 'errorGeneric', 'errorAlreadyRemoved',
];

export function LinkBlocksContent() {
  const t = useTranslations('ModeratorLinkBlocksPage');
  const locale = useLocale();
  const posthog = usePostHog();
  const { status: authStatus } = useRequireModerator();
  const enabled = authStatus === 'authorized';
  const { data, isLoading, error, refetch } = useQueryOutboundLinkBlocks(enabled);
  const { data: me, isLoading: meLoading } = useMeQuery(graphqlClient, undefined, { enabled });
  const add = useAddOutboundLinkBlockMutation();
  const remove = useRemoveOutboundLinkBlockMutation();
  const [removing, setRemoving] = useState<BlockEntry | null>(null);
  // One message channel for a success: this status line (visible, and read out by the screen reader). `n` changes with every message so an
  // identical text (two removes in a row) is a new node inside the live region and is announced again.
  const [announcement, setAnnouncement] = useState({ text: '', n: 0 });
  const announce = (text: string) => setAnnouncement((previous) => ({ text, n: previous.n + 1 }));
  const [removeError, setRemoveError] = useState<ErrorKey | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const removeInFlight = useRef(false);

  if (!enabled) return <RouteLoader />;

  const entries: BlockEntry[] = data?.outboundLinkBlocks ?? [];
  const myId = me?.me?.id;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const formatDate = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
  };
  const errors = Object.fromEntries(ERROR_KEYS.map((key) => [key, t(key)])) as Record<ErrorKey, string>;

  // The list refresh after a saved change. It never throws: `refetch()` resolves with `isError` instead of rejecting for a failed request, and
  // a rejection is treated the same way. `false` means the list on screen is out of date (the load-error alert with Retry is shown by the query).
  const refreshList = async (): Promise<boolean> => {
    try {
      return !(await refetch()).isError;
    } catch {
      return false;
    }
  };

  const handleAdd = async (valid: Parameters<React.ComponentProps<typeof LinkBlockAddForm>['onSubmit']>[0]): Promise<SubmitResult> => {
    const already = isAlreadyActive(entries, valid.variables);
    setRemoveError(null);
    setAnnouncement((previous) => ({ text: '', n: previous.n }));
    try {
      await add.mutateAsync(
        valid.variables.kind === 'HOST'
          ? { kind: OutboundLinkBlockKind.Host, host: valid.variables.host, reason: valid.variables.reason }
          : { kind: OutboundLinkBlockKind.Link, targetId: valid.variables.targetId, reason: valid.variables.reason },
      );
    } catch (err) {
      return addErrorProblem(err, valid.variables.kind);
    }
    // From here the block is saved: the form is cleared whatever happens to the list refresh, and a stale list is said in words.
    posthog.capture('moderator_link_block_added', { kind: valid.variables.kind, alreadyActive: already });
    const fresh = await refreshList();
    announce(!fresh ? t('announceAddedStale') : already ? t('announceAlreadyActive') : t('announceAdded'));
    return null;
  };

  const openRemove = (entry: BlockEntry) => {
    setRemoveError(null);
    setRemoving(entry);
  };

  const handleConfirmRemove = async () => {
    // The dialog stays open until the request returns: a second Enter or click must not send a second DELETE (a ref, because state is not
    // updated yet when two key presses arrive in the same tick).
    if (!removing || removeInFlight.current) return;
    removeInFlight.current = true;
    const entry = removing;
    setRemoveError(null);
    setAnnouncement((previous) => ({ text: '', n: previous.n }));
    let failure: ErrorKey | null = null;
    try {
      await remove.mutateAsync(entry.id);
    } catch (err) {
      failure = removeErrorKey(err);
      setRemoveError(failure);
    } finally {
      removeInFlight.current = false;
    }
    if (failure === null) posthog.capture('moderator_link_block_removed', { kind: entry.kind });
    setRemoving(null);
    const fresh = await refreshList();
    if (failure === null) announce(fresh ? t('announceRemoved') : t('announceRemovedStale'));
    // The entry is gone from the list after a removal (or when someone else had removed it): focus the list heading. After any other failure
    // the entry stays and the dialog returns focus to its Remove button (the dialog's own contract): nothing here may take it away; the
    // message is a `role="alert"`, so it is announced without taking focus.
    if (failure === null || failure === 'errorAlreadyRemoved') setTimeout(() => headingRef.current?.focus(), 0);
  };

  // Cancel, Escape and a click outside are ignored while the DELETE is in flight (the dialog primitive also disables them while its confirm is pending).
  const handleCancelRemove = () => {
    if (!removeInFlight.current) setRemoving(null);
  };

  const entryLabels = {
    kindHost: t('entryKindHost'),
    kindLink: t('entryKindLink'),
    typeEventLink: t('entryTypeEventLink'),
    typeOption: t('entryTypeOption'),
    reason: t('entryReasonLabel'),
    addedBy: t('entryAddedByLabel'),
    addedAt: t('entryAddedAtLabel'),
    you: t('entryAddedByYou'),
    remove: t('removeButton'),
  };
  const busy = add.isPending || remove.isPending;

  return (
    <div className="space-y-6" data-testid="link-blocks-tab">
      <p className="text-sm text-muted-foreground">{t('tabDescription')}</p>

      <LinkBlockAddForm
        disabled={busy}
        onSubmit={handleAdd}
        labels={{
          heading: t('addHeading'),
          legend: t('kindLegend'),
          kindHost: t('kindHost'),
          kindLink: t('kindLink'),
          hostLabel: t('hostLabel'),
          hostHint: t('hostHint'),
          linkLabel: t('linkLabel'),
          linkHint: t('linkHint'),
          reasonLabel: t('reasonLabel'),
          reasonHint: t('reasonHint'),
          reasonCount: (count) => t('reasonCount', { count }),
          addButton: t('addButton'),
          errors,
        }}
      />

      <div role="status" aria-live="polite" className={announcement.text ? 'text-sm font-medium' : 'sr-only'} data-testid="link-blocks-live">
        {announcement.text && <span key={announcement.n}>{announcement.text}</span>}
      </div>

      <section aria-labelledby="link-blocks-list-heading" className="ph-no-capture space-y-3">
        <h2 id="link-blocks-list-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('listHeading')}
          {data && <span className="ms-2 text-sm font-normal text-muted-foreground">{t('listCount', { count: entries.length })}</span>}
        </h2>
        {removeError && <p role="alert" className="text-sm font-medium text-destructive dark:text-red-400">{errors[removeError]}</p>}
        {(isLoading || meLoading) && <LinkBlocksSkeleton label={t('loadingLabel')} />}
        {!!error && !isLoading && !meLoading && (
          <div role="alert" className="rounded-lg border-2 border-ink p-4">
            <p className="font-medium text-destructive dark:text-red-400">{t('loadError')}</p>
            <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => refetch()}>{t('retryButton')}</Button>
          </div>
        )}
        {data && !meLoading && entries.length === 0 && <p className="rounded-lg border-2 border-dashed border-ink p-6 text-center text-sm text-muted-foreground">{t('emptyState')}</p>}
        {data && !meLoading && entries.length >= LIST_CAP && <p className="text-sm text-muted-foreground">{t('capNotice')}</p>}
        {!meLoading && entries.length > 0 && (
          <ul className="space-y-3">
            {entries.map((entry) => (
              <LinkBlockEntry
                key={entry.id}
                entry={entry}
                isOwn={!!myId && entry.createdByUserId === myId}
                dateText={formatDate(entry.createdAt)}
                disabled={busy}
                onRemove={openRemove}
                labels={{ ...entryLabels, removeName: t('removeButtonName', { target: entryTarget(entry) }) }}
              />
            ))}
          </ul>
        )}
      </section>

      <ConfirmActionDialog
        open={removing !== null}
        title={t('confirmTitle')}
        description={removing ? t('confirmDescription', { target: entryTarget(removing) }) : undefined}
        confirmLabel={t('confirmRemove')}
        cancelLabel={t('confirmCancel')}
        confirmVariant="destructive"
        onConfirm={handleConfirmRemove}
        onCancel={handleCancelRemove}
        className="ph-no-capture"
      />

      <BlockingLoader active={busy} />
    </div>
  );
}
