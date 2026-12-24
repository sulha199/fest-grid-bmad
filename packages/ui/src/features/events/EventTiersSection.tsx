import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import type { EventTierRowProps, EventTiersSectionProps } from './EventTiersSection.types';

const DEFAULT_COLLAPSED_COUNT = 2;

/**
 * Story 12.6 Part B (owner gate 2026-12-24): the "Harga" (price) section of the event page and popup. Props only.
 *
 * Collapsed by default: the first `collapsedCount` rows and a full-width 44 px toggle ("Show all prices (N)" / "Show less", `aria-expanded`,
 * `aria-controls`). The hidden rows are not rendered, so they are neither focusable nor read. With `collapsedCount` rows or fewer there is no toggle.
 * Token colours only; an ended row is struck and carries a badge (text, never colour alone); a tier without a price shows its label only.
 */
export const EventTiersSection: React.FC<EventTiersSectionProps> = ({ rows, fromPriceText = null, labels, collapsedCount = DEFAULT_COLLAPSED_COUNT }) => {
  const [expanded, setExpanded] = React.useState(false);
  const listId = React.useId();
  if (rows.length === 0) return null;

  const collapsible = rows.length > collapsedCount;
  const visible = collapsible && !expanded ? rows.slice(0, collapsedCount) : rows;

  return (
    <section className="flex flex-col gap-3" data-event-tiers-section>
      <div className="rounded-lg border-2 border-ink bg-card p-5 shadow">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h2 className="inline-flex items-center rounded-md border-2 border-ink bg-brand px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-brand-foreground">
            {labels.pricesHeading}
          </h2>
          {fromPriceText && <p className="font-mono text-xs font-bold text-foreground">{fromPriceText}</p>}
        </div>
        <ul id={listId} className="flex flex-col gap-2.5">
          {visible.map((row, index) => (
            <TierRow key={row.id} row={row} firstOfGroup={index === 0 || visible[index - 1].group !== row.group} labels={labels} />
          ))}
        </ul>
        {collapsible && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((value) => !value)}
            className={cn(
              BUTTON_PRESS_CLASS,
              'mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-ink bg-card px-3 py-2 text-sm font-bold text-card-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            <span>{expanded ? labels.pricesShowLess : labels.pricesShowAll(rows.length)}</span>
            <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
};

const TierRow: React.FC<{ row: EventTierRowProps; firstOfGroup: boolean; labels: EventTiersSectionProps['labels'] }> = ({ row, firstOfGroup, labels }) => {
  const ended = row.group === 'ended';
  const groupCaption = firstOfGroup ? (row.group === 'vendor' ? labels.pricesVendorGroup : ended ? labels.pricesEndedGroup : null) : null;
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      {groupCaption && <p className="pt-1 font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{groupCaption}</p>}
      <div className={cn('flex min-w-0 items-start justify-between gap-3 rounded-md border-2 p-3', ended ? 'border-ink/60 bg-muted text-muted-foreground' : 'border-ink bg-background text-foreground')}>
        <div className="flex min-w-0 flex-col gap-1">
          <p className={cn('break-words text-sm font-bold [overflow-wrap:anywhere]', ended && 'line-through')}>{row.label}</p>
          {row.conditions && <p className="break-words text-xs [overflow-wrap:anywhere]">{row.conditions}</p>}
          {row.lowConfidence && (
            <p className="w-fit rounded-md border-2 border-dashed border-ink bg-background px-1.5 py-0.5 text-[11px] font-bold text-foreground">{labels.pricesLowConfidenceMark}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {row.priceText && (
            <span className={cn('rounded-md border-2 border-ink px-2 py-0.5 font-mono text-xs font-bold', ended ? 'bg-muted text-muted-foreground' : 'bg-pastel-amber text-pastel-foreground')}>
              {row.priceText}
            </span>
          )}
          {ended && <span className="rounded-md border-2 border-ink bg-card px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-card-foreground">{labels.pricesEndedBadge}</span>}
        </div>
      </div>
    </li>
  );
};
