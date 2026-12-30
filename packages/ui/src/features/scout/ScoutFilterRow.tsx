"use client";

import * as React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../core/ui/button';
import { cn } from '../../lib/utils';
import { ScoutBellButton } from './ScoutBellButton';
import type { ScoutFilterRowProps } from './ScoutFilterRow.types';

const NUMBER_CLASS = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-brand font-mono text-sm font-bold text-brand-foreground';

/**
 * One row of the Scout filter list (Story 16.10, contracts 8.4, AD-73 rule 3): its number, its summary, the problem line when the filter
 * cannot run, and the word "or" above it when it is not the first. The row is ONE native button that opens the editor; the problem line is
 * text under it (never colour alone) and the button points at it. The unreadable variant has no edit button: it says so and offers Delete.
 * Every part is `ph-no-capture` (AD-73 rule 10).
 */
export function ScoutFilterRow({ number, title, detail, problem, variant = 'filter', onEdit, onDelete, bell, showOr = false, labels, layout = 'row', orPlacement = 'before', className }: ScoutFilterRowProps) {
  const problemId = React.useId();
  const waitingId = React.useId();
  const unreadable = variant === 'unreadable';
  const card = layout === 'card';
  const summary = (
    <span className="min-w-0 flex-1">
      <span className="block break-words text-sm font-bold text-card-foreground">{title}</span>
      {detail && <span className="mt-0.5 block break-words text-xs text-muted-foreground">{detail}</span>}
    </span>
  );
  return (
    <div className={cn('ph-no-capture w-full', card && 'relative flex h-full flex-col', className)} data-scout-filter-row={unreadable ? 'unreadable' : 'filter'}>
      {showOr && (
        <p
          className={cn(
            'text-center font-mono text-xs font-bold uppercase tracking-wide text-foreground',
            !card && 'mb-2',
            card && orPlacement === 'before' && 'absolute right-full top-1/2 w-10 -translate-y-1/2',
            card && orPlacement === 'above' && 'absolute inset-x-0 bottom-full mb-1.5',
          )}
          data-scout-filter-or
        >
          {labels.or}
        </p>
      )}
      <div className={cn('flex items-stretch gap-2 rounded-lg border-2 border-ink bg-card shadow-sm', card && 'min-h-28 flex-1')}>
        {unreadable ? (
          <div className={cn('flex min-w-0 flex-1 gap-2', card && 'flex-col')}>
            <div className={cn('flex min-h-11 min-w-0 flex-1 items-start gap-3 p-3', card && 'flex-col')}>
              <span aria-hidden="true" className={NUMBER_CLASS}>{number}</span>
              {summary}
            </div>
            <div className={cn('flex shrink-0 items-center pe-3', card && 'px-3 pb-3')}>
              <Button type="button" variant="outline" className="min-h-11" onClick={onDelete}>
                {labels.delete}
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            aria-label={labels.edit}
            aria-describedby={problem ? problemId : undefined}
            onClick={onEdit}
            className={cn(
              'flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-lg p-3 text-start ring-offset-background hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              card && 'flex-col',
            )}
          >
            <span aria-hidden="true" className={NUMBER_CLASS}>{number}</span>
            {summary}
          </button>
        )}
        {/* Story 16.11: the bell is a SIBLING of the edit button (never inside it): two controls, tab order edit then bell. Not for the unreadable row. */}
        {bell && !unreadable && (
          <div className="flex shrink-0 items-start pe-3 pt-3">
            <ScoutBellButton {...bell} waitingId={waitingId} />
          </div>
        )}
      </div>
      {bell && !unreadable && bell.requested && (
        <p id={waitingId} className="mt-1.5 text-sm font-semibold text-muted-foreground">
          {bell.waitingText}
        </p>
      )}
      {problem && (
        <p id={problemId} className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-destructive-text">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{problem}</span>
        </p>
      )}
    </div>
  );
}
