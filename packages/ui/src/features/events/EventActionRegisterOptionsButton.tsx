'use client';

import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';

export interface EventActionRegisterOptionsButtonProps {
  variant: 'bar' | 'aside' | 'footer';
  /** The finished text with the count, "Choose registration (2)". It is also the accessible name (WCAG 2.5.3). */
  label: string;
  /** The sheet is open: `aria-expanded`. */
  expanded: boolean;
  /** Receives the clicked control, so the host can return focus to it when the sheet closes. */
  onOpen: (trigger: HTMLButtonElement) => void;
  setRef?: (node: HTMLElement | null) => void;
  /** Names the event this trigger belongs to (the attribute value), so the host finds its OWN siblings and never another event's. */
  triggerKey?: string;
}

const CTA_MOTION_CLASS = 'font-bold uppercase tracking-wide motion-safe:animate-cta-stamp hover:animate-none motion-safe:data-[wiggle=true]:animate-cta-wiggle';

/**
 * Story 12.6 Part A: the primary action when an event has two or more registration options. A button, not an anchor: it opens a dialog and
 * does not leave the page (so no external-link icon). Same look as `EventActionRegisterPrimary` (the Register anchor stays the one-option case).
 */
export function EventActionRegisterOptionsButton({ variant, label, expanded, onOpen, setRef, triggerKey }: EventActionRegisterOptionsButtonProps) {
  return (
    <button
      ref={setRef}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      data-variant={variant}
      data-registration-options-trigger={triggerKey ?? ''}
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        CTA_MOTION_CLASS,
        'inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-2 px-4 py-2 text-sm',
        variant === 'bar' && 'px-5 text-xs sm:text-sm',
        'rounded-md bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
        BUTTON_PRESS_CLASS,
        // After the press class, which carries the small shadow (tailwind-merge keeps the later one): the bar's button keeps the 4 px shadow of the Register primary.
        variant === 'bar' && 'shadow',
        // Last: `text-xs` above would otherwise drop it (tailwind-merge). The frames inherit the 1.5 line height.
        'leading-normal sm:leading-normal',
      )}
    >
      <span className="min-w-0 text-center">{label}</span>
      <ArrowRight aria-hidden="true" className={cn('shrink-0', variant === 'bar' ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
    </button>
  );
}
