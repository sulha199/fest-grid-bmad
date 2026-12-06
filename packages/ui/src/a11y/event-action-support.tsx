import React from 'react';
import { resolveEventActions } from '@festgrid/domain/events';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel } from '../features/events/EventActionPanel';
import type { EventActionPanelLabels } from '../features/events/EventActionPanel.types';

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
};

export const actionsFor = {
  live: resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: true }),
  upcoming: resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: true }),
  ended: resolveEventActions({ timeState: 'ENDED', hasPlace: true, canAddToCalendar: true }),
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
