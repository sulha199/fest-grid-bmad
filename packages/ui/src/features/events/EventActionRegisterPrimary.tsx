'use client';

import * as React from 'react';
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
  /** The one-row bar layout: content width, 40 px tall with a 48 px hit area (the prototype's call to action). */
  rowMode: boolean;
  setRef?: (node: HTMLElement | null) => void;
}

const CTA_MOTION_CLASS = 'font-bold uppercase tracking-wide motion-safe:animate-cta-stamp hover:animate-none motion-safe:data-[wiggle=true]:animate-cta-wiggle';

/** The Register call to action (Story 12.5a): a plain anchor to `/go/{id}`, never `next/link`, never an organizer URL. */
export function EventActionRegisterPrimary({ variant, optionId, label, hostText, linkOpensNewTabLabel, rowMode, setRef }: EventActionRegisterPrimaryProps) {
  const name = [label, hostText, linkOpensNewTabLabel].filter(Boolean).join(' ');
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
        rowMode
          ? "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-5 py-2.5 text-xs leading-4 shadow after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
          : 'inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 py-2 text-sm leading-4',
        'rounded-md bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
        BUTTON_PRESS_CLASS,
      )}
    >
      <span>{label}</span>
      <SolidIcon icon={EXTERNAL_LINK_ICON} className="shrink-0 text-xs" />
    </a>
  );
}

/** The pending primary: a fixed-size skeleton (`role="status"`, `aria-busy`, a localized label), 44 px tall like the stacked primary. */
export function EventActionRegisterSkeleton({ label, rowMode }: { label: string; rowMode?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn('h-11 rounded-md border-2 border-ink bg-muted motion-safe:animate-pulse', rowMode ? 'w-28' : 'w-full')}
    />
  );
}
