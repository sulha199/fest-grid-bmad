import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import type { EventTierRowProps, EventTiersSectionProps } from './EventTiersSection.types';

const DEFAULT_COLLAPSED_COUNT = 2;

/**
 * Story 12.6 Part B (owner gate 2026-12-24): the "Harga" (price) section of the event page and popup. Props only.
 *
 * Collapsed by default: the first `collapsedCount` rows and a full-width 44 px toggle ("Show all prices (N)" / "Show less": the changing name is the one signal of the state, so no `aria-expanded`;
 * `aria-controls`). The hidden rows are not rendered, so they are neither focusable nor read. With `collapsedCount` rows or fewer there is no toggle.
 * Token colours only; an ended row is struck and carries a badge (text, never colour alone); a tier without a price shows its label only.
 */
export const EventTiersSection: React.FC<EventTiersSectionProps> = ({ rows, fromPriceText = null, labels, collapsedCount = DEFAULT_COLLAPSED_COUNT }) => {
  const [expanded, setExpanded] = React.useState(false);
  const listId = React.useId();
  if (rows.length === 0) return null;

  const collapsible = rows.length > collapsedCount;
  const visible = collapsible && !expanded ? rows.slice(0, collapsedCount) : rows;

  const groups: { group: EventTierRowProps['group']; rows: EventTierRowProps[] }[] = [];
  for (const row of visible) {
    const last = groups[groups.length - 1];
    if (last && last.group === row.group) last.rows.push(row);
    else groups.push({ group: row.group, rows: [row] });
  }

  return (
    <section className="flex flex-col gap-3" data-event-tiers-section>
      <div className="rounded-lg border-2 border-ink bg-card p-5 shadow">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h2 className="inline-flex items-center rounded-md border-2 border-ink bg-brand px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-brand-foreground">
            {labels.pricesHeading}
          </h2>
          {fromPriceText && <p className="font-mono text-xs font-normal leading-normal text-foreground">{fromPriceText}</p>}
        </div>
        <div id={listId} className="flex flex-col gap-2.5">
          {groups.map((block) => (
            <TierGroup key={block.group} group={block.group} rows={block.rows} labels={labels} />
          ))}
        </div>
        {collapsible && (
          <button
            type="button"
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

/** One list per group; the caption of the vendor and ended groups names its list (not part of the first row). */
const TierGroup: React.FC<{ group: EventTierRowProps['group']; rows: EventTierRowProps[]; labels: EventTiersSectionProps['labels'] }> = ({ group, rows, labels }) => {
  const captionId = React.useId();
  const caption = group === 'vendor' ? labels.pricesVendorGroup : group === 'ended' ? labels.pricesEndedGroup : null;
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      {caption && (
        <p id={captionId} className="pt-1 font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {caption}
        </p>
      )}
      <ul aria-labelledby={caption ? captionId : undefined} className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <TierRow key={row.id} row={row} labels={labels} />
        ))}
      </ul>
    </div>
  );
};

const TierRow: React.FC<{ row: EventTierRowProps; labels: EventTiersSectionProps['labels'] }> = ({ row, labels }) => {
  const ended = row.group === 'ended';
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className={cn('flex min-w-0 items-start justify-between gap-3 rounded-md border-2 p-3', ended ? 'border-ink/60 bg-muted text-muted-foreground' : 'border-ink bg-background text-foreground')}>
        <div className="flex min-w-0 flex-col gap-1">
          <p className={cn('break-words text-sm font-bold [overflow-wrap:anywhere]', ended && 'line-through')}>{row.label}</p>
          {row.conditions && <p className="break-words text-xs [overflow-wrap:anywhere]">{row.conditions}</p>}
          {row.lowConfidence && (
            <p className="w-fit rounded-md border-2 border-dashed border-ink bg-background px-1.5 py-0.5 text-xs font-bold text-foreground">{labels.pricesLowConfidenceMark}</p>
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
