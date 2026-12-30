"use client";

import * as React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../core/ui/button';
import { cn } from '../../lib/utils';
import type { ScoutFilterRowProps } from './ScoutFilterRow.types';

const NUMBER_CLASS = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-brand font-mono text-sm font-bold text-brand-foreground';

/**
 * One row of the Scout filter list (Story 16.10, contracts 8.4, AD-73 rule 3): its number, its summary, the problem line when the filter
 * cannot run, and the word "or" above it when it is not the first. The row is ONE native button that opens the editor; the problem line is
 * text under it (never colour alone) and the button points at it. The unreadable variant has no edit button: it says so and offers Delete.
 * Every part is `ph-no-capture` (AD-73 rule 10).
 */
export function ScoutFilterRow({ number, title, detail, problem, variant = 'filter', onEdit, onDelete, showOr = false, labels, className }: ScoutFilterRowProps) {
  const problemId = React.useId();
  const unreadable = variant === 'unreadable';
  const summary = (
    <span className="min-w-0 flex-1">
      <span className="block break-words text-sm font-bold text-card-foreground">{title}</span>
      {detail && <span className="mt-0.5 block break-words text-xs text-muted-foreground">{detail}</span>}
    </span>
  );
  return (
    <div className={cn('ph-no-capture w-full', className)} data-scout-filter-row={unreadable ? 'unreadable' : 'filter'}>
      {showOr && (
        <p className="mb-2 text-center font-mono text-xs font-bold uppercase tracking-wide text-foreground" data-scout-filter-or>
          {labels.or}
        </p>
      )}
      <div className="flex items-stretch gap-2 rounded-lg border-2 border-ink bg-card shadow-sm">
        {unreadable ? (
          <>
            <div className="flex min-h-11 min-w-0 flex-1 items-start gap-3 p-3">
              <span aria-hidden="true" className={NUMBER_CLASS}>{number}</span>
              {summary}
            </div>
            <div className="flex shrink-0 items-center pe-3">
              <Button type="button" variant="outline" className="min-h-11" onClick={onDelete}>
                {labels.delete}
              </Button>
            </div>
          </>
        ) : (
          <button
            type="button"
            aria-label={labels.edit}
            aria-describedby={problem ? problemId : undefined}
            onClick={onEdit}
            className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-lg p-3 text-start ring-offset-background hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span aria-hidden="true" className={NUMBER_CLASS}>{number}</span>
            {summary}
          </button>
        )}
      </div>
      {problem && (
        <p id={problemId} className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-destructive dark:text-red-400">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{problem}</span>
        </p>
      )}
    </div>
  );
}
