'use client';

import { useRef, useState, type MouseEvent } from 'react';
import type { ScoutFilter } from '@festgrid/shared-types';
import { ScoutFilterEditorConnected } from '@/features/scout/ScoutFilterEditorConnected';
import { useScoutFilters } from '@/features/scout/use-scout-filters';

/**
 * Fixture content only: fixed English text, no localized copy (test-only route). Three openers; the one that was pressed is the
 * `restoreFocusTo` of the editor. No analytics and no URL state.
 */
export function ScoutEditorFixture() {
  const { filters } = useScoutFilters();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<{ filter: ScoutFilter | null; number: number }>({ filter: null, number: 1 });
  const openerRef = useRef<HTMLElement | null>(null);

  const openWith = (event: MouseEvent<HTMLButtonElement>, filter: ScoutFilter | null, number: number) => {
    openerRef.current = event.currentTarget;
    setTarget({ filter, number });
    setOpen(true);
  };

  const first = filters[0] ?? null;
  const second = filters[1] ?? null;
  const buttonClass = 'min-h-11 min-w-11 rounded border px-3 disabled:opacity-50';

  return (
    <div className="p-4">
      <h1 className="text-xl font-semibold">Scout editor fixture</h1>
      <div className="flex flex-wrap gap-2 py-2">
        <button type="button" className={buttonClass} data-testid="open-new-filter" onClick={(e) => openWith(e, null, filters.length + 1)}>
          Open new filter
        </button>
        <button type="button" className={buttonClass} data-testid="open-filter-1" disabled={!first} onClick={(e) => openWith(e, first, 1)}>
          Open filter 1
        </button>
        <button type="button" className={buttonClass} data-testid="open-filter-2" disabled={!second} onClick={(e) => openWith(e, second, 2)}>
          Open filter 2
        </button>
      </div>
      <ScoutFilterEditorConnected open={open} onOpenChange={setOpen} filter={target.filter} filterNumber={target.number} restoreFocusTo={openerRef} />
    </div>
  );
}
