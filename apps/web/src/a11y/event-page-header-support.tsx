import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EventActionsMenu } from '@festgrid/ui';
import { EventPageHeader, PAGE_NAV_BUTTON_CLASS, PAGE_ROUND_BUTTON_CLASS } from '../features/events/EventPageHeader';

/**
 * The event page route's sticky header as `EventDetailWrapper` composes it: the real `EventPageHeader`, plain Previous
 * and Next buttons (layout fix L1: the row is outside the Carousel) with the page class and names, with and without list context. Shared by the axe and keyboard suites. It mirrors the
 * wrapper's markup by hand (same `aria-hidden` icons, same names); it does not model the wrapper's `disabled` and loading wiring,
 * which `EventDetailWrapper.test.tsx` covers.
 */
export function PageHeaderHarness({ listContext, onBack = () => {}, withKebab = false }: { listContext: boolean; onBack?: () => void; withKebab?: boolean }) {
  return (
    <div className="w-full">
      <EventPageHeader backLabel="Back to Events" onBack={onBack}
        actions={withKebab ? <EventActionsMenu items={[{ label: 'Correct Data', onClick: () => {} }, { label: 'Report', onClick: () => {} }]} triggerLabel="More actions" triggerClassName={PAGE_ROUND_BUTTON_CLASS} /> : undefined}
      >
        {listContext && (
          <>
            <button type="button" aria-label="Previous event" className={PAGE_NAV_BUTTON_CLASS}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Previous event</span>
            </button>
            <button type="button" aria-label="Next event" className={PAGE_NAV_BUTTON_CLASS}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Next event</span>
            </button>
          </>
        )}
      </EventPageHeader>
    </div>
  );
}
