import React from 'react';
import { Button } from '@festgrid/ui';
import type { BlockEntry } from './link-blocks-model';
import { entryLinkType, entryTarget } from './link-blocks-model';

export type LinkBlockEntryLabels = {
  kindHost: string;
  kindLink: string;
  typeEventLink: string;
  typeOption: string;
  reason: string;
  addedBy: string;
  addedAt: string;
  you: string;
  remove: string;
  removeName: string;
};

/** One active block. The destination is text only, never an anchor: a moderator must not be one click from a bad destination. */
export function LinkBlockEntry({
  entry,
  isOwn,
  dateText,
  labels,
  disabled,
  onRemove,
}: {
  entry: BlockEntry;
  isOwn: boolean;
  dateText: string;
  labels: LinkBlockEntryLabels;
  disabled: boolean;
  onRemove: (entry: BlockEntry) => void;
}) {
  const target = entryTarget(entry);
  const linkType = entryLinkType(entry);
  const typeLabel = linkType === 'option' ? labels.typeOption : linkType === 'event_link' ? labels.typeEventLink : null;
  return (
    <li className="flex flex-col gap-3 rounded-lg border-2 border-ink bg-card p-4 sm:flex-row sm:items-start sm:justify-between" data-testid="link-block-entry">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {/* The shared `Badge` is not exported from `@festgrid/ui` (adding the export is a `packages/ui` change, outside AC 10): the same tokens, by hand. */}
          <span className="inline-flex items-center rounded-md border-2 border-ink bg-card px-2 py-0.5 font-mono text-xs font-bold uppercase text-foreground">
            {entry.kind === 'HOST' ? labels.kindHost : labels.kindLink}
          </span>
          {typeLabel && <span className="text-xs text-muted-foreground">{typeLabel}</span>}
        </div>
        <p className="min-w-0 break-all font-mono text-sm font-semibold" title={target}>{target}</p>
        <p className="text-sm break-words">
          <span className="font-medium">{labels.reason}: </span>
          {entry.reason}
        </p>
        <p className="text-xs text-muted-foreground break-all">
          {`${labels.addedBy}: ${isOwn ? labels.you : entry.createdByUserId} · ${labels.addedAt}: ${dateText}`}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 min-w-11 shrink-0"
        aria-label={labels.removeName}
        disabled={disabled}
        onClick={() => onRemove(entry)}
      >
        {labels.remove}
      </Button>
    </li>
  );
}
