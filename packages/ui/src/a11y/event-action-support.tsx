import React from 'react';
import { resolveEventActions } from '@festgrid/domain/events';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel } from '../features/events/EventActionPanel';
import type { EventActionPanelLabels, EventActionRegistration } from '../features/events/EventActionPanel.types';

export const panelLabels: EventActionPanelLabels = {
  actionRegionLabel: 'Event actions',
  actionBarLoadingLabel: 'Loading event actions',
  actionFavoriteLabel: 'Favorite',
  actionCalendarLabel: 'Calendar',
  actionShareLabel: 'Share',
  addToCalendarButtonLabel: 'Add to Calendar',
  directionsButtonLabel: 'Directions',
  directionsTrustLine: 'Opens Google Maps',
  linkOpensNewTabLabel: '(opens in a new tab)',
  eventEndedLabel: 'Ended',
  registerLoadingLabel: 'Loading registration',
};

export const actionsFor = {
  live: resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: true }),
  upcoming: resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: true }),
  ended: resolveEventActions({ timeState: 'ENDED', hasPlace: true, canAddToCalendar: true }),
};

// Story 12.5a: Register fixtures (fictional hosts only), shared by the three suites.
export const registerActions = resolveEventActions({ timeState: 'UPCOMING', hasPlace: true, canAddToCalendar: true, hasRegisterOption: true });
export const registrations: Record<'plain' | 'caution' | 'lowConfidence', EventActionRegistration> = {
  plain: {
    optionId: 'ro_00000000-0000-4000-8000-000000000001',
    buttonLabel: 'Register',
    hostText: 'Opens tickets.example',
    caution: null,
    lowConfidence: null,
    status: { caption: 'Registration status', text: 'Open until 11 Nov' },
  },
  caution: {
    optionId: 'ro_00000000-0000-4000-8000-000000000001',
    buttonLabel: 'Register',
    hostText: 'Opens short.example',
    caution: { kind: 'SHORTENER', label: 'Opens another page via short.example' },
    lowConfidence: null,
    status: null,
  },
  lowConfidence: {
    optionId: 'ro_00000000-0000-4000-8000-000000000001',
    buttonLabel: 'Register',
    hostText: 'Opens tickets.example',
    caution: null,
    lowConfidence: { markText: 'Read from an image, check the post', postHref: 'https://posts.example/p/1', postLinkLabel: 'View original post' },
    status: { caption: null, text: 'Happening now' },
  },
};

/** Stands in for the page host (Story 12.5): the panel outside the view owns the add-to-calendar dialog's open state. */
export function EventWithCalendarControl(props: React.ComponentProps<typeof EventDetailView>) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLElement | null>(null);
  return (
    <>
      <EventDetailView {...props} addToCalendarDialog={{ open, onOpenChange: setOpen, triggerRef: ref }} />
      <EventActionPanel
        variant="aside"
        actions={actionsFor.upcoming}
        favorite={{ isFavorited: false, count: 3, onToggle: () => undefined }}
        onAddToCalendar={(trigger) => {
          ref.current = trigger;
          setOpen(true);
        }}
        onShare={() => undefined}
        labels={panelLabels}
      />
    </>
  );
}
