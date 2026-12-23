'use client';

import React, { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BlockingLoader, ConfirmActionDialog, RouteLoader } from '@festgrid/ui';
import { usePostHog } from '@festgrid/analytics';
import { toast } from 'sonner';
import { useRequireModerator } from '@/features/auth/use-require-moderator';
import { OutboundLinkBlockKind, useMeQuery } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { useAddOutboundLinkBlockMutation, useQueryOutboundLinkBlocks, useRemoveOutboundLinkBlockMutation } from './link-blocks-hooks';
import { addErrorProblem, entryTarget, errorCodeOf, isAlreadyActive, LIST_CAP, type BlockEntry, type ErrorKey } from './link-blocks-model';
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
  const { data: me } = useMeQuery(graphqlClient, undefined, { enabled });
  const add = useAddOutboundLinkBlockMutation();
  const remove = useRemoveOutboundLinkBlockMutation();
  const [removing, setRemoving] = useState<BlockEntry | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [removeError, setRemoveError] = useState<ErrorKey | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  if (!enabled) return <RouteLoader />;

  const entries: BlockEntry[] = data?.outboundLinkBlocks ?? [];
  const myId = me?.me?.id;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const formatDate = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
  };
  const errors = Object.fromEntries(ERROR_KEYS.map((key) => [key, t(key)])) as Record<ErrorKey, string>;

  const handleAdd = async (valid: Parameters<React.ComponentProps<typeof LinkBlockAddForm>['onSubmit']>[0]): Promise<SubmitResult> => {
    const already = isAlreadyActive(entries, valid.variables);
    try {
      await add.mutateAsync(
        valid.variables.kind === 'HOST'
          ? { kind: OutboundLinkBlockKind.Host, host: valid.variables.host, reason: valid.variables.reason }
          : { kind: OutboundLinkBlockKind.Link, targetId: valid.variables.targetId, reason: valid.variables.reason },
      );
    } catch (err) {
      return addErrorProblem(err, valid.variables.kind);
    }
    posthog.capture('moderator_link_block_added', { kind: valid.variables.kind, alreadyActive: already });
    setAnnouncement(already ? t('announceAlreadyActive') : t('announceAdded'));
    toast.success(already ? t('announceAlreadyActive') : t('announceAdded'));
    await refetch();
    return null;
  };

  const handleConfirmRemove = async () => {
    if (!removing) return;
    const entry = removing;
    try {
      await remove.mutateAsync(entry.id);
      posthog.capture('moderator_link_block_removed', { kind: entry.kind });
      setAnnouncement(t('announceRemoved'));
      toast.success(t('announceRemoved'));
      setRemoveError(null);
    } catch (err) {
      const code = errorCodeOf(err);
      setRemoveError(code === 'INVALID_STATE_TRANSITION' ? 'errorAlreadyRemoved' : code === 'FORBIDDEN' || code === 'UNAUTHENTICATED' ? 'errorForbidden' : 'errorGeneric');
      if (code === 'INVALID_STATE_TRANSITION') toast.error(t('errorAlreadyRemoved'));
    }
    setRemoving(null);
    await refetch();
    setTimeout(() => headingRef.current?.focus(), 0);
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

      <div role="status" aria-live="polite" className="sr-only" data-testid="link-blocks-live">{announcement}</div>

      <section aria-labelledby="link-blocks-list-heading" className="ph-no-capture space-y-3">
        <h2 id="link-blocks-list-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('listHeading')}
          {data && <span className="ms-2 text-sm font-normal text-muted-foreground">{t('listCount', { count: entries.length })}</span>}
        </h2>
        {removeError && <p role="alert" className="text-sm font-medium text-destructive dark:text-red-400">{errors[removeError]}</p>}
        {isLoading && <LinkBlocksSkeleton label={t('loadingLabel')} />}
        {!!error && !isLoading && (
          <div role="alert" className="rounded-lg border-2 border-ink p-4">
            <p className="font-medium text-destructive dark:text-red-400">{t('loadError')}</p>
            <button type="button" onClick={() => refetch()} className="mt-3 min-h-11 rounded-md border-2 border-ink px-4 text-sm font-semibold">{t('retryButton')}</button>
          </div>
        )}
        {data && entries.length === 0 && <p className="rounded-lg border-2 border-dashed border-ink p-6 text-center text-sm text-muted-foreground">{t('emptyState')}</p>}
        {data && entries.length >= LIST_CAP && <p className="text-sm text-muted-foreground">{t('capNotice')}</p>}
        {entries.length > 0 && (
          <ul className="space-y-3">
            {entries.map((entry) => (
              <LinkBlockEntry
                key={entry.id}
                entry={entry}
                isOwn={!!myId && entry.createdByUserId === myId}
                dateText={formatDate(entry.createdAt)}
                disabled={busy}
                onRemove={setRemoving}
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
        onCancel={() => setRemoving(null)}
      />

      <BlockingLoader active={busy} />
    </div>
  );
}
