/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the three surfaces named in project-context.md
 * "Accessibility": the navbar (AppShell), the event list (cards, list view, filters, popups) and the event detail.
 *
 * It cannot see colour contrast, target size, focus order or real screen-reader output: jsdom has no layout. Those
 * are covered by the manual checklist in project-context.md. A passing run means "no violation axe can decide from
 * the DOM", not "WCAG compliant".
 */
import React from 'react';
import { DiscoveryTitleRow } from '../features/events/DiscoveryTitleRow';
import { PullToRefreshIndicator } from '../features/events/PullToRefreshIndicator';
import { EventActionsMenu as ListOptionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS } from '../features/events/EventActionsMenu';
import { comingSoonProps } from './coming-soon-support';
import { ComingSoonDialog } from '../core/coming-soon-dialog';
import { ContactSectionHarness, contactLabelsId, phoneOption, whatsAppOption, FIXTURE_NUMBER } from './registration-contact-support';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { AppShell } from '../core/app-shell/AppShell';
import { BottomBarSlot } from '../core/app-shell/bottom-bar-slot';
import { EventCard } from '../features/events/EventCard';
import { EventCardCompact } from '../features/events/EventCardCompact';
import { EventListView } from '../features/events/EventListView';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel, EventActionPanelSkeleton } from '../features/events/EventActionPanel';
import { EventTitleBlock } from '../features/events/EventTitleBlock';
import { EventHeaderActions } from '../features/events/EventHeaderActions';
import { EventActionsMenu } from '../features/events/EventActionsMenu';
import { DestinationCaution } from '../features/events/DestinationCaution';
import { EventTiersSection } from '../features/events/EventTiersSection';
import { EventWithCalendarControl, panelLabels, actionsFor, registerActions, registrations, multiRegistration, RegistrationSheetHarness, sheetRows, tiersSectionProps } from './event-action-support';
import { LocationNotSpecifiedLabelProvider } from '../features/events/LocationNotSpecifiedLabel';
import { SearchBar } from '../features/events/SearchBar';
import { TemporalFilterToggle } from '../features/events/TemporalFilterToggle';
import { CalendarRangeFilterToggle } from '../features/events/CalendarRangeFilterToggle';
import { LocationFilterDialog } from '../features/events/LocationFilterDialog';
import { ScoutLocationDialog } from '../features/scout/ScoutLocationDialog';
import type { ScoutLocationDialogProps } from '../features/scout/ScoutLocationDialog.types';
import { scoutLocationLabels, exampleSaved } from '../features/scout/test-labels';
import { ScoutFilterEditor } from '../features/scout/ScoutFilterEditor';
import { ScoutFilterRow } from '../features/scout/ScoutFilterRow';
import { ChoiceChips } from '../core/choice-chips';
import { editorProps, editorStates, rowProps, rowStates } from './scout-editor-support';
import { FilterHub } from '../features/events/FilterHub';
import { AIFilterOverlay } from '../features/events/AIFilterOverlay';
import { describeViolations, wcagViolations } from './axe-helper';
import { bodyTestLabels } from '../features/events/test-body-labels';

vi.mock('nuqs', async () => {
  const ReactMock = await vi.importActual<typeof import('react')>('react');
  return {
    useQueryState: (_key: string, options?: { defaultValue?: unknown }) => ReactMock.useState(options?.defaultValue ?? ''),
    parseAsString: { withDefault: (val: unknown) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: unknown) => ({ defaultValue: val }) }),
  };
});

async function expectNoViolations(root: Element) {
  const violations = await wcagViolations(root);
  expect(violations, '\n' + describeViolations(violations)).toEqual([]);
}

function TestLink({ href, children, className, ...rest }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  );
}
const navLabels = { discover: 'Discover', scout: 'Scout', favorites: 'Favorites', calendar: 'Calendar', login: 'Login', menu: 'Menu' };

const detailLabels = {
  ...bodyTestLabels,
  loadingText: 'Loading event details...', errorText: 'Failed to load event.', locationLabel: 'Location', performersLabel: 'Performers',
  ticketPriceLabel: 'Ticket Price', noSchedulesLabel: 'No schedules available.', defaultScheduleTitle: 'Schedule',
  addToCalendarButtonLabel: 'Add to Calendar',
  viewOriginalPostLabel: 'View original post', viewSourceLabel: 'View source', addToCalendarDialogTitle: 'Select Schedules',
  addToCalendarConfirmLabel: 'Confirm', addToCalendarCancelLabel: 'Cancel',
  privateContactMessageLabel: 'Contact info is not shown to protect the poster privacy.', moreActionsButtonLabel: 'More actions',
  correctDataMenuItemLabel: 'Correct Data', publishedLabel: 'Published', categoriesAndTypesAriaLabel: 'Event categories and types',
  hashtagsListAriaLabel: 'Hashtags',
};
type DetailProps = React.ComponentProps<typeof EventDetailView>;
const detailFull = {
  eventName: 'Test Event', location: 'Test Location', description: 'A great event description.', labels: detailLabels,
  schedules: [
    { id: 's1', eventStartDate: '2026-08-10T10:00:00Z', eventEndDate: '2026-08-10T12:00:00Z', eventStartTime: '10:00 AM', eventEndTime: '12:00 PM',
      title: 'Morning Session', performers: 'Band A, DJ B', location: 'Stage 1', locationKeywords: ['Stage 1', 'Navy Pier', 'Chicago'], ticketPrice: '$10' },
    { id: 's2', eventStartDate: '2026-08-11T14:00:00Z', title: 'Afternoon Session' },
  ],
  types: [{ value: 'FESTIVAL', label: 'Festival' }], categories: [{ value: 'MUSIC', label: 'Music' }],
  imageUrl: 'https://example.com/image.jpg', imageAlt: 'Custom Alt Text', originalPostUrl: 'https://instagram.com/p/123',
  accountName: 'FestOrganizer', accountHref: '/instagram/festorganizer', accountUsername: 'festorganizer', accountPlatform: 'instagram', accountId: '123',
  isSubscribedToAccount: false, onSubscribeToAccount: vi.fn(),
};

const listEvents = [
  { id: '1', slug: 'summer-fest', eventName: 'Summer Fest', imageUrl: 'http://example.com/summer.jpg', location: 'Central Park', categories: ['MUSIC'], types: ['FESTIVAL'],
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-08-16T18:00:00Z', ticketPrice: 50 }] },
  { id: '2', slug: 'winter-fest', eventName: 'Winter Fest', schedules: [{ isMainSchedule: false, eventStartDate: '2026-12-15T18:00:00Z', ticketPrice: 20 }] },
];

const locationProps = {
  isAuthenticated: true, isLoadingLocations: false, locationsError: false, savedLocations: [{ id: 'loc-1', name: 'Home', radiusKm: 10 }],
  selectedValue: 'loc-1', radiusKm: 5, isCapturingCurrentLocation: false, currentLocationError: null, onSelectLocation: vi.fn(), onRadiusChange: vi.fn(),
  labels: {
    filterLabel: 'Nearby', offOptionLabel: 'All locations', currentLocationOptionLabel: 'Current location', radiusLabel: 'Radius',
    radiusUnit: (n: number) => `${n} km`, detectingLocationLabel: 'Detecting your location...', permissionDeniedLabel: 'Location access denied.',
    unavailableLabel: 'Could not detect your location.', locationsErrorLabel: 'Could not load your saved locations.', noSavedLocationsHint: 'Save a location first.',
  },
};

describe('WCAG automated ratchet', () => {
  afterEach(cleanup);

  describe('navbar', () => {
    it('signed out', async () => {
      const { container } = render(<AppShell isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
      await expectNoViolations(container);
    });
    it('on /scout: Scout is the current page (Story 16.12)', async () => {
      const { container } = render(<AppShell isAuthenticated={false} currentPath="/scout" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
      for (const link of screen.getAllByRole('link', { name: 'Scout' })) expect(link).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('link', { name: 'Feed' })).toBeNull();
      await expectNoViolations(container);
    });
    it('signed out with the menu open: log in, language and the legal pages', async () => {
      render(
        <AppShell
          isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}
          userMenuLabels={{ language: 'Language', terms: 'Terms of Service', privacy: 'Privacy Policy', close: 'Close' }}
          languageOptions={[{ code: 'en', label: 'English' }, { code: 'id', label: 'Bahasa Indonesia' }]} currentLanguage="id"
        >
          <h1>Page</h1>
        </AppShell>,
      );
      fireEvent.click(screen.getAllByRole('button', { name: 'Menu' })[0]);
      await expectNoViolations(document.body);
    });
    it('signed in with the profile menu open and pending moderator items', async () => {
      render(<AppShell isAuthenticated displayName="Shulha" avatarUrl="https://example.com/a.png" currentPath="/" renderLink={TestLink} labels={navLabels} moderatorPendingItemCount={3}><h1>Page</h1></AppShell>);
      fireEvent.click(screen.getAllByRole('button', { name: /Shulha/ })[0]);
      await expectNoViolations(document.body);
    });
  });

  describe('navbar profile trigger, label in name (Story 12.4a CI finding)', () => {
    it('the avatar count is not DOM text, so the visible text is the name and the spoken name carries the count (WCAG 2.5.3)', () => {
      // The browser rule is axe label-content-name-mismatch (apps/web/e2e/a11y.spec.ts); jsdom cannot compute it, so pin the cause.
      render(<AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels} moderatorPendingItemCount={3} moderatorPendingLabel="3 moderator items waiting"><h1>Page</h1></AppShell>);
      const triggers = screen.getAllByRole('button', { name: /^Shulha, 3 moderator items waiting$/ });
      expect(triggers.length).toBeGreaterThan(0);
      for (const trigger of triggers) {
        expect(trigger.textContent).not.toMatch(/\d/);
        expect(trigger.querySelector('[data-count="3"]')).toHaveAttribute('aria-hidden', 'true');
      }
    });
  });

  describe('navbar with the bottom-bar slot claimed (Story 12.5b)', () => {
    const filler = (
      <BottomBarSlot>
        <div role="region" aria-label="Fixture actions"><button type="button">First action</button><button type="button">Second action</button></div>
      </BottomBarSlot>
    );
    it('signed out, claimed with a fixture filler', async () => {
      const { container } = render(<AppShell isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}><h1>Page</h1>{filler}</AppShell>);
      expect(screen.getByRole('region', { name: 'Fixture actions' })).toBeInTheDocument();
      await expectNoViolations(container);
    });
    it('signed in with pending moderator items, claimed (the rail is present from md)', async () => {
      const { container } = render(<AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels} moderatorPendingItemCount={3}><h1>Page</h1>{filler}</AppShell>);
      await expectNoViolations(container);
    });
  });

  describe('event list', () => {
    const base = { eventName: 'Summer Music Festival', startDate: new Date('2026-08-15T18:00:00Z') };
    it('card: poster, favorited, link, badges', async () => {
      const { container } = render(<EventCard {...base} prominentPoster imageUrl="https://example.com/p.jpg" isFavorited favoriteCount={4} onFavoriteToggle={vi.fn()} href="/en/events/summer" categories={['MUSIC']} types={['FESTIVAL']} locationName="Navy Pier" />);
      await expectNoViolations(container);
    });
    it('card: the dummy-date label state (label on the mono line, Upcoming pill, link, favorite, distance)', async () => {
      const flagged = { dummyDate: { stage: 'registration', day: '2999-11-06', lastDay: '2999-11-06' }, labels: { dummyDateLabel: (stage: string, date: string) => `${stage}: Reg. by ${date}` } };
      // 3 days out (a window of days): without the override the normal pill names the weekday, so "Upcoming" proves the override.
      const start = new Date(Date.now() + 3 * 86_400_000);
      const weekday = start.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      const { container } = render(<EventCard {...base} {...flagged} startDate={start.toISOString().slice(0, 10)} timezone="UTC" locale="en-US" distanceKm={2.4} prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={vi.fn()} href="/en/events/summer" locationName="Navy Pier" />);
      expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('registration: Reg. by Nov 6');
      const pill = container.querySelector('[data-event-card-status-badge]');
      expect(pill).toHaveTextContent(/^Upcoming$/);
      expect(pill).not.toHaveTextContent(weekday);
      await expectNoViolations(container);
    });
    it('card: the month-date state (month and text marker, "This month" pill, full sentence for readers, link, favorite, distance) (Story 11.33 part B)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2999-05-10T05:00:00Z'));
      try {
        const { container } = render(<EventCard {...base} startDate="2999-05-01" endDate="2999-05-31" timezone="UTC" locale="en-US" monthDate={{ stage: 'event', month: '2999-05-01', lastDay: '2999-05-31' }} labels={{ monthDateLabel: (_stage, m) => `${m} · date TBC`, monthDateSentence: (m) => `The exact date has not been announced; planned for ${m}.`, statusThisMonth: 'This month' }} distanceKm={2.4} prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={vi.fn()} href="/en/events/summer" locationName="Navy Pier" />);
        expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('May 2999 · date TBC');
        expect(container.querySelector('[data-event-card-status-badge]')).toHaveTextContent(/^This month$/);
        await expectNoViolations(container);
      } finally {
        vi.useRealTimers();
      }
    });
    it('card: pending removal, loading, greyed out', async () => {
      for (const el of [<EventCard key="a" {...base} pendingRemoval onClick={vi.fn()} />, <EventCard key="b" {...base} loading />, <EventCard key="c" {...base} isGreyedOut onClick={vi.fn()} />]) {
        const { container, unmount } = render(el);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('favorite toggle exposes its state (aria-pressed) on the card', () => {
      render(<EventCard {...base} prominentPoster imageUrl="https://example.com/p.jpg" isFavorited onFavoriteToggle={vi.fn()} />);
      expect(screen.getByRole('button', { name: 'Toggle favorite' })).toHaveAttribute('aria-pressed', 'true');
    });
    it('card whose poster failed to load: the favorite control is not nested inside the card button', async () => {
      const { container } = render(<EventCard {...base} prominentPoster imageUrl="https://example.com/broken.jpg" onClick={vi.fn()} onFavoriteToggle={vi.fn()} />);
      // The poster image fails (then its fallback, if any): the card shows the large favorite control in its place.
      fireEvent.error(container.querySelector('img') as HTMLImageElement);
      expect(container.querySelector('img')).toBeNull();
      const favorite = screen.getByRole('button', { name: /^Toggle favorite/ });
      const cardButton = container.querySelector('article > button') as HTMLElement;
      expect(cardButton).not.toBeNull();
      expect(cardButton.contains(favorite)).toBe(false);
      await expectNoViolations(container);
    });
    it('compact card', async () => {
      const { container } = render(<EventCardCompact eventName="Summer Music Festival" isMainSchedule dateBoxMonth="AUG" dateBoxDay="15" dateBoxTillLabel="till" eventStartDate="2026-08-15" eventStartTime="18:00" locale="en-US" timezone="UTC" onClick={vi.fn()} favoriteToggleLabel="Toggle favorite" onFavoriteToggle={vi.fn()} isFavorited imageUrl="https://example.com/p.jpg" locationName="Navy Pier" />);
      await expectNoViolations(container);
    });
    it('list view: loading, error, empty, success', async () => {
      const common = { events: [] as never[], emptyState: <div>No events found</div>, getCardProps: () => ({}), sentinelRef: vi.fn(), isFetchingNextPage: false, loadingMoreLabel: 'Loading more...' };
      for (const el of [
        <EventListView key="l" {...common} status="loading" />,
        <EventListView key="e" {...common} status="error" errorMessage="Something went wrong!" errorDetail="Database timeout" />,
        <EventListView key="m" {...common} status="success" />,
        <EventListView key="s" {...common} status="success" events={listEvents as never} isFetchingNextPage />,
      ]) {
        const { container, unmount } = render(el);
        await expectNoViolations(container);
        unmount();
      }
    });
  });

  describe('filters and popups', () => {
    it('search bar, empty and with text', async () => {
      for (const query of ['', 'festival']) {
        const { container, unmount } = render(<SearchBar query={query} onChange={() => {}} onSubmit={() => {}} placeholder="Search..." clearLabel="Clear search" />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('time toggle (five radios) and calendar range filter (pressed buttons)', async () => {
      const toggleLabels = { anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time', caption: 'Time' };
      const { container } = render(
        <div>
          <TemporalFilterToggle value="TODAY" onChange={vi.fn()} labels={toggleLabels} todayISO="2027-01-02" />
          <CalendarRangeFilterToggle value={{ start: true, end: false }} onChange={vi.fn()} labels={{ groupLabel: 'Filter by date range', startsWeek: 'Starts this week', endsWeek: 'Ends this week', startsDay: 'Starts today', endsDay: 'Ends today' }} />
        </div>,
      );
      await expectNoViolations(container);
    });
    it('time toggle with the date input open: a chosen day, and the empty Date choice (light theme)', async () => {
      const toggleLabels = { anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time', caption: 'Time' };
      for (const value of ['2027-03-05', null] as const) {
        const { container, unmount } = render(<TemporalFilterToggle value={value} onChange={vi.fn()} labels={toggleLabels} todayISO="2027-01-02" />);
        if (value === null) fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
        await expectNoViolations(container);
        unmount();
      }
    });
    const dialogLabels = { ...locationProps.labels, caption: 'Location', title: 'Choose event location', allHint: 'Everywhere', currentHint: 'Uses your device position', reset: 'Reset location', close: 'Close' };
    const locationDialogProps = { ...locationProps, isAuthenticated: undefined, labels: undefined };
    it('location button and its popup (choices, radius slider, footer)', async () => {
      const { container } = render(<LocationFilterDialog {...locationDialogProps} labels={dialogLabels} />);
      await expectNoViolations(container);
      fireEvent.click(screen.getByRole('button', { name: 'Home · 5 km' }));
      expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
    describe('Scout location dialog (Story 16.7): every state', () => {
      const scoutProps = (over: Partial<ScoutLocationDialogProps> = {}): ScoutLocationDialogProps => ({
        open: true, onOpenChange: vi.fn(), value: null, onConfirm: vi.fn(), savedLocations: exampleSaved, savedLocationsStatus: 'ready',
        devicePositionStatus: 'ready', onRequestDevicePosition: vi.fn(), onRetrySavedLocations: vi.fn(),
        placePicker: <div><label htmlFor="scout-a11y-address">Address</label><input id="scout-a11y-address" type="text" /></div>,
        pickedPlace: null, labels: scoutLocationLabels, ...over,
      });
      const states: Array<[string, Partial<ScoutLocationDialogProps>]> = [
        ['ready', {}],
        ['device capturing', { value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'capturing' }],
        ['device denied', { value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'denied' }],
        ['device unavailable', { value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'unavailable' }],
        ['saved loading', { savedLocations: [], savedLocationsStatus: 'loading' }],
        ['saved error', { savedLocations: [], savedLocationsStatus: 'error' }],
        ['saved empty', { savedLocations: [] }],
        ['saved place unverified (list loading)', { savedLocations: [], savedLocationsStatus: 'loading', value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 3000 } }],
        ['saved place gone', { value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-gone', radiusMeters: 3000 } }],
        ['picked place', { value: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 }, radiusMeters: 3000 }, pickedPlace: { label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 } } }],
        ['picked place failed', { value: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 }, radiusMeters: 3000 }, pickedPlaceStatus: 'failed' }],
        ['disabled reason', { value: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 }, radiusMeters: 3000 }, pickedPlaceStatus: 'resolving' }],
      ];
      it.each(states)('%s', async (_name, over) => {
        render(<ScoutLocationDialog {...scoutProps(over)} />);
        expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
        await expectNoViolations(document.body);
      });
    });
    it('filter hub: accordions collapsed, category open with a chosen chip, type open, and with the location popup', async () => {
      render(
        <FilterHub
          labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', allCategoriesLabel: 'All', locationFilterLabels: locationProps.labels }}
          types={[{ value: 'festival', label: 'Festival' }, { value: 'concert', label: 'Concert' }]} categories={[{ value: 'MUSIC', label: 'Music' }, { value: 'ARTS_AND_CULTURE', label: 'Arts' }]}
          isAuthenticated isLoadingLocations={false} locationsError={false} savedLocations={[]} selectedValue="off" radiusKm={5}
          isCapturingCurrentLocation={false} currentLocationError={null} onSelectLocation={vi.fn()} onRadiusChange={vi.fn()}
        />,
      );
      await expectNoViolations(document.body);
      fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
      fireEvent.click(screen.getByRole('button', { name: 'Music' }));
      await expectNoViolations(document.body);
      fireEvent.click(screen.getByRole('button', { name: 'Types' }));
      await expectNoViolations(document.body);
      fireEvent.click(screen.getByRole('button', { name: 'All locations' }));
      await expectNoViolations(document.body);
    });
    it('filter hub: the AI button with its coming-soon popover open (Story 11.28)', async () => {
      render(
        <FilterHub
          labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', locationFilterLabels: locationProps.labels }}
          types={[{ value: 'festival', label: 'Festival' }]} categories={[{ value: 'MUSIC', label: 'Music' }]}
          isAuthenticated isLoadingLocations={false} locationsError={false} savedLocations={[]} selectedValue="off" radiusKm={5}
          isCapturingCurrentLocation={false} currentLocationError={null} onSelectLocation={vi.fn()} onRadiusChange={vi.fn()}
          showAITrigger onAITriggerClick={vi.fn()} aiComingSoon={{ message: "AI filters are coming soon.", closeLabel: "Close" }}
        />,
      );
      await expectNoViolations(document.body);
      fireEvent.click(screen.getByRole('button', { name: 'Filter with AI' }));
      expect(screen.getByRole('dialog', { name: 'Filter with AI' })).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
    it('AI filter overlay (dialog)', async () => {
      render(<AIFilterOverlay isOpen onClose={vi.fn()} onSubmit={vi.fn()} labels={{ title: 'Search with AI', description: 'Describe what you are looking for', placeholder: 'e.g. music festivals this weekend', submit: 'Apply Filter', cancel: 'Cancel', errorTitle: 'Error occurred' }} />);
      await expectNoViolations(document.body);
    });
  });

  describe('coming-soon popup (Story 16.5): every state', () => {
    const states: Array<[string, Parameters<typeof comingSoonProps>[0]]> = [
      ['off', {}],
      ['on', { interested: true }],
      ['loading', { interestStatus: 'loading' }],
      ['saving', { interestStatus: 'saving', interested: true }],
      ['error', { interestStatus: 'error' }],
      ['load error', { interestStatus: 'loadError' }],
      ['without the PRO badge', { showProBadge: false }],
    ];
    it.each(states)('%s', async (_name, over) => {
      render(<ComingSoonDialog {...comingSoonProps(over)} />);
      expect(screen.getByRole('dialog', { name: 'More filters are coming soon' })).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
  });

  describe('event detail', () => {
    it('minimal and full', async () => {
      for (const props of [
        { eventName: 'Test Event', location: 'Test Location', schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z' }], labels: detailLabels },
        detailFull,
        { ...detailFull, onAddToCalendar: vi.fn(), isSubscribedToAccount: true, endedNotice: 'This event has ended.' },
      ]) {
        const { container, unmount } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('the highlight callout with every kind of entry (Story 11.25, decision HA): axe is clean, icons are decorative', async () => {
      const kinds = ['TIERS', 'PROGRAMME', 'PRIZE', 'PERFORMERS', 'PROMO', 'FREE', 'PRICE_HOOK', 'INCLUSIONS', 'UNKNOWN'];
      const props = { ...detailFull, highlightEntries: kinds.map((kind) => ({ kind, text: `Entry ${kind}` })) };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      const region = screen.getByRole('region', { name: 'Highlights' });
      expect(within(region).getAllByRole('listitem')).toHaveLength(kinds.length);
      expect(region.querySelectorAll('svg:not([aria-hidden="true"])')).toHaveLength(0);
      await expectNoViolations(container);
    });
    it('the schedule calendar toggle with the visible word "Remind me" (rule A-11): no name/label mismatch, the word is in the name', async () => {
      const props = {
        ...detailFull,
        onAddToCalendar: vi.fn(),
        labels: { ...detailFull.labels, scheduleRemindLabel: 'Remind me' },
      };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      const toggles = within(container).queryAllByRole('button', { name: 'Remind me: Add to Calendar' });
      expect(toggles.length).toBeGreaterThan(0);
      await expectNoViolations(container);
    });
    it('the schedule rail with a month row (Story 11.33 part B): sentence instead of a date, badge in words, no calendar toggle for it', async () => {
      const props = {
        ...detailFull,
        onAddToCalendar: vi.fn(),
        labels: { ...detailFull.labels, scheduleRemindLabel: 'Remind me', scheduleStatusUpcoming: 'Upcoming', scheduleStatusMonthUpcoming: 'Upcoming', scheduleStatusThisMonth: 'This month', scheduleStatusMonthEnded: 'Ended', monthDateSentence: (m: string) => `The exact date has not been announced; planned for ${m}.` },
        schedules: [
          detailFull.schedules[0],
          { id: 'm1', title: 'Month plan', eventStartDate: '2999-05-01', eventEndDate: '2999-05-31', datePrecision: 'month', stage: 'event' },
        ],
      };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      expect(screen.getByText('The exact date has not been announced; planned for May 2999.')).toBeInTheDocument();
      expect(within(container).getAllByRole('button', { name: 'Remind me: Add to Calendar' })).toHaveLength(1);
      await expectNoViolations(container);
    });
    it('event links through /go/ (Story 12.4 part B): a label with its host, the host alone, and the generic text', async () => {
      const props = {
        ...detailFull,
        links: [
          { id: 'el_a', label: 'Tickets', host: 'tickets.example.test' },
          { id: 'el_b', label: null, host: 'rsvp.example.test' },
          { id: 'el_c', label: null, host: null },
        ],
      };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      expect(container.querySelectorAll('a[href^="/go/"]')).toHaveLength(3);
      await expectNoViolations(container);
    });
    it('page body (Story 11.25): highlight, the place chip as a map link, About, Information tiles, schedule badges and dummy sentence, Sources collapsed and expanded', async () => {
      const props = {
        ...detailFull,
        highlight: 'Free entry',
        highlightItems: ['Live band', 'Food stalls'],
        contactInfo: '+62 000 0000',
        links: [{ id: 'el_a', label: 'Tickets', host: 'tickets.example.test' }],
        hashtags: ['contoh'],
        publishedAt: '2026-08-01T10:00:00Z',
        now: new Date('2026-08-10T11:00:00Z'),
        viewerTimezone: 'UTC',
        schedules: [
          { id: 'r', title: 'Sign-up', eventStartDate: '2026-08-01', eventEndDate: '2026-08-05', stage: 'registration', displayIsDummy: true, displayStartDate: '2026-08-01', displayEndDate: '2026-08-05' },
          { id: 'e', title: 'The show', eventStartDate: '2026-08-10', eventEndDate: '2026-08-12', stage: 'event', isAddedToCalendar: true },
          { id: 'f', title: 'Finale', eventStartDate: '2026-09-10', stage: 'event' },
        ],
        onAddToCalendar: vi.fn(),
        labels: {
          ...detailLabels,
          stageLabels: { registration: 'Registration', event: 'Main event' },
          dummyDateSentence: (_stage: string, date: string) => `Registration until ${date}`,
        },
        sourcePosts: [
          { postId: 'p1', isPrimary: true, originalPostUrl: 'https://instagram.com/p/123', postedAt: '2026-08-01T10:00:00Z', account: { accountId: '123', username: 'festorganizer', displayName: 'FestOrganizer', platform: 'instagram' }, coauthors: [] },
          { postId: 'p2', isPrimary: false, originalPostUrl: 'https://instagram.com/p/456', account: { accountId: '9', username: 'lain' }, coauthors: [] },
        ],
      };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      expect(screen.getByRole('region', { name: 'Highlights' })).toBeInTheDocument();
      // Two place chips: the title block's and the schedule heading's.
      const placeLinks = screen.getAllByRole('link', { name: /^Test Location\. Opens Google Maps/ });
      expect(placeLinks).toHaveLength(2);
      for (const link of placeLinks) expect(link).toHaveAttribute('target', '_blank');
      expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
      expect(container).toHaveTextContent('Registration until August 5, 2026');
      await expectNoViolations(container);
      fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
      expect(screen.getByRole('button', { name: 'Hide poster' })).toHaveAttribute('aria-expanded', 'true');
      await expectNoViolations(container);
    });
    it('page body: co-author rows for a viewer who may not follow, with and without an account link', async () => {
      const coauthors = [
        { accountId: 'a1', platform: 'instagram', username: 'followed', displayName: 'Followed Co', accountHref: '/ig/followed', isSubscribed: true },
        { accountId: 'a2', platform: 'instagram', username: 'nolink', displayName: 'No Link Co', isSubscribed: true },
        { accountId: 'a3', platform: 'instagram', username: 'other', displayName: 'Other Co', accountHref: '/ig/other', isSubscribed: false },
      ];
      const { container } = render(<EventDetailView {...({ ...detailFull, coauthors, onUnsubscribeFromCoauthor: vi.fn() } as unknown as DetailProps)} />);
      expect(screen.getAllByTestId('subscribe-toggle')).toHaveLength(2);
      await expectNoViolations(container);
    });
    it('page body: account props passed (no organizer row) and an event with no optional block have no violations', async () => {
      for (const props of [
        { ...detailFull, isSubscribedToAccount: true, onUnsubscribeFromAccount: vi.fn() },
        { eventName: 'Test Event', location: '', schedules: [], labels: detailLabels },
      ]) {
        const { container, unmount } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('online-only schedule location is plain text with no nested interactive control', async () => {
      const props = { ...detailFull, schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', location: 'Zoom Meeting' }] };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      expect(container.querySelector('address a')).toBeNull();
      expect(container.querySelector('address')).toHaveTextContent('Location:Zoom Meeting');
      await expectNoViolations(container);
    });
    it('"Location not specified" placeholder: no violations and no location landmark (Story 11.19)', async () => {
      const props = { ...detailFull, location: 'Location not specified', schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z' }] };
      const { container } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
      expect(container.querySelector('address')).toBeNull();
      expect(container).not.toHaveTextContent('Location not specified');
      await expectNoViolations(container);
    });
    it('cards showing the localized "Location not specified" label have no violations (Story 11.19, AC 11a)', async () => {
      const { container } = render(
        <LocationNotSpecifiedLabelProvider label="Lokasi tidak disebutkan">
          <EventCard eventName="Fest" startDate={new Date('2026-08-15T18:00:00Z')} locationName="Location not specified" />
          <EventCardCompact eventName="Fest" isMainSchedule dateBoxMonth="AUG" dateBoxDay="15" dateBoxTillLabel="till" eventStartDate="2026-08-15" eventStartTime="18:00" locale="en-US" timezone="UTC" onClick={vi.fn()} favoriteToggleLabel="Toggle favorite" locationName="Location not specified" />
        </LocationNotSpecifiedLabelProvider>,
      );
      expect(container).toHaveTextContent('Lokasi tidak disebutkan');
      await expectNoViolations(container);
    });
    it('loading skeleton and error state', async () => {
      for (const props of [{ ...detailFull, loading: true }, { ...detailFull, error: true }]) {
        const { container, unmount } = render(<EventDetailView {...(props as unknown as DetailProps)} />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('add-to-calendar dialog opened from the panel', async () => {
      render(<EventWithCalendarControl {...({ ...detailFull, onAddToCalendar: vi.fn(), isAddedToCalendar: false } as unknown as DetailProps)} />);
      fireEvent.click(within(screen.getByRole('region', { name: 'Event actions' })).getByRole('button', { name: 'Add to Calendar' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
  });

  describe('More actions menu (Story 12.5, layout fix L8: the kebab in the top header row)', () => {
    const items = [{ label: 'Correct Data', onClick: vi.fn() }, { label: 'Report', onClick: vi.fn() }];
    it('closed and open, with the round trigger of the header row', async () => {
      render(<EventActionsMenu items={items} triggerLabel="More actions" triggerClassName="h-10 w-10 rounded-full border border-border bg-muted text-muted-foreground" />);
      await expectNoViolations(document.body);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      expect(screen.getByRole('menu')).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
    it('a single item', async () => {
      render(<EventActionsMenu items={[items[1]!]} triggerLabel="More actions" />);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      await expectNoViolations(document.body);
    });
  });

  describe('registration options sheet (Story 12.6)', () => {
    const base = { favorite: { isFavorited: false, count: 3, onToggle: vi.fn() }, onAddToCalendar: vi.fn(), onShare: vi.fn(), labels: panelLabels, onOpenRegistrationSheet: vi.fn() };
    it('the "Choose registration (N)" button on the bar, the side card and the footer, closed and expanded', async () => {
      for (const expanded of [false, true]) {
        for (const variant of ['bar', 'aside', 'footer'] as const) {
          const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={registerActions} registration={multiRegistration} registrationSheetExpanded={expanded} />);
          await expectNoViolations(container);
          unmount();
        }
      }
    });
    it('the open sheet with every row kind (plain, shortener, low-confidence, closed)', async () => {
      render(<RegistrationSheetHarness />);
      fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
      await screen.findByRole('dialog', { name: 'Choose registration' });
      await expectNoViolations(document.body);
    });
    it('each row kind on its own, and the loading state', async () => {
      for (const row of Object.values(sheetRows)) {
        const { unmount } = render(<RegistrationSheetHarness rows={[row]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
        await screen.findByRole('dialog');
        await expectNoViolations(document.body);
        unmount();
      }
      render(<RegistrationSheetHarness loading />);
      fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
      expect(await screen.findByRole('status', { name: 'Loading registration options' })).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
  });

  describe('event action panel: Register (Story 12.5a)', () => {
    const base = { favorite: { isFavorited: false, count: 3, onToggle: vi.fn() }, onAddToCalendar: vi.fn(), onShare: vi.fn(), labels: panelLabels };
    it('the bar, the side card and the footer: plain, caution and low-confidence layouts', async () => {
      for (const registration of Object.values(registrations)) {
        for (const variant of ['bar', 'aside', 'footer'] as const) {
          const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={registerActions} registration={registration} />);
          await expectNoViolations(container);
          unmount();
        }
      }
    });
    it('pending: the skeleton in the primary slot of the bar and the side card', async () => {
      for (const variant of ['bar', 'aside'] as const) {
        const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={actionsFor.upcoming} registrationPending />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('the registration chip in the badge row', async () => {
      const { container } = render(<EventTitleBlock eventName="Contoh Festival" place="Gedung Contoh" placeLabels={{ mapTrustLabel: 'Opens Google Maps', newTabLabel: 'opens in a new tab' }} categoriesAndTypesAriaLabel="Categories and types" registrationChip={{ label: 'Registration open' }} />);
      await expectNoViolations(container);
    });
  });

  describe('event action panel (Story 12.5)', () => {
    const base = { directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall', favorite: { isFavorited: false, count: 3, onToggle: vi.fn() }, onAddToCalendar: vi.fn(), onShare: vi.fn(), labels: panelLabels };
    it('every variant, live and upcoming', async () => {
      for (const actions of [actionsFor.live, actionsFor.upcoming]) {
        for (const variant of ['bar', 'aside', 'footer', 'row'] as const) {
          const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={actions} />);
          await expectNoViolations(container);
          unmount();
        }
      }
    });
    it('L3: the live bar with its status line, and the footer with the trust line inside the primary, have no axe violations', async () => {
      for (const variant of ['bar', 'footer'] as const) {
        const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={actionsFor.live} statusLine="Happening now · until 12 Dec" />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('F7: the visible count is not text in the favorite button, so its name matches its visible text (label in name, WCAG 2.5.3)', () => {
      // The browser rule is axe label-content-name-mismatch (apps/web/e2e/a11y.spec.ts); jsdom cannot compute it, so pin the cause.
      for (const variant of ['aside', 'footer', 'row'] as const) {
        const { unmount } = render(<EventActionPanel {...base} variant={variant} actions={actionsFor.live} />);
        const fav = screen.getByRole('button', { name: 'Favorite' });
        expect(fav.textContent).not.toMatch(/\d/);
        expect(fav.querySelector('[data-count]')).toHaveAttribute('aria-hidden', 'true');
        unmount();
      }
    });
    it('the floating header actions (Share and Favorite on phones) have no axe violations, pressed and with a count', async () => {
      for (const favorite of [{ isFavorited: false, count: 3, onToggle: vi.fn() }, { isFavorited: true, count: 0, onToggle: vi.fn() }, { isFavorited: false, onToggle: vi.fn() }]) {
        const { container, unmount } = render(<EventHeaderActions favorite={favorite} onShare={vi.fn()} labels={base.labels} buttonClassName="h-10 w-10 border-2 border-ink" />);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('ended aside and row, a pressed favorite, and the skeletons', async () => {
      for (const variant of ['aside', 'row'] as const) {
        const { container, unmount } = render(<EventActionPanel {...base} favorite={{ ...base.favorite, isFavorited: true }} variant={variant} actions={actionsFor.ended} />);
        await expectNoViolations(container);
        unmount();
      }
      for (const variant of ['bar', 'aside', 'footer'] as const) {
        const { container, unmount } = render(<EventActionPanelSkeleton variant={variant} label="Loading event actions" />);
        await expectNoViolations(container);
        unmount();
      }
    });
  });
});

describe('axe: destination caution mark (Story 12.3a part B)', () => {
  afterEach(cleanup);
  for (const kind of ['SHORTENER', 'LINK_HUB'] as const) {
    it(`${kind}: no violation alone and inside a link, and the icon is hidden from assistive technology`, async () => {
      const { container } = render(
        <a href="/go/opt-1">
          Register
          <DestinationCaution kind={kind} label="Opens another page via tickets.example.test" />
        </a>,
      );
      await expectNoViolations(container);
      expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      cleanup();
      const alone = render(<DestinationCaution kind={kind} label="Opens another page via tickets.example.test" />);
      await expectNoViolations(alone.container);
    });
  }
});

describe('contact the organizer (Story 12.10 part B): axe, every state', () => {
  afterEach(cleanup);
  it('idle, both option types, both locales', async () => {
    // The rows live in a modal sheet (a portal): the audit covers the whole document, not only the render container.
    const en = render(<ContactSectionHarness />);
    await screen.findByRole('dialog', { name: 'Contact the organizer' });
    await expectNoViolations(document.body);
    en.unmount();
    render(<ContactSectionHarness labels={contactLabelsId} messageLang="id" />);
    await screen.findByRole('dialog', { name: 'Hubungi penyelenggara' });
    await expectNoViolations(document.body);
  });
  it('closed: the "Contacts (N)" button with its dialog state', async () => {
    const { container } = render(<ContactSectionHarness open={false} />);
    await expectNoViolations(container);
  });
  it('idle on a coarse pointer', async () => {
    render(<ContactSectionHarness isCoarsePointer />);
    await expectNoViolations(document.body);
  });
  it.each([
    ['revealed on a fine pointer', false],
    ['revealed on a coarse pointer', true],
  ])('%s', async (_name, coarse) => {
    render(<ContactSectionHarness options={[phoneOption]} isCoarsePointer={coarse} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByText(FIXTURE_NUMBER);
    await expectNoViolations(document.body);
  });
  it.each([
    ['rate limited with a wait', { outcome: 'RATE_LIMITED', retryAfterSeconds: 30 }],
    ['rate limited, unknown wait', { outcome: 'RATE_LIMITED', retryAfterSeconds: null }],
    ['unavailable', { outcome: 'UNAVAILABLE' }],
    ['error with Try again', { outcome: 'ERROR' }],
  ] as const)('%s notice', async (_name, result) => {
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => result} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
    await waitFor(() => expect(document.body.querySelector('[role="status"]:not(:empty), [role="alert"]')).not.toBeNull());
    await expectNoViolations(document.body);
  });
  it('the open preview dialog, with and without the revealed number', async () => {
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await expectNoViolations(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show number' }));
    await within(dialog).findByText(FIXTURE_NUMBER);
    await expectNoViolations(dialog);
  });
});

describe('axe: the price section (Story 12.6 Part B)', () => {
  it('collapsed and expanded, with every kind of row, has no violations', async () => {
    const { container } = render(<EventTiersSection {...tiersSectionProps} />);
    await expectNoViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Show all prices (5)' }));
    await expectNoViolations(container);
  });
  it('the side card with the "from" line has no violations', async () => {
    const { container } = render(<EventActionPanel variant="aside" actions={registerActions} favorite={{ isFavorited: false, onToggle: vi.fn() }} onShare={vi.fn()} labels={panelLabels} fromPriceText="From Rp50.000" registration={registrations.plain} />);
    await expectNoViolations(container);
  });
});

const pullLabels = { pullStart: 'Keep pulling to refresh', pullArmed: 'Release to refresh', pullCancelHint: 'Slide up to cancel', building: 'Building your list…' };
const listOptions = <ListOptionsMenu items={[{ label: 'Refresh', onClick: () => undefined, brand: true }]} triggerLabel="List options" triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS} />;

describe('Discovery list options and pull indicator (Story 15.7)', () => {
  it('the title row with its actions slot (the plain three dots), closed and with the menu open', async () => {
    render(<DiscoveryTitleRow title="Discover Events" count={6} countLabel="6 events" summary="All events" actions={listOptions} />);
    await expectNoViolations(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'List options' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectNoViolations(document.body);
  });
  it('the title row without actions still has no violations', async () => {
    const { container } = render(<DiscoveryTitleRow title="Discover Events" summary="All events" />);
    await expectNoViolations(container);
  });
  it.each(['idle', 'pulling', 'armed', 'building'] as const)('the pull indicator in the %s state', async (phase) => {
    const { container } = render(<PullToRefreshIndicator phase={phase} progress={0.5} offsetPx={40} labels={pullLabels} />);
    await expectNoViolations(container);
  });
});

describe('Not interested: the card three dots and its menu item (Story 15.8)', () => {
  const card = (onNotInterested = vi.fn()) => (
    <EventCard eventName="Summer Music Festival" startDate="2999-08-15" prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={vi.fn()} href="/en/events/summer" categories={['MUSIC']} locationName="Navy Pier" onNotInterested={onNotInterested} />
  );
  it('the card with the three dots (a sibling of the link), closed and with the menu open', async () => {
    const { container } = render(card());
    await expectNoViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'More actions for this event' }));
    expect(screen.getByRole('menuitem', { name: 'Not interested' })).toBeInTheDocument();
    await expectNoViolations(document.body);
  });
});

describe('Scout filter editor (Story 16.8): axe, every state', () => {
  it.each(editorStates)('%s', async (_name, over) => {
    render(<ScoutFilterEditor {...editorProps(over)} />);
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument();
    await expectNoViolations(document.body);
  });
  it('ChoiceChips: multi (none, some chosen) and single', async () => {
    const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
    const { container } = render(
      <div>
        <ChoiceChips mode="multi" legend="Multi" options={options} value={[]} onChange={vi.fn()} />
        <ChoiceChips mode="multi" legend="Multi chosen" options={options} value={['b']} onChange={vi.fn()} />
        <ChoiceChips mode="single" legend="Single" options={options} value="a" onChange={vi.fn()} />
      </div>,
    );
    await expectNoViolations(container);
  });
});

describe('Scout filter row (Story 16.10): axe, every state', () => {
  it.each(rowStates)('%s', async (_name, over) => {
    const { container } = render(<ScoutFilterRow {...rowProps(over)} />);
    await expectNoViolations(container);
  });
  it('a list of rows with the word or between them', async () => {
    const { container } = render(
      <ul>
        <li><ScoutFilterRow {...rowProps()} /></li>
        <li><ScoutFilterRow {...rowProps({ number: 2, showOr: true, problem: 'Turn on your location to use this filter.' })} /></li>
        <li><ScoutFilterRow {...rowProps({ number: 3, showOr: true, variant: 'unreadable' })} /></li>
      </ul>,
    );
    await expectNoViolations(container);
  });
});
