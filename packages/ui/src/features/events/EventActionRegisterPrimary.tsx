'use client';

import * as React from 'react';
import { TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { SolidIcon, EXTERNAL_LINK_ICON } from './SolidIcon';

export interface EventActionRegisterPrimaryProps {
  variant: 'bar' | 'aside' | 'footer';
  /** The opaque public id of the option. The `/go/{id}` address is built here, never passed in (the outbound-link ratchet, AD-57). */
  optionId: string;
  label: string;
  /** "Opens {host}", part of the accessible name (WCAG 2.5.3: the name contains the visible text). */
  hostText: string | null;
  linkOpensNewTabLabel: string;
  /**
   * The phone bar (and the modal's bar): a second line inside the button, the destination host, or the caution text of a shortener or link
   * hub (which contains the host). Owner decision 2026-12-23: 8 px, the recorded exception A-12. It replaces `hostText` in the name.
   */
  secondLine?: { text: string; caution: boolean } | null;
  setRef?: (node: HTMLElement | null) => void;
}

const CTA_MOTION_CLASS = 'font-bold uppercase tracking-wide motion-safe:animate-cta-stamp hover:animate-none motion-safe:data-[wiggle=true]:animate-cta-wiggle';

/** The Register call to action (Story 12.5a): a plain anchor to `/go/{id}`, never `next/link`, never an organizer URL. */
export function EventActionRegisterPrimary({ variant, optionId, label, hostText, linkOpensNewTabLabel, secondLine, setRef }: EventActionRegisterPrimaryProps) {
  const name = [label, secondLine?.text ?? hostText, linkOpensNewTabLabel].filter(Boolean).join(' ');
  return (
    <a
      ref={setRef}
      href={`/go/${optionId}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
      data-variant={variant}
      className={cn(
        CTA_MOTION_CLASS,
        'inline-flex min-h-11 w-full min-w-0 flex-col items-center justify-center px-4 py-2 text-sm leading-4',
        // The phone bar: the prototype's side padding and type size (12 px on a phone, 14 px from `sm`).
        secondLine && 'gap-1 px-5 text-xs sm:text-sm',
        'rounded-md bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
        BUTTON_PRESS_CLASS,
        // After the press class, which carries the small shadow: the call to action on the bar keeps the prototype's 4 px one.
        secondLine && 'shadow',
      )}
    >
      <span className="inline-flex max-w-full min-w-0 items-center gap-2">
        <span className="min-w-0 text-center">{label}</span>
        <SolidIcon icon={EXTERNAL_LINK_ICON} className="shrink-0 text-xs" />
      </span>
      {/* The space joins the two lines in the visible text, so the accessible name contains it (axe label-content-name-mismatch, WCAG 2.5.3). */}
      {secondLine && ' '}
      {secondLine && (
        // Wraps, never truncates: the host is where the tap leads (AD-57).
        <span className="flex max-w-full min-w-0 items-center justify-center gap-1 text-center text-[8px] font-semibold normal-case leading-[10px] tracking-normal">
          {secondLine.caution && <TriangleAlert aria-hidden="true" className="h-2.5 w-2.5 shrink-0" />}
          <span className="min-w-0 [overflow-wrap:anywhere]">{secondLine.text}</span>
        </span>
      )}
    </a>
  );
}

/** The pending primary: a fixed-size skeleton (`role="status"`, `aria-busy`, a localized label), 44 px tall like the stacked primary. */
export function EventActionRegisterSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="h-11 w-full rounded-md border-2 border-ink bg-muted motion-safe:animate-pulse"
    />
  );
}
