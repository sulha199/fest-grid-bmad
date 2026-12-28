import * as React from 'react';

import { cn } from '../../lib/utils';

export interface PullToRefreshIndicatorLabels {
  /** "Keep pulling to refresh": while pulling, below the arming line. */
  pullStart: string;
  /** "Release to refresh": armed. */
  pullArmed: string;
  /** "Slide up to cancel": the hint shown with `pullArmed`. */
  pullCancelHint: string;
  /** "Building your list…": a rebuild or a refresh is running. */
  building: string;
}

export interface PullToRefreshIndicatorProps {
  /** `idle` shows nothing (the live region stays so a change is announced); `building` is the running state. */
  phase: 'idle' | 'pulling' | 'armed' | 'building';
  /** How far toward arming, 0 to 1 (the progress bar). */
  progress?: number;
  /** Where the chip sits below its rest line while the finger pulls (px). */
  offsetPx?: number;
  /** Every text comes from the caller (no `next-intl` in this package). */
  labels: PullToRefreshIndicatorLabels;
  className?: string;
}

/**
 * Story 15.7 AC 7 (`DESIGN.md` `pull_indicator`): a bordered card chip under the header, brand yellow when armed and while building, with a
 * hard ink shadow and an ink progress bar. White while pulling. Presentational: props for every text and state.
 *
 * A polite live region (`role="status"`); motion is `motion-safe`, so with reduced motion the chip appears without a slide.
 */
export function PullToRefreshIndicator({ phase, progress = 0, offsetPx = 0, labels, className }: PullToRefreshIndicatorProps) {
  const visible = phase !== 'idle';
  const highlighted = phase === 'armed' || phase === 'building';
  const text = phase === 'armed' ? labels.pullArmed : phase === 'building' ? labels.building : labels.pullStart;
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 top-[calc(var(--ambient-banner-h,0px)+4.5rem)] z-overlay-sticky flex justify-center px-4',
        className,
      )}
    >
      <div
        role="status"
        aria-live="polite"
        data-testid="pull-to-refresh-indicator"
        data-phase={phase}
        style={visible && phase !== 'building' ? { transform: `translateY(${offsetPx}px)` } : undefined}
        className={cn(
          'min-w-48 max-w-xs rounded-lg border-2 border-ink px-3.5 py-2 text-center shadow',
          'motion-safe:transition-[opacity,transform] motion-safe:duration-150',
          highlighted ? 'bg-brand text-brand-foreground' : 'bg-card text-card-foreground',
          visible ? 'opacity-100' : 'sr-only opacity-0',
        )}
      >
        {visible && (
          <>
            <span className="block text-xs font-bold">{text}</span>
            {phase === 'armed' && <span className="block font-mono text-xs">{labels.pullCancelHint}</span>}
            {phase !== 'building' && (
              <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-sm border border-ink bg-transparent">
                <span className="block h-full bg-ink" style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
