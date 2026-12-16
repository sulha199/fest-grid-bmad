'use client';

import React, { useState } from 'react';
import { BottomBarSlot } from '@festgrid/ui';

/**
 * Fixture content only: fixed English text, no localized copy (test-only route). The bar has three native buttons with names,
 * is in flow with its own height (3.5 rem, like the tab bar), background, top border and bottom safe-area inset, and is `lg:hidden`
 * like the real phone bar will be.
 */
export function BottomBarFixture() {
  const [claimed, setClaimed] = useState(true);
  return (
    <div className="p-4">
      <h1 className="text-xl font-semibold">Bottom bar fixture</h1>
      <div className="flex flex-wrap gap-2 py-2">
        <button type="button" className="min-h-11 min-w-11 rounded border px-3" onClick={() => setClaimed(false)} data-testid="release-slot">
          Release the slot
        </button>
        <button type="button" className="min-h-11 min-w-11 rounded border px-3" onClick={() => setClaimed(true)} data-testid="claim-slot">
          Claim the slot
        </button>
      </div>
      {Array.from({ length: 40 }, (_, i) => (
        <p key={i} className="py-2">
          Content row {i + 1}
        </p>
      ))}
      <button type="button" className="min-h-11 min-w-11 rounded border px-3" data-testid="last-control">
        Last control
      </button>
      <p data-testid="last-row" className="py-2">
        Last content row
      </p>
      {claimed && (
        <BottomBarSlot>
          <div
            role="region"
            aria-label="Fixture actions"
            data-testid="fixture-bar"
            className="lg:hidden flex h-14 items-center justify-around border-t bg-background pb-[env(safe-area-inset-bottom)]"
          >
            <button type="button" className="min-h-11 min-w-11 px-3">
              First
            </button>
            <button type="button" className="min-h-11 min-w-11 px-3">
              Second
            </button>
            <button type="button" className="min-h-11 min-w-11 px-3">
              Third
            </button>
          </div>
        </BottomBarSlot>
      )}
    </div>
  );
}
