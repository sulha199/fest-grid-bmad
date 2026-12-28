import React from 'react';
import { ChevronLeft, ChevronRight, EyeOff, X } from 'lucide-react';
import { EventActionsMenu } from '@festgrid/ui';
import { cn } from '@/lib/utils';
import { EventPageHeader, PAGE_HEADER_ROW_CLASS, PAGE_NAV_BUTTON_CLASS, PAGE_ROUND_BUTTON_CLASS } from '../features/events/EventPageHeader';

/**
 * The event page route's sticky header as `EventDetailWrapper` composes it: the real `EventPageHeader`, plain Previous
 * and Next buttons (layout fix L1: the row is outside the Carousel) with the page class and names, with and without list context. Shared by the axe and keyboard suites. It mirrors the
 * wrapper's markup by hand (same `aria-hidden` icons, same names); it does not model the wrapper's `disabled` and loading wiring,
 * which `EventDetailWrapper.test.tsx` covers. `withNotInterested` adds the third item of Story 15.8 AC 15 (after Report, with the wrapper's icon).
 */
export function PageHeaderHarness({ listContext, onBack = () => {}, withKebab = false, withNotInterested = false }: { listContext: boolean; onBack?: () => void; withKebab?: boolean; withNotInterested?: boolean }) {
  return (
    <div className="w-full">
      <EventPageHeader backLabel="Back to Events" onBack={onBack}
        actions={withKebab ? <EventActionsMenu items={[{ label: 'Correct Data', onClick: () => {} }, { label: 'Report', onClick: () => {} }, ...(withNotInterested ? [{ label: 'Not interested', onClick: () => {}, icon: <EyeOff aria-hidden="true" /> }] : [])]} triggerLabel="More actions" triggerClassName={PAGE_ROUND_BUTTON_CLASS} /> : undefined}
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

/**
 * The modal's header row as `EventDetailWrapper` composes it (layout fix L10): the page row's class, Back (below `md`), a separator,
 * Previous and Next with list context, the kebab and Close (from `md`). jsdom applies no media query, so Back and Close are both in the
 * tree here; in a browser exactly one of them is not `display: none`. Mirrors the wrapper's markup by hand.
 */
export function ModalHeaderHarness({ listContext, onBack = () => {} }: { listContext: boolean; onBack?: () => void }) {
  return (
    <div className={cn(PAGE_HEADER_ROW_CLASS, '-mx-6')}>
      <button type="button" onClick={onBack} aria-label="Back to Events" className={cn(PAGE_ROUND_BUTTON_CLASS, 'md:hidden')}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      {listContext && (
        <>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border md:hidden" />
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
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <EventActionsMenu items={[{ label: 'Correct Data', onClick: () => {} }]} triggerLabel="More actions" triggerClassName={PAGE_ROUND_BUTTON_CLASS} />
        <button type="button" onClick={onBack} aria-label="Close modal" className={cn(PAGE_ROUND_BUTTON_CLASS, 'max-md:hidden')}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
