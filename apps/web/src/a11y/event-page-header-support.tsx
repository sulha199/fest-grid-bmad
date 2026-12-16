import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Carousel, CarouselPrevious, CarouselNext } from '@/components/ui/carousel';
import { EventPageHeader, PAGE_NAV_BUTTON_CLASS } from '../features/events/EventPageHeader';

/**
 * The event page route's sticky header as `EventDetailWrapper` composes it: the real `EventPageHeader`, the real carousel Previous
 * and Next with the page class and names, with and without list context. Shared by the axe and keyboard suites. It mirrors the
 * wrapper's markup by hand (same `aria-hidden` icons, same names); it does not model the wrapper's `disabled` and loading wiring,
 * which `EventDetailWrapper.test.tsx` covers.
 */
export function PageHeaderHarness({ listContext, onBack = () => {} }: { listContext: boolean; onBack?: () => void }) {
  return (
    <Carousel className="w-full">
      <EventPageHeader backLabel="Back to Events" onBack={onBack}>
        {listContext && (
          <>
            <CarouselPrevious aria-label="Previous event" className={PAGE_NAV_BUTTON_CLASS}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Previous event</span>
            </CarouselPrevious>
            <CarouselNext aria-label="Next event" className={PAGE_NAV_BUTTON_CLASS}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Next event</span>
            </CarouselNext>
          </>
        )}
      </EventPageHeader>
    </Carousel>
  );
}
