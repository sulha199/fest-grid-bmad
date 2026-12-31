"use client";

import { Bell } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { ScoutBellButtonProps } from './ScoutBellButton.types';

/**
 * The bell of one Scout filter (Story 16.11, contracts 8.4). Off and on differ in shape and fill, not only in colour: off is an outline bell
 * on a white tile, on is a solid yellow bell on an ink tile that rings (not under `prefers-reduced-motion`). The PRO mark is part of the
 * button (owner 2026-12-30; the approved mockup shows a plain bell). One fixed accessible name; the state is `aria-pressed`. At least 44 by
 * 44 px. `ph-no-capture` (AD-73 rule 10).
 */
export function ScoutBellButton({ requested, name, proLabel, onPress, bellId, waitingId, className }: ScoutBellButtonProps) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={requested}
      aria-describedby={requested ? waitingId : undefined}
      data-scout-bell-id={bellId}
      onClick={onPress}
      className={cn(
        'ph-no-capture relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border-2 border-ink shadow-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        // Off: white tile. On: ink tile (the page colour in the dark theme, where ink is not dark) and a thicker border for forced colours.
        requested
          ? 'bg-ink text-brand dark:bg-background forced-colors:border-4'
          : 'bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground',
        className,
      )}
    >
      <Bell
        aria-hidden="true"
        className={cn('h-5 w-5', requested && 'fill-current motion-safe:animate-bell-ring')}
        strokeWidth={requested ? 2.5 : 2}
      />
      <span
        aria-hidden="true"
        className="absolute -end-1.5 -top-2 rounded border-2 border-ink bg-brand px-1 font-mono text-[11px] font-bold leading-4 text-brand-foreground forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]"
      >
        {proLabel}
      </span>
    </button>
  );
}
