'use client';

import * as React from 'react';
import { Heart, Share2 } from 'lucide-react';

import { cn } from '../../lib/utils';
import type { EventActionPanelProps } from './EventActionPanel.types';

export interface EventHeaderActionsProps {
  favorite: EventActionPanelProps['favorite'];
  onShare: () => void;
  labels: Pick<EventActionPanelProps['labels'], 'actionFavoriteLabel' | 'actionShareLabel'>;
  /** The caller's look for a header button (the page header's square 40 px button with its 44 px hit area). */
  buttonClassName: string;
  className?: string;
  /**
   * The width from which the buttons hide because a side card carries Favorite and Share instead: `lg` on the page route (default). The intercepted
   * modal has no side card and shows them at every width, as the prototype's header does (`never`, owner 2026-12-23).
   */
  hideFrom?: 'lg' | 'never';
}

/**
 * Share and Favorite in the floating detail header, on phones (owner prototype `neobrutalism/event-detail-timeline.html`, 2026-12-20:
 * the phone bar is status + CTA, share and favorite live in the header). `lg:hidden`: from `lg` the side card carries them, so one
 * Favorite and one Share are exposed at every width (the same rule as the panel's variants). Same contract as the panel's favorite:
 * the name is fixed, the state is `aria-pressed`, and the count is drawn by CSS from `data-count` with its figure read once from a hidden
 * element outside the button (never in an `aria-label`, never as text inside the button: WCAG 2.5.3).
 */
export function EventHeaderActions({ favorite, onShare, labels, buttonClassName, className, hideFrom = 'lg' }: EventHeaderActionsProps) {
  const countId = React.useId();
  const hasCount = favorite.count !== undefined;
  return (
    <div className={cn('ph-no-capture flex items-center gap-1.5 max-[359px]:gap-1', hideFrom === 'never' ? undefined : 'lg:hidden', className)}>
      <button
        type="button"
        aria-label={labels.actionFavoriteLabel}
        aria-pressed={favorite.isFavorited}
        aria-describedby={hasCount ? countId : undefined}
        onClick={favorite.onToggle}
        className={cn(buttonClassName, hasCount && 'w-auto min-w-10 gap-1 px-2')}
      >
        <Heart className={cn('h-4 w-4', favorite.isFavorited && 'fill-red-500 text-red-500')} aria-hidden="true" />
        {hasCount && <span aria-hidden="true" data-count={favorite.count} className="text-xs font-bold tabular-nums after:content-[attr(data-count)]" />}
      </button>
      {hasCount && (
        <span id={countId} hidden>
          {favorite.count}
        </span>
      )}
      <button type="button" aria-label={labels.actionShareLabel} onClick={onShare} className={buttonClassName}>
        <Share2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
