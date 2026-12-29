import * as React from 'react';

export interface DiscoveryTitleRowProps {
  /** The page title; rendered as the page's only `<h1>`. */
  title: string;
  /** How many events match the filters, or `undefined` while it is not known yet (the pill is then not shown). */
  count?: number;
  /** The sentence a screen reader gets for the pill, already localized ("6 events"). */
  countLabel?: string;
  /** What the filters amount to ("All events", "2 active filters"), already localized. Shown at the end of the row. */
  summary?: string;
  /**
   * Story 15.7: the slot at the right end, after the filter summary (the list options menu). Created here, nobody else edits the row.
   * The caller passes a complete, named control; the row only places it.
   */
  actions?: React.ReactNode;
}

/**
 * The discovery page's title row (owner prototype 2026-12-22, `neobrutalism/event-grid-desktop-sidebar.html`, "Section Heading"):
 * the title with a tilted coral count pill after it, and the active-filter summary in small mono capitals at the far end.
 * The pill stays outside the `<h1>` so the heading's name is the title alone.
 */
export function DiscoveryTitleRow({ title, count, countLabel, summary, actions }: DiscoveryTitleRowProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <h1 className="text-lg font-bold tracking-tight sm:text-2xl">{title}</h1>
        {count !== undefined && (
          <span
            data-testid="discovery-event-count"
            className="inline-block -rotate-3 rounded-md border-2 border-ink bg-secondary px-2 py-0.5 font-mono text-xs font-bold text-secondary-foreground shadow-sm"
          >
            <span aria-hidden="true">{count}</span>
            {countLabel && <span className="sr-only">{countLabel}</span>}
          </span>
        )}
      </div>
      {(summary || actions) && (
        <div className="flex min-w-0 items-center gap-1">
          {summary && (
            <span data-testid="discovery-filter-summary" className="truncate font-mono text-xs font-bold uppercase text-muted-foreground">
              {summary}
            </span>
          )}
          {actions && <div data-testid="discovery-title-actions" className="shrink-0">{actions}</div>}
        </div>
      )}
    </div>
  );
}
