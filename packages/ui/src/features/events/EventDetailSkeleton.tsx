import React from 'react';

export interface EventDetailSkeletonProps {
  /** Accessible name announced while the event loads (usually `labels.loadingText`). */
  label?: string;
}

/**
 * Skeleton for the event-detail view: one column in the order of the real page (Story 11.25, PB1): place line (a one-line text, 16 px, no pill), title, tag tiles, organizer
 * row, "About" card, "Information and files" tiles, one schedule card, one "Sources" row. The blocks that depend on data (highlight,
 * ended notice) are not drawn.
 *
 * Single source of truth for the event-detail loading shape. `EventDetailView`'s own `loading` state
 * and the intercepted event modal's route-level loading boundary both render this, so the two can
 * never drift apart (project-context.md, "Keep Skeletons in Sync With Their Real Component"). When
 * `EventDetailView`'s layout changes (order, block sizes), change it here too.
 */
export const EventDetailSkeleton: React.FC<EventDetailSkeletonProps> = ({ label }) => (
  <div className="animate-pulse flex flex-col gap-6" role="status" aria-busy="true" aria-label={label}>
    {/* Title block: place line (text height, not a pill: Z7), title, tag tiles */}
    <div className="flex flex-col gap-3">
      <div className="h-4 w-28 rounded bg-gray-200 dark:bg-gray-800"></div>
      <div className="h-8 w-3/4 rounded bg-gray-200 dark:bg-gray-800"></div>
      <div className="flex gap-2">
        <div className="h-6 w-20 rounded-md bg-gray-200 dark:bg-gray-800"></div>
        <div className="h-6 w-24 rounded-md bg-gray-200 dark:bg-gray-800"></div>
      </div>
    </div>
    {/* Organizer row */}
    <div className="flex items-center gap-3 border-b pb-5">
      <div className="h-11 w-11 shrink-0 rounded-full bg-gray-200 dark:bg-gray-800"></div>
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-4 w-1/3 rounded bg-gray-200 dark:bg-gray-800"></div>
        <div className="h-3 w-1/4 rounded bg-gray-200 dark:bg-gray-800"></div>
      </div>
      <div className="h-11 w-24 rounded-lg bg-gray-200 dark:bg-gray-800"></div>
    </div>
    {/* About card */}
    <div className="flex flex-col gap-3">
      <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-800"></div>
      <div className="h-24 w-full rounded-xl bg-gray-200 dark:bg-gray-800"></div>
    </div>
    {/* Information tiles */}
    <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
      <div className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800"></div>
      <div className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800"></div>
    </div>
    {/* Schedule card */}
    <div className="flex flex-col gap-3">
      <div className="h-4 w-40 rounded bg-gray-200 dark:bg-gray-800"></div>
      <div className="h-28 w-full rounded-xl bg-gray-200 dark:bg-gray-800"></div>
    </div>
    {/* Sources row */}
    <div className="flex flex-col gap-3">
      <div className="h-4 w-24 rounded bg-gray-200 dark:bg-gray-800"></div>
      <div className="h-16 w-full rounded-xl bg-gray-200 dark:bg-gray-800"></div>
    </div>
  </div>
);
