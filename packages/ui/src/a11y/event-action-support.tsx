import React from 'react';
import { resolveEventActions } from '@festgrid/domain/events';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel } from '../features/events/EventActionPanel';
import type { EventActionPanelLabels, EventActionRegistration } from '../features/events/EventActionPanel.types';
import { RegistrationSheet } from '../features/events/RegistrationSheet';
import type { RegistrationSheetLabels } from '../features/events/RegistrationSheet.types';
import type { RegistrationOptionRowProps } from '../features/events/RegistrationOptionRow.types';
import type { EventTiersSectionProps } from '../features/events/EventTiersSection.types';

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
    lowConfidence: { markText: 'Read from an image', postHref: 'https://posts.example/p/1', postLinkLabel: 'View original post' },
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

// Story 12.6 Part A: several registration options (fictional hosts only), shared by the three suites.
export const multiRegistration: EventActionRegistration = {
  ...registrations.plain,
  optionCount: 2,
  optionsButtonLabel: 'Choose registration (2)',
};

export const sheetLabels: RegistrationSheetLabels = {
  registrationSheetTitle: 'Choose registration',
  registrationSheetDescription: 'Pick the way to register. Each option opens in a new tab.',
  registrationSheetClose: 'Close',
  registrationSheetLoadingLabel: 'Loading registration options',
};

const rowBase: RegistrationOptionRowProps = {
  optionId: 'ro_00000000-0000-4000-8000-000000000001',
  title: 'Early bird',
  chip: { text: 'until 20 Jul', tone: 'open' },
  hostText: 'Opens daftar.contoh.id',
  caution: null,
  lowConfidence: null,
  closed: false,
  closedText: 'Registration closed',
  actionLabel: 'Register',
  linkOpensNewTabLabel: '(opens in a new tab)',
};
export const sheetRows: Record<'plain' | 'caution' | 'lowConfidence' | 'closed', RegistrationOptionRowProps> = {
  plain: rowBase,
  caution: { ...rowBase, optionId: 'ro_00000000-0000-4000-8000-000000000002', title: 'Via shortener', hostText: 'Opens bit.ly', caution: { kind: 'SHORTENER', label: 'Opens another page via bit.ly' } },
  lowConfidence: {
    ...rowBase,
    optionId: 'ro_00000000-0000-4000-8000-000000000003',
    title: 'Option 3',
    lowConfidence: { markText: 'Read from an image', postHref: 'https://posts.example/p/1', postLinkLabel: 'View original post' },
  },
  closed: { ...rowBase, optionId: 'ro_00000000-0000-4000-8000-000000000004', title: 'Late', chip: { text: 'Closed', tone: 'closed' }, closed: true, actionLabel: 'Open link anyway' },
};

/** Stands in for the page host (Story 12.6): the panel's button opens the sheet, and focus returns to the opener on close. */
export function RegistrationSheetHarness({ rows = Object.values(sheetRows), loading = false, variant = 'aside', fromPriceText = 'From Rp50.000' }: { rows?: RegistrationOptionRowProps[]; loading?: boolean; variant?: 'bar' | 'aside'; fromPriceText?: string | null }) {
  const [open, setOpen] = React.useState(false);
  const opener = React.useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <EventActionPanel
        variant={variant}
        actions={registerActions}
        registration={multiRegistration}
        fromPriceText={fromPriceText}
        registrationSheetExpanded={open}
        onOpenRegistrationSheet={(trigger) => {
          opener.current = trigger;
          setOpen(true);
        }}
        favorite={{ isFavorited: false, onToggle: () => undefined }}
        onShare={() => undefined}
        labels={panelLabels}
      />
      <RegistrationSheet
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
        loading={loading}
        rows={rows}
        fromPriceText={fromPriceText}
        labels={sheetLabels}
      />
    </>
  );
}

/** Story 12.6 Part B: the "Harga" section with every kind of row (active, unpriced, low-confidence, vendor, ended); fictional data. */
export const tiersSectionProps: EventTiersSectionProps = {
  fromPriceText: 'From Rp50.000',
  labels: {
    pricesHeading: 'Price',
    pricesVendorGroup: 'For vendors & sponsors',
    pricesEndedGroup: 'Ended',
    pricesEndedBadge: 'Over',
    pricesFree: 'Free',
    pricesLowConfidenceMark: 'Read from the image, please check',
    pricesShowAll: (count) => `Show all prices (${count})`,
    pricesShowLess: 'Show less',
  },
  rows: [
    { id: '0', label: 'Early bird', conditions: 'Until 1 March', priceText: 'Rp50.000', lowConfidence: false, group: 'active' },
    { id: '1', label: 'Regular', conditions: null, priceText: 'Rp75.000', lowConfidence: true, group: 'active' },
    { id: '2', label: 'Open to all', conditions: null, priceText: null, lowConfidence: false, group: 'active' },
    { id: '3', label: 'Booth', conditions: 'One table', priceText: 'Rp500.000', lowConfidence: false, group: 'vendor' },
    { id: '4', label: 'Pre-sale', conditions: null, priceText: 'Rp30.000', lowConfidence: false, group: 'ended' },
  ],
};
