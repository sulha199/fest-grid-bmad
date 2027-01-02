/// <reference types="@testing-library/jest-dom" />
/**
 * Second half of the automated WCAG 2.2 A/AA ratchet: the shared components the navbar, event list and event detail
 * reuse (weekly calendar, discovery panel, multi-select, banners, user menu variants, location link, embeds,
 * correction form). See `wcag-automated.test.tsx` and project-context.md "Accessibility" for scope and limits.
 */
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from 'vitest';
import { EventType, EventCategory } from '@festgrid/shared-types';
import type { ProposedEventCorrection } from '@festgrid/domain/events';
import { WeeklyCalendarView } from '../features/events/WeeklyCalendarView';
import { EventDiscoveryPanel } from '../features/events/EventDiscoveryPanel';
import { EventCardCalendarGridItem } from '../features/events/EventCardCalendarGridItem';
import { InstagramEmbed } from '../features/events/InstagramEmbed';
import { CorrectionForm } from '../features/events/CorrectionForm';
import { MultiSelect } from '../core/multi-select';
import { LocationLink } from '../core/LocationLink';
import { PwaInstallBanner } from '../core/PwaInstallBanner';
import { AmbientLocationBanner } from '../core/AmbientLocationBanner';
import { UserMenu } from '../core/app-shell/UserMenu';
import { AppShell } from '../core/app-shell/AppShell';
import { BottomBarSlot } from '../core/app-shell/bottom-bar-slot';
import { ReextractOptionList } from '../features/moderation/ReextractOptionList';
import { ScopedLocaleProvider } from '../hooks/useScopedLocale';
import { describeViolations, wcagViolations } from './axe-helper';
import { ContactSectionHarness, FIXTURE_NUMBER, phoneOption, whatsAppOption } from './registration-contact-support';
import { RevealedNumberBlock } from '../features/events/RevealedNumberBlock';
import { RetryCountdown } from '../core/retry-countdown';
import { AppHeader } from '../core/app-header';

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

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })),
  });
});
afterAll(() => vi.unstubAllGlobals());

const schedules = [
  { id: 'sched-1', eventSlug: 'music-fest', eventName: 'Main Stage Concert', isMainSchedule: true, eventStartDate: '2026-08-05', eventEndDate: '2026-08-05', eventStartTime: '18:00:00', eventEndTime: '21:00:00' },
  { id: 'sched-2', eventSlug: 'art-exhibition', eventName: 'Gallery Tour', isMainSchedule: false, eventStartDate: '2026-08-06', eventEndDate: '2026-08-06', eventStartTime: '10:00:00', eventEndTime: '12:00:00' },
  { id: 'sched-3', eventSlug: 'workshop', eventName: 'Tech Workshop', isMainSchedule: true, eventStartDate: '2026-08-05', eventEndDate: '2026-08-07', eventStartTime: '09:00:00', eventEndTime: '17:00:00' },
];
const getWeekRange = (date: Date) => {
  const start = new Date(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { start, end };
};
const calendarProps = { weekStart: '2026-08-05', schedules, getWeekRange, onToday: vi.fn(), onPrevWeek: vi.fn(), onNextWeek: vi.fn(), onScheduleClick: vi.fn(), status: 'success' as const };

const locationLabels = {
  filterLabel: 'Nearby', offOptionLabel: 'All locations', currentLocationOptionLabel: 'Current location', radiusLabel: 'Radius', radiusUnit: (n: number) => `${n} km`,
  detectingLocationLabel: 'Detecting...', permissionDeniedLabel: 'Denied', unavailableLabel: 'Unavailable', locationsErrorLabel: 'Error', noSavedLocationsHint: 'Hint',
};
const panelProps = {
  query: '', onSearchSubmit: vi.fn(), onSearchEnter: vi.fn(), searchPlaceholder: 'Search events...', searchClearLabel: 'Clear search',
  filterLabels: { typeLabel: 'All Types', categoryLabel: 'All Categories', clearLabel: 'Clear filters', locationFilterLabels: locationLabels },
  types: [{ value: 'MUSIC', label: 'Music' }, { value: 'ART', label: 'Art' }], categories: [{ value: 'CONCERT', label: 'Concert' }],
  onFilterChange: vi.fn(), isAuthenticated: true, isLoadingLocations: false, locationsError: false, savedLocations: [], selectedValue: 'off', radiusKm: 5,
  isCapturingCurrentLocation: false, currentLocationError: null, onSelectLocation: vi.fn(), onRadiusChange: vi.fn(),
  views: [
    { id: 'card', label: 'Card View', content: <div>Card View Content</div> },
    { id: 'calendar', label: 'Calendar View', content: <div>Calendar View Content</div> },
  ],
  temporalFilter: null, onTemporalFilterChange: vi.fn(), temporalFilterLabels: { anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time' },
};

const correctionLabels = {
  eventNameLabel: 'Event Name', typesLabel: 'Types', categoriesLabel: 'Categories', locationLabel: 'Location', organizerNameLabel: 'Organizer Name',
  contactInfoLabel: 'Contact Info', descriptionLabel: 'Description', scheduleStartDateLabel: 'Start Date', scheduleEndDateLabel: 'End Date',
  scheduleStartTimeLabel: 'Start Time', scheduleEndTimeLabel: 'End Time', scheduleTitleLabel: 'Schedule Title', schedulePerformersLabel: 'Performers',
  scheduleLocationLabel: 'Schedule Location', scheduleTicketPriceLabel: 'Ticket Price', submitButtonLabel: 'Submit', cancelButtonLabel: 'Cancel',
  unmatchedErrorFallbackLabel: 'Unmatched Errors Found', guardianPermissionCheckboxLabel: 'I confirm I have parent/guardian permission if this includes a minor',
  linksLabel: 'Links', addLinkButtonLabel: 'Add link', maxLinksReachedLabel: 'Maximum of 10 links reached', linkUrlLabel: (n: number) => `Link ${n} URL`,
  linkLabelLabel: (n: number) => `Link ${n} label (optional)`, removeLinkLabel: (n: number) => `Remove link ${n}`,
};
const initialValues: ProposedEventCorrection = {
  eventName: 'Initial Event', types: [EventType.FESTIVAL], categories: [EventCategory.MUSIC], location: 'Event Location', organizerName: 'Organizer',
  contactInfo: 'Contact', description: 'Description text',
  schedules: [{ id: 'sched-1', isMainSchedule: true, eventStartDate: '2026-08-11', eventEndDate: '2026-08-12', eventStartTime: '18:00', eventEndTime: '22:00', title: 'Main Stage', performers: ['Performer A', 'Performer B'], location: 'Main Location', ticketPrice: '$20' }],
};

const menuLink = ({ href, className, children, onClick }: { href: string; className?: string; children: React.ReactNode; onClick?: () => void }) => (
  <a href={href} className={className} onClick={onClick}>{children}</a>
);
const menuProps = {
  isOpen: true, onClose: vi.fn(), triggerRef: { current: document.createElement('button') }, avatarUrl: 'https://example.com/avatar.jpg', displayName: 'Ahmad Shulhan',
  onSignOut: vi.fn(), renderLink: menuLink,
  labels: { profile: 'Profile', locations: 'Locations', accountSettings: 'Account Settings', history: 'History', reports: 'Reports', moderatorItems: 'Moderator Items', feed: 'Feed', moderatorMark: 'Moderator', logout: 'Log Out', close: 'Close' },
};

describe('WCAG automated ratchet, shared components', () => {
  afterEach(cleanup);

  describe('app shell bottom-bar slot (Story 12.5b)', () => {
    const link = ({ href, children, className }: { href: string; className?: string; children: React.ReactNode }) => <a href={href} className={className}>{children}</a>;
    const navLabels = { discover: 'Discover', scout: 'Scout', favorites: 'Favorites', calendar: 'Calendar', login: 'Login', menu: 'Menu' };
    it('claimed, then released: axe is clean in both states and the claim leaves one Main landmark', async () => {
      const Page = ({ on }: { on: boolean }) => (
        <AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={link} labels={navLabels}>
          <h1>Page</h1>
          {on && <BottomBarSlot><div role="region" aria-label="Fixture actions"><button type="button">Act</button></div></BottomBarSlot>}
        </AppShell>
      );
      const { container, rerender } = render(<Page on />);
      expect(container.querySelectorAll('nav[aria-label="Main"]')).toHaveLength(1);
      await expectNoViolations(container);
      rerender(<Page on={false} />);
      expect(container.querySelectorAll('nav[aria-label="Main"]')).toHaveLength(1);
      await expectNoViolations(container);
    });
  });

  describe('weekly calendar (event list, calendar view)', () => {
    it('success: desktop grid and mobile day tabs', async () => {
      const { container } = render(<ScopedLocaleProvider locale="en-US"><WeeklyCalendarView {...calendarProps} /></ScopedLocaleProvider>);
      await expectNoViolations(container);
    });
    it('loading, error and empty', async () => {
      for (const props of [{ ...calendarProps, status: 'loading' as const }, { ...calendarProps, status: 'error' as const }, { ...calendarProps, schedules: [] }]) {
        const { container, unmount } = render(<ScopedLocaleProvider locale="en-US"><WeeklyCalendarView {...props} /></ScopedLocaleProvider>);
        await expectNoViolations(container);
        unmount();
      }
    });
    it('grid item with and without an image', async () => {
      const { container } = render(
        <div>
          <EventCardCalendarGridItem eventName="Summer Music Festival" location="Central Park" isMultiDay imageUrl="https://img.example/poster.jpg" />
          <EventCardCalendarGridItem eventName="Gallery Tour" location="Museum" isMultiDay={false} />
        </div>,
      );
      await expectNoViolations(container);
    });
  });

  describe('app header (every page)', () => {
    it('brand only, and with a bottom part', async () => {
      const { container } = render(
        <div>
          <AppHeader />
          <AppHeader testId="with-bottom"><div><button type="button">Back</button></div></AppHeader>
        </div>,
      );
      await expectNoViolations(container);
    });
  });

  describe('discovery panel (search, filters, view switcher)', () => {
    it('renders search, filters and the active view', async () => {
      const { container } = render(<EventDiscoveryPanel {...(panelProps as unknown as React.ComponentProps<typeof EventDiscoveryPanel>)} />);
      await expectNoViolations(container);
    });
    it('after switching view', async () => {
      const { container } = render(<EventDiscoveryPanel {...(panelProps as unknown as React.ComponentProps<typeof EventDiscoveryPanel>)} />);
      const switcher = screen.queryByRole('tab', { name: /Calendar View/ }) ?? screen.queryByRole('button', { name: /Calendar View/ });
      if (switcher) fireEvent.click(switcher);
      await expectNoViolations(container);
    });
  });

  describe('small shared controls', () => {
    it('multi-select with a selection', async () => {
      const { container } = render(<MultiSelect facetLabel="Categories" options={[{ value: 'music', label: 'Music' }, { value: 'tech', label: 'Technology' }]} selectedValues={['music']} onChange={vi.fn()} />);
      await expectNoViolations(container);
    });
    it('location link, with and without a search query', async () => {
      const { container } = render(<div><LocationLink name="Central Park" /><LocationLink name="Pasar Porosjayan" searchQuery="Pasar Porosjayan Gamping Sleman" /></div>);
      await expectNoViolations(container);
    });
    it('ambient banners (install and location)', async () => {
      const { container } = render(
        <div>
          <PwaInstallBanner labels={{ message: 'Install FestDaily for faster access.', installButtonLabel: 'Install', howToInstallButtonLabel: 'How to install', notNowButtonLabel: 'Not now', remindLaterButtonLabel: 'Remind me in 2 weeks' }} platform="android" onInstallClick={vi.fn()} onDismissPermanent={vi.fn()} onRemindLater={vi.fn()} />
          <AmbientLocationBanner labels={{ message: 'Enable your location to see nearby distances.', enableButtonLabel: 'Enable nearby distances', notNowButtonLabel: 'Not now', remindLaterButtonLabel: 'Remind me in 2 weeks' }} onEnableClick={vi.fn()} onDismissPermanent={vi.fn()} onRemindLater={vi.fn()} />
        </div>,
      );
      await expectNoViolations(container);
    });
    it('instagram embed states', async () => {
      for (const status of ['AVAILABLE', 'UNAVAILABLE', 'PENDING']) {
        const { container, unmount } = render(<InstagramEmbed {...({ status, html: "<blockquote class='instagram-media'>post</blockquote>", eventName: 'Test Event' } as unknown as React.ComponentProps<typeof InstagramEmbed>)} />);
        await expectNoViolations(container);
        unmount();
      }
    });
  });

  describe('user menu variants (navbar)', () => {
    it('regular user', async () => {
      render(<UserMenu {...(menuProps as unknown as React.ComponentProps<typeof UserMenu>)} />);
      // Story 15.3: the History entry is named "History" (not the raw key) and links to the page.
      expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute('href', '/history');
      // Account Settings is for moderators only.
      expect(screen.queryByText('Account Settings')).toBeNull();
      // Story 16.12: no Feed row for a user.
      expect(screen.queryByRole('link', { name: /^Feed/ })).toBeNull();
      await expectNoViolations(document.body);
    });
    it('moderator with pending items and a jobs badge', async () => {
      render(<UserMenu {...({ ...menuProps, role: 'moderator', moderatorPendingItemCount: 5, jobsBadgeCount: 2, jobsBadgeLabel: '2 jobs finished' } as unknown as React.ComponentProps<typeof UserMenu>)} />);
      expect(screen.getByText('Account Settings')).toBeInTheDocument();
      // Story 16.12: the Feed row with its visible mark, for a moderator only.
      expect(screen.getByRole('link', { name: 'Feed Moderator' })).toHaveAttribute('href', '/feed');
      await expectNoViolations(document.body);
    });
    it('signed out, with the analytics choice entry (FIND-261227-9k2)', async () => {
      const labels = { ...(menuProps as { labels: Record<string, string> }).labels, analyticsChoice: 'Analytics choice' };
      render(<UserMenu {...({ ...menuProps, labels, isAuthenticated: false, loginHref: '/login', onOpenAnalyticsChoice: vi.fn() } as unknown as React.ComponentProps<typeof UserMenu>)} />);
      expect(screen.getByRole('button', { name: 'Analytics choice' })).toBeInTheDocument();
      await expectNoViolations(document.body);
    });
  });

  describe('correction form (event detail popup)', () => {
    it('pre-filled form', async () => {
      const { container } = render(
        <CorrectionForm initialValues={initialValues} typeOptions={[{ value: EventType.FESTIVAL, label: 'Festival' }, { value: EventType.PERFORMANCE, label: 'Gig' }]} categoryOptions={[{ value: EventCategory.MUSIC, label: 'Music' }]} onSubmit={vi.fn()} onCancel={vi.fn()} labels={correctionLabels as never} />,
      );
      await expectNoViolations(container);
    });
  });

  describe('correction form, locked links (Story 12.4 part B)', () => {
    const renderForm = (extra: Record<string, unknown>) =>
      render(
        <CorrectionForm initialValues={initialValues} typeOptions={[{ value: EventType.FESTIVAL, label: 'Festival' }, { value: EventType.PERFORMANCE, label: 'Gig' }]} categoryOptions={[{ value: EventCategory.MUSIC, label: 'Music' }]} onSubmit={vi.fn()} onCancel={vi.fn()} labels={correctionLabels as never} {...extra} />,
      );
    it('the stored links are being read: the whole form disabled, links described by a status hint', async () => {
      const { container } = renderForm({ isFormDisabled: true, linksDisabled: true, linksDisabledHint: 'Loading current links…' });
      await expectNoViolations(container);
    });
    it('the read failed: only the links field disabled, with its hint', async () => {
      const { container } = renderForm({ linksDisabled: true, linksDisabledHint: "Current links couldn't be loaded. Your other changes will still be saved; links stay unchanged." });
      await expectNoViolations(container);
    });
  });

  describe('registration options list (moderator re-extract preview)', () => {
    const labels = { heading: 'Registration options found', host: (h: string) => `to ${h}`, lowConfidence: 'Low confidence' };
    it('a full row, a type-only row and a low-confidence row', async () => {
      const { container } = render(
        <ReextractOptionList
          labels={labels}
          options={[
            { typeLabel: 'Link', label: 'Register now', host: 'tickets.example.test', maskedPhone: null, lowConfidence: false },
            { typeLabel: 'File', label: null, host: null, maskedPhone: null, lowConfidence: false },
            { typeLabel: 'WhatsApp', label: null, host: null, maskedPhone: '+62 8** **** 12', lowConfidence: true },
          ]}
        />,
      );
      await expectNoViolations(container);
    });
  });

  // Story 12.10 part B (B7.2, review patch): states and shared pieces the first suite did not cover.
  describe('contact the organizer: more states and shared pieces (Story 12.10 part B)', () => {
    it('a WhatsApp option without a message (plain reveal) and the section left after UNAVAILABLE took the last tile', async () => {
      const first = render(<ContactSectionHarness options={[{ ...whatsAppOption, whatsAppMessage: null }]} />);
      await expectNoViolations(first.container);
      first.unmount();
      const Harness = () => {
        const [options, setOptions] = React.useState([phoneOption]);
        return <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} onUnavailable={() => setOptions([])} />;
      };
      const { container } = render(<Harness />);
      fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
      await screen.findByText('This contact is no longer available.');
      await expectNoViolations(container);
    });

    it('the revealed block as the call page shows it (Call always, no Hide), valid and invalid number', async () => {
      const labels = {
        phoneNumberLabel: 'Phone number', copyNumber: 'Copy number', copied: 'Number copied', copyFailed: 'Could not copy.', callAction: 'Call', hideNumber: 'Hide number', invalidNumber: 'Could not load the number. Try again.',
      };
      const valid = render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer={false} alwaysShowCall labels={labels} />);
      await expectNoViolations(valid.container);
      valid.unmount();
      const invalid = render(<RevealedNumberBlock phoneE164="not a number" isCoarsePointer={false} labels={labels} />);
      await expectNoViolations(invalid.container);
    });

    it('the rate-limited countdown: with a wait, with an unknown wait and at zero', async () => {
      const labels = { countdownLabel: 'Try again in', unknownWait: 'Please try again in a while.', ready: 'You can try again now.', oneMinuteLeft: 'One minute left.', tryAgain: 'Try again' };
      for (const seconds of [90, null, 0]) {
        const { container, unmount } = render(<RetryCountdown seconds={seconds} formatTime={(s) => `${s} seconds`} labels={labels} onTryAgain={() => undefined} />);
        await expectNoViolations(container);
        unmount();
      }
    });
  });
});
