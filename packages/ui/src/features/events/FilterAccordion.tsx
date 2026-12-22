"use client";

import * as React from 'react';
import { SolidIcon, CHEVRON_DOWN_ICON, XMARK_ICON } from './SolidIcon';

export interface FilterAccordionProps {
  /** Mono caption of the header ("Category"). Also the accessible name of the toggle. */
  label: string;
  /** The preview when nothing is chosen ("All"). */
  allLabel: string;
  /** Labels of the chosen options, in display order. Empty means nothing chosen. */
  selectedLabels: string[];
  /** Accessible name of the small x in the preview (clears the choice without opening the panel). */
  clearAriaLabel: string;
  onClear: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The options (chips), shown while open. */
  children: React.ReactNode;
  className?: string;
}

/**
 * A collapsible filter facet (owner prototype v3 "Advanced Filter", 2026-12-22): a header row with the mono caption, a preview of
 * the choice (an ink chip: the chosen labels, or "All") and a chevron; opening it shows every option as wrapping chips.
 * The parent owns `open`, so opening one facet closes the other.
 *
 * The whole header row is the toggle (a stretched `after:` layer on the caption button). The preview's x is a sibling button above
 * that layer, not a button inside a button, so there is no nested interactive element. The chosen labels are the toggle's description.
 */
export function FilterAccordion({ label, allLabel, selectedLabels, clearAriaLabel, onClear, open, onOpenChange, children, className = '' }: FilterAccordionProps) {
  const bodyId = React.useId();
  const previewId = React.useId();
  const hasSelection = selectedLabels.length > 0;
  return (
    <div className={`overflow-hidden rounded-md border-2 border-ink bg-background ${className}`}>
      <div className="relative flex min-h-11 items-center gap-2 bg-card px-3 py-2 transition-colors hover:bg-background motion-reduce:transition-none">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-describedby={previewId}
          onClick={() => onOpenChange(!open)}
          className="shrink-0 text-start font-mono text-[11px] font-bold uppercase text-muted-foreground after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        >
          {label}
        </button>
        {/* Ink chip with a yellow word; in the dark theme `ink` is light, so the chip takes the page colour there (the prototype's dark twin). */}
        <span
          id={previewId}
          className="inline-flex min-w-0 items-center gap-1.5 rounded border border-ink bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-brand dark:bg-background"
        >
          <span className="truncate">{hasSelection ? selectedLabels.join(', ') : allLabel}</span>
          {hasSelection && (
            <button
              type="button"
              aria-label={clearAriaLabel}
              onClick={onClear}
              // Above the stretched toggle layer; the invisible `after:` square makes the 44 px target the 14 px icon box does not have.
              className="relative z-[1] inline-flex size-3.5 shrink-0 items-center justify-center rounded-sm text-[9px] transition-colors hover:bg-secondary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand after:absolute after:-inset-3.5 after:content-[''] motion-reduce:transition-none"
            >
              <SolidIcon aria-hidden="true" icon={XMARK_ICON} />
            </button>
          )}
        </span>
        <SolidIcon
          aria-hidden="true"
          icon={CHEVRON_DOWN_ICON}
          className={`ms-auto shrink-0 text-[11px] transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </div>
      <div id={bodyId} hidden={!open} className="border-t-2 border-ink bg-background p-2.5">
        {children}
      </div>
    </div>
  );
}
