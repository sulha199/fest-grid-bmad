import React from 'react';

export interface EventDetailSkeletonProps {
  /** Accessible name announced while the event loads (usually `labels.loadingText`). */
  label?: string;
}

/** A plain placeholder bar (text line, heading). */
const BAR = 'rounded bg-muted';
/** A placeholder for a bordered block: the same ink outline as the real card, softened (`border-ink/25`) so it reads as "not loaded yet". */
const BLOCK = 'border-2 border-ink/25 bg-muted';

/**
 * Skeleton for the event-detail view: one column in the order of the real page (Story 11.25, PB1): badge row (tiles and place chip, 28 px), title, organizer
 * row, "About" card, "Information and files" tiles, the schedule (heading and one timeline card with its rail), one "Sources" row. The blocks that depend on data (highlight,
 * ended notice) are not drawn.
 *
 * Since the neobrutalist look (detail page stage 5, 2026-12-20) the blocks carry the real cards' ink outline and corner radius (`rounded-lg border-2`, at 25 % ink and
 * without the hard shadow) and the sizes of the stage 3 and 4 cards, so the swap shifts as little as possible.
 *
 * Single source of truth for the event-detail loading shape. `EventDetailView`'s own `loading` state
 * and the intercepted event modal's route-level loading boundary both render this, so the two can
 * never drift apart (project-context.md, "Keep Skeletons in Sync With Their Real Component"). When
 * `EventDetailView`'s layout changes (order, block sizes), change it here too.
 */
export const EventDetailSkeleton: React.FC<EventDetailSkeletonProps> = ({ label }) => (
  <div className="animate-pulse flex flex-col gap-6" role="status" aria-busy="true" aria-label={label}>
    {/* Title block (owner decision 2026-12-21, follows the prototype): the badge row (category and type tiles, then the place chip, all 28 px) above the title */}
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <div className={`h-7 w-28 rounded-md ${BLOCK}`}></div>
        <div className={`h-7 w-20 rounded-md ${BLOCK}`}></div>
        <div className={`h-7 w-24 rounded-md ${BLOCK}`}></div>
      </div>
      <div className={`h-8 w-3/4 ${BAR}`}></div>
    </div>
    {/* Organizer row */}
    <div className="flex items-center gap-3 border-b pb-5">
      <div className={`h-11 w-11 shrink-0 rounded-full ${BAR}`}></div>
      <div className="flex flex-1 flex-col gap-2">
        <div className={`h-4 w-1/3 ${BAR}`}></div>
        <div className={`h-3 w-1/4 ${BAR}`}></div>
      </div>
      <div className={`h-11 w-24 rounded-lg ${BLOCK}`}></div>
    </div>
    {/* About card: its heading is inside the card now */}
    <div className={`h-32 w-full rounded-lg ${BLOCK}`}></div>
    {/* Information tiles */}
    <div className="flex flex-col gap-3">
      <div className={`h-3 w-36 ${BAR}`}></div>
      <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
        <div className={`h-14 rounded-lg ${BLOCK}`}></div>
        <div className={`h-14 rounded-lg ${BLOCK}`}></div>
      </div>
    </div>
    {/* Schedule: pill + heading, then one card beside its rail */}
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className={`h-6 w-16 rounded-md ${BLOCK}`}></div>
        <div className={`h-4 w-40 ${BAR}`}></div>
      </div>
      <div className="relative ps-7">
        <div aria-hidden="true" className="absolute inset-y-0 start-[9px] w-0.5 bg-ink/25"></div>
        <div className={`h-36 w-full rounded-lg ${BLOCK}`}></div>
      </div>
    </div>
    {/* Sources: rule, heading with its square, one row */}
    <div className="flex flex-col gap-3.5 border-t-2 border-ink/25 pt-6">
      <div className="flex items-center gap-2">
        <div className={`h-6 w-6 rounded-md ${BLOCK}`}></div>
        <div className={`h-4 w-48 ${BAR}`}></div>
      </div>
      <div className={`h-24 w-full rounded-lg ${BLOCK}`}></div>
    </div>
  </div>
);
