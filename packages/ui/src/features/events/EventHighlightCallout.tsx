import React from 'react';
import { Sparkles } from 'lucide-react';

export interface EventHighlightCalloutProps {
  /** The title line (`events.highlight`). */
  highlight?: string | null;
  /** The ordered list under it (`events.highlightItems`). */
  highlightItems?: string[] | null;
  /** The region's accessible name ("Highlights"); the callout shows no label saying what kind of highlight it is. */
  regionLabel: string;
}

/**
 * Story 11.25 (PB3): the highlight callout. Rendered only when there is a title line or at least one list item; without a title the
 * list stands alone and no item is promoted. Tokens only (never white on emerald-600).
 */
export const EventHighlightCallout: React.FC<EventHighlightCalloutProps> = ({ highlight, highlightItems, regionLabel }) => {
  const title = highlight?.trim() || null;
  const items = (highlightItems ?? []).map((item) => item.trim()).filter(Boolean);
  if (!title && items.length === 0) return null;
  return (
    <section aria-label={regionLabel} className="flex gap-3 rounded-xl bg-muted p-3.5 text-foreground">
      <Sparkles className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1.5">
        {title && <p className="text-base font-bold break-words">{title}</p>}
        {items.length > 0 && (
          <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm text-muted-foreground break-words">
            {items.map((item, idx) => (
              <li key={`${idx}-${item}`}>{item}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
};
