import React from 'react';

/** Mirrors the entry rows of `LinkBlockEntry` (a badge line, a wrapping id, two meta lines (the reason, then who added it and when) and a 44 px button). Keep them in sync. */
export function LinkBlocksSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-3" data-testid="link-blocks-skeleton">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col motion-safe:animate-pulse gap-3 rounded-lg border-2 border-ink p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-5 w-24 rounded bg-muted" />
            <div className="h-5 w-3/4 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-2/3 rounded bg-muted" />
          </div>
          <div className="h-11 w-24 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
