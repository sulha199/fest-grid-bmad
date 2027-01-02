/// <reference types="@testing-library/jest-dom" />
/**
 * Automated screen-reader checks with the Guidepup virtual screen reader: it walks the accessibility tree the way a
 * screen reader's virtual cursor does (roles, names, states, levels) and records what would be spoken. This catches what
 * axe cannot: a decorative icon announced as "graphics-document", a toggle spoken without its state, a dialog with no
 * name, a heading at the wrong level. It is a simulation, not NVDA, JAWS or VoiceOver: the manual screen-reader pass in
 * project-context.md "Accessibility" is still required before any conformance statement.
 */
import React from 'react';
import { DiscoveryTitleRow } from '../features/events/DiscoveryTitleRow';
import { PullToRefreshIndicator } from '../features/events/PullToRefreshIndicator';
import { EventActionsMenu as ListOptionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS } from '../features/events/EventActionsMenu';
import { comingSoonProps } from './coming-soon-support';
import { ComingSoonDialog } from '../core/coming-soon-dialog';
import { ContactSectionHarness, contactLabelsEn, contactLabelsId, phoneOption, whatsAppOption, FIXTURE_NUMBER } from './registration-contact-support';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { AppShell } from '../core/app-shell/AppShell';
import { BottomBarSlot } from '../core/app-shell/bottom-bar-slot';
import { EventCard } from '../features/events/EventCard';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel } from '../features/events/EventActionPanel';
import { EventTitleBlock } from '../features/events/EventTitleBlock';
import { EventHeaderActions } from '../features/events/EventHeaderActions';
import { EventActionsMenu } from '../features/events/EventActionsMenu';
import { DestinationCaution } from '../features/events/DestinationCaution';
import { EventWithCalendarControl, panelLabels, actionsFor, registerActions, registrations, multiRegistration, RegistrationSheetHarness, tiersSectionProps } from './event-action-support';
import { EventTiersSection } from '../features/events/EventTiersSection';
import { EventDetailSkeleton } from '../features/events/EventDetailSkeleton';
import { TemporalFilterToggle } from '../features/events/TemporalFilterToggle';
import { CalendarRangeFilterToggle } from '../features/events/CalendarRangeFilterToggle';
import { SearchBar } from '../features/events/SearchBar';
import { ReextractOptionList } from '../features/moderation/ReextractOptionList';
import { CorrectionForm } from '../features/events/CorrectionForm';
import { FilterHub } from '../features/events/FilterHub';
import { ScoutLocationDialog } from '../features/scout/ScoutLocationDialog';
import { scoutLocationLabels, exampleSaved } from '../features/scout/test-labels';
import { ScoutFilterEditor } from '../features/scout/ScoutFilterEditor';
import { ScoutFilterRow } from '../features/scout/ScoutFilterRow';
import { editorProps, emptyParts, rowProps } from './scout-editor-support';
import { scoutBellProps } from '../features/scout/test-labels';
import { bodyTestLabels } from '../features/events/test-body-labels';
import { AppHeader } from '../core/app-header';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

vi.mock('nuqs', async () => {
  const ReactMock = await vi.importActual<typeof import('react')>('react');
  return {
    useQueryState: (_key: string, options?: { defaultValue?: unknown }) => ReactMock.useState(options?.defaultValue ?? ''),
    parseAsString: { withDefault: (val: unknown) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: unknown) => ({ defaultValue: val }) }),
  };
});

/** Everything the virtual cursor speaks while it walks `container` from start to end. */
async function spoken(container: HTMLElement, steps = 80): Promise<string[]> {
  await virtual.start({ container });
  for (let i = 0; i < steps; i++) {
    const before = (await virtual.lastSpokenPhrase()) as string;
    await virtual.next();
    if ((await virtual.lastSpokenPhrase()) === before && i > 0) break;
  }
  const log = (await virtual.spokenPhraseLog()) as string[];
  await virtual.stop();
  return log;
}
const has = (log: string[], text: string) => log.some((p) => p === text || p.includes(text));

function TestLink({ href, children, className, ...rest }: { href: string; className?: string; children: React.ReactNode }) {
  return <a href={href} className={className} {...rest}>{children}</a>;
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
const detailProps = {
  eventName: 'Test Event', location: 'Test Location', description: 'A great event description.', labels: detailLabels,
  schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', title: 'Morning Session' }],
  onAddToCalendar: vi.fn(), isAddedToCalendar: false,
} as unknown as DetailProps;

describe('screen reader: navbar', () => {
  it('announces the navigation landmark, each destination once by name, and the current page', async () => {
    const { container } = render(<AppShell isAuthenticated={false} currentPath="/scout" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
    const log = await spoken(container);
    expect(has(log, 'navigation, Main')).toBe(true);
    expect(has(log, 'link, Scout, current page')).toBe(true);
    for (const name of ['Discover', 'Favorites', 'Calendar']) expect(has(log, `link, ${name}`)).toBe(true);
    expect(log.some((p) => p.startsWith('button, Menu') && p.includes('not expanded'))).toBe(true);
    // A decorative icon must not be spoken as an unnamed graphic (NavRailItem hides it).
    expect(log.filter((p) => p.includes('graphics-document'))).toEqual([]);
  });

  it('announces the profile trigger as a button with its expanded state', async () => {
    const { container } = render(<AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
    const log = await spoken(container);
    expect(log.some((p) => p.startsWith('button, Shulha') && p.includes('not expanded'))).toBe(true);
  });
});

describe('screen reader: signed-in menu, History entry (Story 15.3)', () => {
  it('speaks the History entry as a link named History, not the raw key', async () => {
    render(
      <AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}
        userMenuLabels={{ archive: 'Archive', history: 'History', widgets: 'Widgets', close: 'Close' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Shulha' })[0]);
    const log = await spoken(screen.getByTestId('user-menu'), 60);
    expect(has(log, 'link, History')).toBe(true);
    expect(has(log, 'link, history')).toBe(false);
  });
});

describe('screen reader: signed-in menu, Feed entry (Story 16.12)', () => {
  const openMenu = async (role: string) => {
    render(
      <AppShell isAuthenticated role={role} displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}
        userMenuLabels={{ archive: 'Archive', feed: 'Feed', moderatorMark: 'Moderator', moderatorItems: 'Moderator Items', close: 'Close' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Shulha' })[0]);
    return spoken(screen.getByTestId('user-menu'), 150);
  };

  it('speaks the Feed to a moderator as one link whose name carries the mark', async () => {
    const log = await openMenu('moderator');
    expect(has(log, 'link, Feed Moderator')).toBe(true);
    expect(has(log, 'link, feed')).toBe(false);
  });

  it('speaks no Feed link to a user', async () => {
    const log = await openMenu('user');
    expect(log.some((p) => p.startsWith('link, Feed'))).toBe(false);
  });
});

describe('screen reader: signed-out menu', () => {
  it('speaks Log in, the language group with the current language pressed, and the legal pages', async () => {
    render(
      <AppShell
        isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}
        userMenuLabels={{ language: 'Language', terms: 'Terms of Service', privacy: 'Privacy Policy', close: 'Close' }}
        languageOptions={[{ code: 'en', label: 'English' }, { code: 'id', label: 'Bahasa Indonesia' }]} currentLanguage="en"
      >
        <h1>Page</h1>
      </AppShell>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Menu' })[0]);
    const log = await spoken(screen.getByTestId('user-menu'), 60);
    expect(has(log, 'link, Login')).toBe(true);
    expect(has(log, 'group, Language')).toBe(true);
    expect(has(log, 'button, English, pressed')).toBe(true);
    expect(has(log, 'button, Bahasa Indonesia, not pressed')).toBe(true);
    expect(has(log, 'link, Terms of Service')).toBe(true);
    expect(has(log, 'link, Privacy Policy')).toBe(true);
    expect(log.filter((p) => p.includes('graphics-document'))).toEqual([]);
  });
});

describe('screen reader: bottom-bar slot (Story 12.5b)', () => {
  const Page = ({ on }: { on: boolean }) => (
    <AppShell isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}>
      <h1>Page</h1>
      {on && <BottomBarSlot><div role="region" aria-label="Fixture actions"><button type="button">Act now</button></div></BottomBarSlot>}
    </AppShell>
  );

  it('claimed: the filler region is named, one Main landmark, no unnamed graphic', async () => {
    const { container } = render(<Page on />);
    const log = await spoken(container);
    expect(has(log, 'region, Fixture actions')).toBe(true);
    expect(has(log, 'button, Act now')).toBe(true);
    // jsdom has no CSS, so max-lg:hidden does not remove the nav here: the DOM holds exactly one and says it is hidden below lg.
    expect(container.querySelectorAll('nav[aria-label="Main"]')).toHaveLength(1);
    expect(container.querySelector('nav[aria-label="Main"]')?.className).toContain('max-lg:hidden');
    expect(log.filter((p) => p.includes('graphics-document'))).toEqual([]);
  });

  it('released: exactly one Main landmark and every destination is spoken', async () => {
    const { container } = render(<Page on={false} />);
    const log = await spoken(container);
    expect(container.querySelectorAll('nav[aria-label="Main"]')).toHaveLength(1);
    expect(has(log, 'navigation, Main')).toBe(true);
    for (const name of ['Discover', 'Scout', 'Favorites', 'Calendar']) expect(has(log, `link, ${name}`)).toBe(true);
    expect(has(log, 'button, Menu')).toBe(true);
  });
});

describe('screen reader: pending moderator items', () => {
  const props = { isAuthenticated: true, displayName: 'Shulha', currentPath: '/', renderLink: TestLink, labels: navLabels, moderatorPendingItemCount: 3, moderatorPendingLabel: '3 moderator items waiting' };
  it('the closed profile trigger speaks the pending count, and its name starts with the visible name', async () => {
    const { container } = render(<AppShell {...props}><h1>Page</h1></AppShell>);
    const log = await spoken(container);
    expect(log.some((p) => p.startsWith('button, Shulha, 3 moderator items waiting'))).toBe(true);
  });
  it('without a pending count the name is just the visible name', async () => {
    const { container } = render(<AppShell {...props} moderatorPendingItemCount={0}><h1>Page</h1></AppShell>);
    const log = await spoken(container);
    expect(log.some((p) => p.startsWith('button, Shulha') && p.includes('moderator'))).toBe(false);
  });
});

describe('screen reader: event list', () => {
  it('card: a pressed favorite toggle, a level-3 heading, and the link name that reaches the event', async () => {
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate={new Date('2026-08-15T18:00:00Z')} prominentPoster imageUrl="https://example.com/p.jpg" isFavorited favoriteCount={4} onFavoriteToggle={vi.fn()} href="/en/events/summer" locationName="Navy Pier" />);
    const log = await spoken(container);
    // The visible count (4) is part of the name (WCAG 2.5.3, label in name).
    expect(has(log, 'button, Toggle favorite 4, pressed')).toBe(true);
    expect(has(log, 'heading, Summer Music Festival, level 3')).toBe(true);
    const link = log.find((p) => p.startsWith('link,')) as string;
    expect(link).toContain('Summer Music Festival');
    // The poster is decorative (its alt was the title), so the title is spoken once, not twice.
    expect(link.split('Summer Music Festival').length - 1).toBe(1);
  });

  it('card: a poster with its own description keeps it', async () => {
    const { container } = render(<EventCard eventName="Summer Music Festival" imageAlt="Crowd at the main stage" startDate={new Date('2026-08-15T18:00:00Z')} prominentPoster imageUrl="https://example.com/p.jpg" href="/en/events/summer" />);
    const log = await spoken(container);
    expect(has(log, 'image, Crowd at the main stage')).toBe(true);
  });

  it('card: an unpressed favorite toggle says so', async () => {
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate={new Date('2026-08-15T18:00:00Z')} prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={vi.fn()} href="/en/events/summer" />);
    const log = await spoken(container);
    expect(log.some((p) => p.startsWith('button, Toggle favorite') && p.includes('not pressed'))).toBe(true);
  });

  it('card: with the dummy-date label the reader hears the label and the distance, "Upcoming", and never the plain date', async () => {
    // A fixed clock (Time in Tests rule), the start 3 days out: without the override the pill reads "Tuesday" and the plain date "Dec 15".
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T05:00:00Z'));
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2026-12-15" locale="en-US" timezone="UTC" dummyDate={{ stage: 'registration', day: '2999-11-06', lastDay: '2999-11-06' }} labels={{ dummyDateLabel: (_stage, date) => `Reg. by ${date}` }} distanceKm={2.4} href="/en/events/summer" />);
    const log = await spoken(container);
    expect(log.some((p) => p.includes('Reg. by Nov 6') && p.includes('km'))).toBe(true);
    expect(log.some((p) => p.includes('Upcoming'))).toBe(true);
    expect(log.some((p) => p.includes('Tuesday'))).toBe(false);
    expect(log.some((p) => p.includes('Dec 15'))).toBe(false);
  });

  it('card: a month row is read as the full sentence and the distance, with "This month", and the short marker is hidden from the reader (Story 11.33 part B)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-10T05:00:00Z'));
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2999-05-01" endDate="2999-05-31" locale="en-US" timezone="UTC" monthDate={{ stage: 'event', month: '2999-05-01', lastDay: '2999-05-31' }} labels={{ monthDateLabel: (_stage, m) => `${m} · date TBC`, monthDateSentence: (m) => `The exact date has not been announced; planned for ${m}.`, statusThisMonth: 'This month' }} distanceKm={2.4} href="/en/events/summer" />);
    expect(container.querySelector('[data-event-card-meta] [aria-hidden="true"]')).toHaveTextContent('May 2999 · date TBC');
    const log = await spoken(container);
    expect(log.some((p) => p.includes('The exact date has not been announced; planned for May 2999.') && p.includes('km'))).toBe(true);
    expect(log.some((p) => p.includes('This month'))).toBe(true);
    expect(log.some((p) => p.includes('date TBC'))).toBe(false);
  });

  it('card: a registration-stage month row is spoken as the stage-less sentence, the visible stage word is hidden (Story 11.33 part B, round 2)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-10T05:00:00Z'));
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2999-05-01" endDate="2999-05-31" locale="en-US" timezone="UTC" monthDate={{ stage: 'registration', month: '2999-05-01', lastDay: '2999-05-31' }} labels={{ monthDateLabel: (_stage, m) => `Reg. ${m} · date TBC`, monthDateSentence: (m) => `The exact date has not been announced; planned for ${m}.`, statusThisMonth: 'This month' }} href="/en/events/summer" />);
    expect(container.querySelector('[data-event-card-meta] [aria-hidden="true"]')).toHaveTextContent('Reg. May 2999 · date TBC');
    const log = await spoken(container);
    expect(log.some((p) => p.includes('The exact date has not been announced; planned for May 2999.'))).toBe(true);
    expect(log.some((p) => p.includes('Reg.') || p.includes('date TBC'))).toBe(false);
  });

  it('schedule rail: a month row is spoken as the sentence and the "This month" badge, with no day and no calendar toggle for it (Story 11.33 part B review)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-12T05:00:00Z'));
    const props = {
      ...detailProps,
      onAddToCalendar: vi.fn(),
      labels: { ...detailLabels, scheduleRemindLabel: 'Remind me', scheduleStatusUpcoming: 'Upcoming', scheduleStatusMonthUpcoming: 'Upcoming', scheduleStatusThisMonth: 'This month', scheduleStatusMonthEnded: 'Ended', monthDateSentence: (m: string) => `The exact date has not been announced; planned for ${m}.` },
      schedules: [
        { id: 's1', eventStartDate: '2999-05-10T10:00:00Z', title: 'Morning Session', isAddedToCalendar: false },
        { id: 'm1', title: 'Month plan', eventStartDate: '2999-05-01', eventEndDate: '2999-05-31', datePrecision: 'month', stage: 'event' },
      ],
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 160);
    expect(log.some((p) => p.includes('The exact date has not been announced; planned for May 2999.'))).toBe(true);
    expect(log.some((p) => p.includes('This month'))).toBe(true);
    expect(log.some((p) => p.includes('Remind me: Add to Calendar'))).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' })).toHaveLength(1);
    expect(log.some((p) => p.includes('Month plan') && p.includes('May 1'))).toBe(false);
  });

  it('filters: the time toggle is a named radio group with the chosen chip checked and the others not', async () => {
    const { container } = render(<TemporalFilterToggle value="TODAY" onChange={vi.fn()} todayISO="2027-01-02" labels={{ anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time', caption: 'Time' }} />);
    const log = await spoken(container);
    expect(log.some((p) => p.includes('radiogroup') && p.includes('Filter events by time'))).toBe(true);
    expect(log.some((p) => p.includes('radio, Today') && p.includes('checked') && !p.includes('not checked'))).toBe(true);
    for (const name of ['Any', 'Tomorrow', 'Weekend', 'Date']) {
      expect(log.some((p) => p.includes(`radio, ${name}`) && p.includes('not checked')), name).toBe(true);
    }
    expect(log.some((p) => p.includes('Next 7 days'))).toBe(false);
    // the visible caption is decoration: the group already has its name
    expect(log.some((p) => p === 'Time')).toBe(false);
  });

  it('filters: a chosen day is spoken in the Date chip name and the date input has its label', async () => {
    const { container } = render(<TemporalFilterToggle value="2027-03-05" onChange={vi.fn()} todayISO="2027-01-02" labels={{ anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time' }} />);
    const log = await spoken(container);
    expect(log.some((p) => p.includes('radio, Date: ') && p.includes('checked') && !p.includes('not checked'))).toBe(true);
    expect(log.some((p) => p.includes('Pick a date'))).toBe(true);
  });

  it('filters: the date-range toggles are a named group of pressed or unpressed buttons', async () => {
    const { container } = render(<CalendarRangeFilterToggle value={{ start: true, end: false }} onChange={vi.fn()} labels={{ groupLabel: 'Filter by date range', startsWeek: 'Starts this week', endsWeek: 'Ends this week', startsDay: 'Starts today', endsDay: 'Ends today' }} />);
    const log = await spoken(container);
    expect(log.some((p) => p.includes('group') && p.includes('Filter by date range'))).toBe(true);
    expect(log.some((p) => p.startsWith('button, Starts this week') && p.includes('pressed') && !p.includes('not pressed'))).toBe(true);
    expect(log.some((p) => p.startsWith('button, Ends this week'))).toBe(true);
  });

  it('search bar: the field has a name and the clear button is announced', async () => {
    const { container } = render(<SearchBar query="festival" onChange={() => {}} onSubmit={() => {}} placeholder="Search..." clearLabel="Clear search" />);
    const log = await spoken(container);
    expect(log.some((p) => /search|textbox/i.test(p))).toBe(true);
    expect(has(log, 'button, Clear search')).toBe(true);
  });
});

describe('screen reader: event detail', () => {
  it('speaks the title as the level-1 heading and no More actions button inside the view (the heart moved to the action panel, Story 12.5; the kebab moved to the header row, L8)', async () => {
    const { container } = render(<EventDetailView {...detailProps} />);
    const log = await spoken(container, 120);
    expect(has(log, 'heading, Test Event, level 1')).toBe(true);
    expect(log.some((p) => p.includes('Favorite'))).toBe(false);
    expect(log.some((p) => p.includes('More actions'))).toBe(false);
  });

  it('event links (Story 12.4 part B) are spoken as links named label, host and "opens in a new tab", with no URL', async () => {
    const props = {
      ...detailProps,
      links: [
        { id: 'el_a', label: 'Tickets', host: 'tickets.example.test' },
        { id: 'el_b', label: null, host: 'rsvp.example.test' },
        { id: 'el_c', label: null, host: null },
      ],
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 160);
    const links = log.filter((p) => p.startsWith('link'));
    expect(links.some((p) => p.includes('Tickets') && p.includes('tickets.example.test') && p.includes('opens in a new tab'))).toBe(true);
    expect(links.some((p) => p.includes('rsvp.example.test') && p.includes('opens in a new tab'))).toBe(true);
    expect(links.some((p) => p.includes('Event link') && p.includes('opens in a new tab'))).toBe(true);
    expect(log.join(' | ')).not.toMatch(/https?:/);
  });

  it('page body (Story 11.25): the sections are spoken in order as named headings, the highlight as a region, the place as a map link, no Follow button, each name once', async () => {
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      highlight: 'Free entry',
      highlightItems: ['Live band'],
      accountId: '123', accountUsername: 'festorganizer', accountPlatform: 'instagram', accountName: 'FestOrganizer',
      onSubscribeToAccount: vi.fn(),
      contactInfo: '+62 000 0000',
      links: [{ id: 'el_a', label: 'Tickets', host: 'tickets.example.test' }],
      originalPostUrl: 'https://instagram.com/p/123',
      imageUrl: 'https://example.com/image.jpg',
      now: new Date('2026-08-01T00:00:00Z'),
      viewerTimezone: 'UTC',
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 400);
    const at = (needle: string) => log.findIndex((p) => p.includes(needle));
    const order = ['heading, Test Event, level 1', 'region, Highlights', 'heading, About this event', 'heading, Information and files', 'heading, Schedule and stages', 'heading, Sources'];
    for (const needle of order) expect(at(needle), needle).toBeGreaterThanOrEqual(0);
    for (let i = 1; i < order.length; i++) expect(at(order[i]), order[i]).toBeGreaterThan(at(order[i - 1]));
    // Owner 2026-12-23: the place is a link whose name starts with the visible text and says it opens Google Maps; the organizer row is gone.
    expect(log.some((p) => p.startsWith('link, Test Location') && p.includes('Opens Google Maps') && p.includes('opens in a new tab'))).toBe(true);
    expect(log.some((p) => p.includes('Follow'))).toBe(false);
    expect(log.some((p) => p.startsWith('button, View poster') && p.includes('not expanded'))).toBe(true);
    expect(log.some((p) => p.includes('Follow Follow'))).toBe(false);
    expect(log.filter((p) => p.includes('graphics-document'))).toEqual([]);
  });

  it('highlight callout (Story 11.25): every entry text is spoken once, in order, and no icon or kind is named', async () => {
    const kinds = ['PRIZE', 'PERFORMERS', 'FREE', 'UNKNOWN'];
    const props = { ...detailProps, onAddToCalendar: undefined, highlightEntries: kinds.map((kind) => ({ kind, text: `Entry ${kind}` })) } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 200);
    const at = kinds.map((k) => log.findIndex((p) => p.includes(`Entry ${k}`)));
    at.forEach((i, n) => expect(i, kinds[n]).toBeGreaterThanOrEqual(0));
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
    for (const k of kinds) expect([...new Set(log.filter((p) => p.includes(`Entry ${k}`)))]).toHaveLength(1);
    expect(log.some((p) => /graphics-document|trophy|sparkles/i.test(p))).toBe(false);
  });

  it('schedule calendar toggle (rule A-11): spoken as a button named "Remind me: Add to Calendar" with its pressed state', async () => {
    const props = {
      ...detailProps,
      labels: { ...detailLabels, scheduleRemindLabel: 'Remind me' },
      schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', title: 'Morning Session', isAddedToCalendar: true }],
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 200);
    const toggle = log.filter((p) => p.startsWith('button, Remind me: Add to Calendar'));
    expect([...new Set(toggle)]).toHaveLength(1);
    expect(toggle[0]).toContain('pressed');
    expect(toggle[0]).not.toContain('not pressed');
    expect(log.some((p) => p.startsWith('button, Add to Calendar'))).toBe(false);
  });

  it('category and type filter tiles (rule 7): a named list of buttons, each tile spoken once by its own name', async () => {
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      categories: [{ value: 'running', label: 'Running' }],
      types: [{ value: 'race', label: 'Race' }],
      onCategoryClick: vi.fn(),
      onTypeClick: vi.fn(),
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 200);
    expect(log.some((p) => p.startsWith(`list, ${detailLabels.categoriesAndTypesAriaLabel}`))).toBe(true);
    for (const name of ['Running', 'Race']) {
      expect([...new Set(log.filter((p) => p.startsWith(`button, ${name}`)))]).toHaveLength(1);
      expect(log.filter((p) => p.startsWith(`button, ${name}`) && p.includes('graphics'))).toEqual([]);
    }
  });

  it('page body: the schedule badge and stage are spoken as text', async () => {
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      accountId: '123', accountUsername: 'festorganizer', accountPlatform: 'instagram',
      isSubscribedToAccount: true, onUnsubscribeFromAccount: vi.fn(),
      schedules: [{ id: 's1', title: 'Sign-up', eventStartDate: '2026-08-01', eventEndDate: '2026-08-05', stage: 'registration' }, { id: 's2', title: 'Show', eventStartDate: '2026-09-01', stage: 'event' }, { id: 's3', title: 'Submit', eventStartDate: '2026-08-20', stage: 'submission' }],
      now: new Date('2026-08-10T00:00:00Z'),
      viewerTimezone: 'UTC',
      labels: { ...detailLabels, stageLabels: { registration: 'Registration', event: 'Main event' }, scheduleStatusEnded: 'Ended', scheduleStatusUpcoming: 'Upcoming' },
    } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const log = await spoken(container, 400);
    expect(log.some((p) => p.includes('Following'))).toBe(false);
    const text = log.join(' | ');
    for (const word of ['Ended', 'Registration', 'Upcoming', 'Main event']) expect(text).toContain(word);
  });

  it('an online-only location is spoken as "Location: Online" and not as a link', async () => {
    const props = { ...detailProps, schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', location: 'Online' }] } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    expect(container.querySelector('address')!.textContent).toBe('Location:Online');
    const log = await spoken(container, 120);
    expect(log.some((p) => p.includes('Online') && !p.startsWith('link'))).toBe(true);
    expect(log.some((p) => p.startsWith('link') && p.includes('Online'))).toBe(false);
  });

  it('the "Location not specified" placeholder is not spoken and has no location label (Story 11.19)', async () => {
    const props = { ...detailProps, location: 'Location not specified', schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z' }] } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    expect(container.querySelector('address')).toBeNull();
    const log = await spoken(container, 120);
    expect(log.some((p) => p.includes('Location not specified'))).toBe(false);
  });

  it('the loading skeleton is announced as a named status', async () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    const log = await spoken(container, 10);
    expect(log.some((p) => p.includes('status') && p.includes('Loading event details...'))).toBe(true);
  });

  it('the add-to-calendar dialog (opened from the panel) has a name', async () => {
    render(<EventWithCalendarControl {...detailProps} />);
    fireEvent.click(within(screen.getByRole('region', { name: 'Event actions' })).getByRole('button', { name: 'Add to Calendar' }));
    const log = await spoken(document.body, 200);
    expect(log.some((p) => p.startsWith('dialog') && p.includes('Select Schedules'))).toBe(true);
  });

  it('the kebab is spoken once as a button with a popup menu, and the open menu as a named menu of named items (layout fix L8)', async () => {
    const { container } = render(<EventActionsMenu items={[{ label: 'Correct Data', onClick: vi.fn() }, { label: 'Report', onClick: vi.fn() }]} triggerLabel="More actions" />);
    let log = await spoken(container, 20);
    expect([...new Set(log.filter((p) => p.includes('More actions')))]).toHaveLength(1); // the reader repeats its last stop, so compare distinct phrases
    expect(log.some((p) => p.startsWith('button, More actions') && p.includes('has popup menu'))).toBe(true);
    expect(log.some((p) => p.startsWith('graphics'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    log = await spoken(document.body, 80);
    expect(log.some((p) => p.startsWith('menu') && p.includes('More actions'))).toBe(true);
    expect(has(log, 'menuitem, Correct Data')).toBe(true);
    expect(has(log, 'menuitem, Report')).toBe(true);
    expect(has(log, 'menuitem, Add to Calendar')).toBe(false);
  });

  describe('registration options sheet (Story 12.6)', () => {
    it.each(['bar', 'aside'] as const)('the %s trigger is a collapsed popup button named by its text, never a link', async (variant) => {
      const { container } = render(<EventActionPanel onAddToCalendar={vi.fn()} onShare={vi.fn()} labels={panelLabels} favorite={{ isFavorited: false, onToggle: vi.fn() }} onOpenRegistrationSheet={vi.fn()} variant={variant} actions={registerActions} registration={multiRegistration} />);
      const log = await spoken(container, 40);
      expect(log.some((p) => p.startsWith('button, Choose registration (2)') && p.includes('has popup dialog') && p.includes('not expanded'))).toBe(true);
      expect(log.some((p) => p.startsWith('link, Register'))).toBe(false);
    });
    it('the open sheet speaks its title, the close button, each row\'s own link name, the closed text and the caution', async () => {
      render(<RegistrationSheetHarness />);
      fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Choose registration' });
      const log = await spoken(dialog, 120);
      expect(log.some((p) => p.includes('Choose registration'))).toBe(true);
      expect(log.some((p) => p.startsWith('button, Close'))).toBe(true);
      const links = log.filter((p) => p.startsWith('link, '));
      // The virtual cursor says a link once on entering it and once for its text, so compare the distinct names: one per row, all different.
      const distinctNames = new Set(links.filter((p) => /(Register|Open link anyway) /.test(p)));
      expect(distinctNames.size).toBe(4);
      expect(links.some((p) => p.startsWith('link, Register Early bird Opens daftar.contoh.id'))).toBe(true);
      expect(links.some((p) => p.startsWith('link, Open link anyway Late'))).toBe(true);
      expect(log.some((p) => p.includes('Registration closed'))).toBe(true);
      expect(log.some((p) => p.includes('Opens another page via bit.ly'))).toBe(true);
    });
    it('the "from" line is spoken once in the side card (after the button, inside the status block) and under the sheet title, and the bar never speaks it', async () => {
      const { container, unmount } = render(<RegistrationSheetHarness />);
      const sideLog = await spoken(container, 40);
      // The virtual cursor repeats a text phrase while it enters and leaves it, so "once" is the one distinct phrase on exactly one element.
      expect([...new Set(sideLog.filter((p) => p.includes('From Rp50.000')))]).toEqual(['From Rp50.000']);
      expect(container.querySelectorAll('[data-from-price]')).toHaveLength(1);
      expect(sideLog.findIndex((p) => p.includes('From Rp50.000'))).toBeGreaterThan(sideLog.findIndex((p) => p.startsWith('button, Choose registration (2)')));
      fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Choose registration' });
      const sheetLog = await spoken(dialog, 40);
      expect(sheetLog.some((p) => p.includes('From Rp50.000'))).toBe(true);
      unmount();
      const bar = render(<RegistrationSheetHarness variant="bar" />);
      const barLog = await spoken(bar.container, 40);
      expect(barLog.some((p) => p.includes('From Rp50.000'))).toBe(false);
    });
    it('the loading state is one status with a localized label and no links', async () => {
      render(<RegistrationSheetHarness loading />);
      fireEvent.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 40);
      expect(log.some((p) => p.includes('Loading registration options'))).toBe(true);
      expect(log.some((p) => p.startsWith('link, '))).toBe(false);
    });
  });

  describe('event action panel: Register (Story 12.5a)', () => {
    const base = { onAddToCalendar: vi.fn(), onShare: vi.fn(), labels: panelLabels, favorite: { isFavorited: false, onToggle: vi.fn() } };
    it('side card: the link name has the label, the host and "opens in a new tab", and the status lines follow it', async () => {
      const { container } = render(<EventActionPanel {...base} variant="aside" actions={registerActions} registration={registrations.plain} />);
      const log = await spoken(container, 80);
      const status = log.findIndex((p) => p.includes('Open until 11 Nov'));
      const link = log.findIndex((p) => p.startsWith('link, Register'));
      expect(link).toBeGreaterThan(-1);
      expect(status).toBeGreaterThan(link);
      expect(log.some((p) => p.startsWith('link, Register') && p.includes('Opens tickets.example') && p.includes('opens in a new tab'))).toBe(true);
      expect(log.some((p) => p.includes('alert') || p.includes('live'))).toBe(false);
    });
    it('bar: the low-confidence mark and post link are spoken before the Register link; the link names the host; no registration status', async () => {
      const { container } = render(<EventActionPanel {...base} variant="bar" actions={registerActions} registration={registrations.lowConfidence} />);
      const log = await spoken(container, 80);
      const mark = log.findIndex((p) => p.includes('Read from an image'));
      const link = log.findIndex((p) => p.startsWith('link, Register'));
      expect(mark).toBeGreaterThan(-1);
      expect(mark).toBeLessThan(link);
      expect(log[link]).toContain('Opens tickets.example');
      expect(has(log, 'Open until 11 Nov')).toBe(false);
    });
    it('a shortener: the caution text names the host; a low-confidence option: the mark text and the post link', async () => {
      const a = render(<EventActionPanel {...base} variant="aside" actions={registerActions} registration={registrations.caution} />);
      expect(has(await spoken(a.container, 80), 'Opens another page via short.example')).toBe(true);
      a.unmount();
      const b = render(<EventActionPanel {...base} variant="aside" actions={registerActions} registration={registrations.lowConfidence} />);
      const log = await spoken(b.container, 80);
      expect(has(log, 'Read from an image')).toBe(true);
      expect(has(log, 'link, View original post')).toBe(true);
    });
    it('the pending skeleton is a busy status with its label', async () => {
      const { container } = render(<EventActionPanel {...base} variant="bar" actions={actionsFor.upcoming} registrationPending />);
      const log = await spoken(container, 40);
      expect(has(log, 'Loading registration')).toBe(true);
    });
    it('the registration chip is plain text in the badge row', async () => {
      const { container } = render(<EventTitleBlock eventName="Contoh Festival" place="Gedung Contoh" placeLabels={{ mapTrustLabel: 'Opens Google Maps', newTabLabel: 'opens in a new tab' }} categoriesAndTypesAriaLabel="Categories and types" registrationChip={{ label: 'Registration open' }} />);
      const log = await spoken(container, 40);
      expect(has(log, 'Registration open')).toBe(true);
      expect(log.some((p) => p.startsWith('alert') || p.startsWith('status'))).toBe(false);
    });
  });

  describe('event action panel (Story 12.5)', () => {
    const base = { directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall', onAddToCalendar: vi.fn(), onShare: vi.fn(), labels: panelLabels };
    it('speaks the region, a fixed-name favorite with its state and the count once, calendar and share', async () => {
      const { container } = render(<EventActionPanel {...base} variant="footer" actions={actionsFor.live} favorite={{ isFavorited: true, count: 3, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      expect(log.some((p) => p.includes('region') && p.includes('Event actions'))).toBe(true);
      expect(log.some((p) => p.startsWith('link, Directions'))).toBe(true);
      // G2 option A: the link's name carries the label and the trust line (the line is inside the primary).
      expect(log.some((p) => p.startsWith('link, Directions') && p.includes('Opens Google Maps'))).toBe(true);
      const fav = [...new Set(log.filter((p) => p.startsWith('button, Favorite')))];
      expect(fav).toHaveLength(1);
      expect(fav[0]).toContain('pressed');
      expect(has(log, 'button, Calendar')).toBe(true);
      expect(has(log, 'button, Share')).toBe(true);
      expect(log.join(' | ')).not.toContain('graphics-document');
      // The count is a description, so it is spoken once, not inside the name.
      expect(fav[0].match(/3/g)).toHaveLength(1);
    });
    it('bar: speaks the region, the primary and Calendar; Favorite and Share are in the header', async () => {
      const { container } = render(<EventActionPanel {...base} variant="bar" actions={actionsFor.live} favorite={{ isFavorited: true, count: 3, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      expect(log.some((p) => p.startsWith('link, Directions'))).toBe(true);
      expect(has(log, 'button, Calendar')).toBe(true);
      expect(has(log, 'button, Favorite')).toBe(false);
      expect(has(log, 'button, Share')).toBe(false);
    });
    it('header actions: Favorite is spoken once, pressed, with the count as its description; then Share', async () => {
      const { container } = render(<EventHeaderActions favorite={{ isFavorited: true, count: 3, onToggle: vi.fn() }} onShare={vi.fn()} labels={panelLabels} buttonClassName="h-10 w-10" />);
      const log = await spoken(container, 40);
      const fav = [...new Set(log.filter((p) => p.startsWith('button, Favorite')))];
      expect(fav).toHaveLength(1);
      expect(fav[0]).toContain('pressed');
      expect(fav[0].match(/3/g)).toHaveLength(1);
      expect(has(log, 'button, Share')).toBe(true);
    });
    it('L3: the live status line is spoken once, before the Directions link', async () => {
      const { container } = render(<EventActionPanel {...base} variant="bar" actions={actionsFor.live} statusLine="Happening now · until 12 Dec" favorite={{ isFavorited: false, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      const at = log.findIndex((p) => p.includes('Happening now'));
      expect(at).toBeGreaterThan(-1);
      expect([...new Set(log.filter((p) => p.includes('Happening now')))]).toHaveLength(1);
      expect(at).toBeLessThan(log.findIndex((p) => p.startsWith('link, Directions')));
    });
    it.each(['aside', 'footer', 'row'] as const)('%s: the favorite is spoken once as "Favorite", pressed, with the count as its description (F7)', async (variant) => {
      const actions = variant === 'row' ? actionsFor.ended : actionsFor.live;
      const { container } = render(<EventActionPanel {...base} variant={variant} actions={actions} favorite={{ isFavorited: true, count: 3, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      const fav = [...new Set(log.filter((p) => p.startsWith('button, Favorite')))];
      expect(fav).toHaveLength(1);
      expect(fav[0]).toContain('pressed');
      expect(fav[0].match(/3/g)).toHaveLength(1);
      expect(log.join(' | ')).not.toContain('graphics-document');
    });
    it('L4: the footer\'s two-line Directions primary is spoken once, with "Opens Google Maps" in its name', async () => {
      const { container } = render(<EventActionPanel {...base} variant="footer" actions={actionsFor.live} favorite={{ isFavorited: false, count: 3, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      // One pass over the region (the virtual cursor wraps and repeats once it reaches the end).
      const pass = log.slice(0, log.findIndex((p) => p.startsWith('end of region')) + 1);
      const links = pass.filter((p) => p.startsWith('link, Directions'));
      expect(links).toHaveLength(1);
      expect(links[0]).toContain('Opens Google Maps');
      // The link is a single stop: one opening phrase, one closing phrase, and no second link around the trust line.
      expect(pass.filter((p) => p.startsWith('end of link'))).toHaveLength(1);
      expect(log.join(' | ')).not.toContain('graphics-document');
    });
    it.each(['footer', 'row'] as const)('%s: the favorite beside the heart is spoken once with the count as description and the figure is not read as text (L2)', async (variant) => {
      const actions = variant === 'row' ? actionsFor.ended : actionsFor.live;
      const { container } = render(<EventActionPanel {...base} variant={variant} actions={actions} favorite={{ isFavorited: false, count: 7, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      const fav = [...new Set(log.filter((p) => p.startsWith('button, Favorite')))];
      expect(fav).toHaveLength(1);
      expect(fav[0]).toContain('not pressed');
      expect(fav[0].match(/7/g)).toHaveLength(1);
      expect(log.filter((p) => p === '7')).toHaveLength(0);
    });
    it('the labelled aside speaks the same names', async () => {
      const { container } = render(<EventActionPanel {...base} variant="aside" actions={actionsFor.live} favorite={{ isFavorited: false, onToggle: vi.fn() }} />);
      const log = await spoken(container, 80);
      expect(log.some((p) => p.startsWith('button, Favorite') && p.includes('not pressed'))).toBe(true);
      expect(has(log, 'button, Share')).toBe(true);
    });
  });

  describe('registration options list (moderator re-extract preview)', () => {
    const labels = { heading: 'Registration options found', host: (h: string) => `to ${h}`, lowConfidence: 'Low confidence' };

    it('speaks the list name, then type, label, host and the mark in that order', async () => {
      const { container } = render(
        <ReextractOptionList labels={labels} options={[{ typeLabel: 'Link', label: 'Register now', host: 'tickets.example.test', maskedPhone: null, lowConfidence: true }]} />,
      );
      const log = await spoken(container, 40);
      const text = log.join(' | ');
      expect(has(log, 'Registration options found')).toBe(true);
      const itemStart = text.indexOf('listitem');
      expect(itemStart, text).toBeGreaterThanOrEqual(0);
      const order = ['Link', 'Register now', 'to tickets.example.test', 'Low confidence'].map((s) => text.indexOf(s, itemStart));
      expect(order.every((i) => i >= 0), text).toBe(true);
      // the visually hidden commas that make the reader pause between the parts of one row
      expect(container.querySelectorAll('[data-testid="option-sep"]').length).toBe(3);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
      expect(log.some((p) => p === 'list')).toBe(false);
    });

    it('a type-only row speaks only its type', async () => {
      const { container } = render(
        <ReextractOptionList labels={labels} options={[{ typeLabel: 'File', label: null, host: null, maskedPhone: null, lowConfidence: false }]} />,
      );
      const log = await spoken(container, 40);
      const item = log.filter((p) => p.includes('File'));
      expect(item.length).toBeGreaterThan(0);
      expect(log.some((p) => p.includes('Low confidence') || /\bto\b/.test(p))).toBe(false);
      expect(container.querySelectorAll('[data-testid="option-sep"]').length).toBe(0);
    });
  });
});

describe('screen reader: correction form, locked links (Story 12.4 part B)', () => {
const correctionLabels = {
    eventNameLabel: 'Event Name', typesLabel: 'Types', categoriesLabel: 'Categories', locationLabel: 'Location', organizerNameLabel: 'Organizer Name',
    contactInfoLabel: 'Contact Info', descriptionLabel: 'Description', scheduleStartDateLabel: 'Start Date', scheduleEndDateLabel: 'End Date',
    scheduleStartTimeLabel: 'Start Time', scheduleEndTimeLabel: 'End Time', scheduleTitleLabel: 'Schedule Title', schedulePerformersLabel: 'Performers',
    scheduleLocationLabel: 'Schedule Location', scheduleTicketPriceLabel: 'Ticket Price', submitButtonLabel: 'Submit', cancelButtonLabel: 'Cancel',
    unmatchedErrorFallbackLabel: 'Unmatched Errors Found', guardianPermissionCheckboxLabel: 'I confirm I have parent/guardian permission if this includes a minor',
    linksLabel: 'Links', addLinkButtonLabel: 'Add link', maxLinksReachedLabel: 'Maximum of 10 links reached', linkUrlLabel: (n: number) => `Link ${n} URL`,
    linkLabelLabel: (n: number) => `Link ${n} label (optional)`, removeLinkLabel: (n: number) => `Remove link ${n}`,
  };
  const correctionInitialValues = {
    eventName: 'Initial Event', types: [], categories: [], location: 'Event Location',
    schedules: [{ id: 'sched-1', isMainSchedule: true, eventStartDate: '2026-08-11' }],
  };

  it('speaks the Links group as disabled and described by its status hint while the stored links are read', async () => {
    const { container } = render(
      <CorrectionForm initialValues={correctionInitialValues as never} typeOptions={[]} categoryOptions={[]} onSubmit={vi.fn()} onCancel={vi.fn()} labels={correctionLabels as never} isFormDisabled linksDisabled linksDisabledHint="Loading current links…" />,
    );
    const log = await spoken(container, 120);
    expect(has(log, 'group, Links, Loading current links…, disabled')).toBe(true);
    // The hint is its own polite status, spoken once as text.
    expect(log.filter((p) => p === 'Loading current links…').length).toBeGreaterThanOrEqual(1);
  });
});

describe('screen reader: coming-soon AI button of the filter hub (Story 11.28)', () => {
  const hubLocationLabels = { filterLabel: 'Nearby', offOptionLabel: 'All locations', currentLocationOptionLabel: 'Current location', radiusLabel: 'Radius', radiusUnit: (n: number) => `${n} km`, detectingLocationLabel: 'Detecting...', permissionDeniedLabel: 'Denied', unavailableLabel: 'Unavailable', locationsErrorLabel: 'Error', noSavedLocationsHint: 'Hint' };

  it('speaks the trigger as a collapsed popup button and, once open, the dialog with the message as its description', async () => {
    const { container } = render(
      <FilterHub labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', locationFilterLabels: hubLocationLabels }} types={[{ value: 'festival', label: 'Festival' }]} categories={[{ value: 'music', label: 'Music' }]}
        isAuthenticated={false} isLoadingLocations={false} locationsError={false} savedLocations={[]} selectedValue="off" radiusKm={5} isCapturingCurrentLocation={false} currentLocationError={null}
        onSelectLocation={vi.fn()} onRadiusChange={vi.fn()} showAITrigger onAITriggerClick={vi.fn()} aiComingSoon={{ message: 'AI filters are coming soon.', closeLabel: 'Close' }} />,
    );
    let log = await spoken(container);
    expect(log.some((p) => p.startsWith('button, Filter with AI') && p.includes('not expanded'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Filter with AI' }));
    // The content is portalled to the body: read the whole document.
    log = await spoken(document.body, 120);
    expect(has(log, 'AI filters are coming soon.')).toBe(true);
    expect(has(log, 'button, Close')).toBe(true);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('AI filters are coming soon.');
  });
});

describe('screen reader: coming-soon popup (Story 16.5)', () => {
  it('speaks the dialog with its description, the switch with its name, state and hint, and Close', async () => {
    render(<ComingSoonDialog {...comingSoonProps({ interested: true })} />);
    const dialog = screen.getByRole('dialog', { name: 'More filters are coming soon' });
    expect(dialog).toHaveAccessibleDescription('You will be able to save more filters.');
    const toggle = screen.getByRole('switch', { name: 'Tell me when it is ready' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('We will tell you when it is ready.');
    const log = await spoken(dialog, 40);
    expect(has(log, 'switch, Tell me when it is ready')).toBe(true);
    expect(has(log, 'button, Close')).toBe(true);
    // the On/Off word is hidden from the reader, so the state is spoken once
    expect(log.some((p) => p === 'On')).toBe(false);
  });
  it('speaks a failed save from the live region and keeps the switch on the server value', async () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'error', interested: false })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Could not save. Try again.');
    expect(screen.getByRole('switch')).not.toBeChecked();
  });
  it.each(['loading', 'saving'] as const)('speaks the %s state as a busy, disabled switch with no On or Off word', async (status) => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: status })} />);
    const dialog = screen.getByRole('dialog');
    const toggle = screen.getByRole('switch', { name: 'Tell me when it is ready' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-busy', 'true');
    const log = await spoken(dialog, 40);
    expect(has(log, 'switch, Tell me when it is ready')).toBe(true);
    expect(log.some((p) => p === 'On' || p === 'Off')).toBe(false);
  });
  it('speaks a failed read from the live region and the switch is disabled', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'loadError' })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Could not load your choice. Close this and try again.');
    expect(screen.getByRole('switch')).toBeDisabled();
  });
});

describe('screen reader: destination caution mark (Story 12.3a part B)', () => {
  afterEach(cleanup);
  it('speaks only the text and does not announce the icon as a graphic', async () => {
    const { container } = render(<DestinationCaution kind="LINK_HUB" label="Opens another page via hub.example.test" />);
    const log = await spoken(container, 20);
    // the cursor repeats its last phrase at the end of the content, so compare the distinct phrases: only the text itself
    expect([...new Set(log)]).toEqual(['Opens another page via hub.example.test']);
    expect(log.some((p) => p.includes('graphics-document') || p.includes('image'))).toBe(false);
  });
});

describe('screen reader: contact the organizer (Story 12.10 part B)', () => {
  it('reads the section heading, the tile name and the hidden number in EN without the mask characters', async () => {
    render(<ContactSectionHarness options={[phoneOption]} />);
    const sheet = await screen.findByRole('dialog', { name: 'Contact the organizer' });
    const log = await spoken(sheet);
    expect(has(log, 'Contact the organizer')).toBe(true);
    expect(has(log, 'Registration by phone')).toBe(true);
    expect(has(log, 'Main')).toBe(true);
    // The virtual reader stops at the two identical "status" phrases before the trust line, so that line is checked in the DOM text.
    expect(sheet).toHaveTextContent(contactLabelsEn.trustLine);
    expect(has(log, 'Show number')).toBe(true);
    expect(has(log, 'Number hidden')).toBe(true);
    expect(log.some((p) => p.includes('**'))).toBe(false);
    expect(log.some((p) => p.includes('62800000001'))).toBe(false);
  });
  it('reads the revealed group as "Phone number" with the number from the DOM text, and Hide by its label', async () => {
    render(<ContactSectionHarness options={[phoneOption]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
    const group = await screen.findByRole('group', { name: 'Phone number' });
    const log = await spoken(group.parentElement as HTMLElement);
    expect(has(log, 'Phone number')).toBe(true);
    expect(has(log, FIXTURE_NUMBER)).toBe(true);
    expect(has(log, 'Hide number')).toBe(true);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });
  it('announces notices through status and alert roles', async () => {
    const limited = render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'RATE_LIMITED', retryAfterSeconds: null })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
    // The permanent empty status cannot satisfy this: the text must be IN a status region after the press.
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === contactLabelsEn.rateLimited)).toBe(true));
    limited.unmount();
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'ERROR' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show number' }));
    expect((await screen.findByRole('alert')).textContent).toBe(contactLabelsEn.revealError);
  });
  it('announces the dialog with its title and description and reads the message as text (EN and ID)', async () => {
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    expect(dialog).toHaveAccessibleDescription(contactLabelsEn.previewDescription);
    const log = await spoken(dialog);
    expect(has(log, whatsAppOption.whatsAppMessage as string)).toBe(true);
    expect(has(log, 'Open WhatsApp')).toBe(true);
    cleanup();
    render(<ContactSectionHarness options={[whatsAppOption]} labels={contactLabelsId} messageLang="id" />);
    fireEvent.click(screen.getByRole('button', { name: 'Kirim pesan WhatsApp' }));
    expect(await screen.findByRole('dialog', { name: 'Pratinjau pesanmu' })).toBeInTheDocument();
  });
  it('the closed trigger "Contacts (N)" is announced as a button with a dialog popup, collapsed, then expanded once the sheet is open', async () => {
    render(<ContactSectionHarness open={false} options={[phoneOption, whatsAppOption]} />);
    const trigger = screen.getByRole('button', { name: 'Contacts (2)' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const closedLog = await spoken(trigger.parentElement as HTMLElement);
    expect(has(closedLog, 'Contacts (2)')).toBe(true);
    fireEvent.click(trigger);
    await screen.findByRole('dialog', { name: 'Contact the organizer' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });
  it('the preview dialog is announced by its name and its Close button by its label', async () => {
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    const log = await spoken(dialog);
    expect(has(log, 'Preview your message')).toBe(true);
    expect(has(log, 'Close')).toBe(true);
  });
});

describe('screen reader: the price section (Story 12.6 Part B)', () => {
  it('speaks the heading, the "from" line, two rows and the collapsed toggle; the hidden rows are never spoken', async () => {
    const { container } = render(<EventTiersSection {...tiersSectionProps} />);
    const log = await spoken(container, 60);
    expect(log.some((p) => p.startsWith('heading, Price, level 2'))).toBe(true);
    expect([...new Set(log.filter((p) => p.includes('From Rp50.000')))]).toEqual(['From Rp50.000']);
    expect(screen.getAllByText('From Rp50.000')).toHaveLength(1);
    expect(log.some((p) => p.includes('Early bird'))).toBe(true);
    expect(log.some((p) => p.includes('Regular'))).toBe(true);
    expect(log.some((p) => p.includes('Read from the image, please check'))).toBe(true);
    expect(log.some((p) => p.includes('Booth') || p.includes('Pre-sale'))).toBe(false);
    // The whole phrase of the toggle: role, name and the state-free `aria-controls` count ("1 control"), no state word (the changing name is the one signal of the state).
    expect([...new Set(log.filter((p) => p.includes('Show all prices')))]).toEqual(['button, Show all prices (5), 1 control']);
  });
  it('expanded: the vendor and ended rows are spoken with their captions and the ended badge in words', async () => {
    const { container } = render(<EventTiersSection {...tiersSectionProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show all prices (5)' }));
    const log = await spoken(container, 90);
    expect(log.some((p) => p.includes('For vendors & sponsors'))).toBe(true);
    expect(log.some((p) => p.includes('Booth'))).toBe(true);
    expect(log.some((p) => p.includes('Pre-sale'))).toBe(true);
    expect(log.some((p) => p.includes('Over'))).toBe(true);
    expect([...new Set(log.filter((p) => p.includes('Show less')))]).toEqual(['button, Show less, 1 control']); // role, name and the state-free `aria-controls` count; no expanded/collapsed word
    expect(log.some((p) => p.includes('Show all prices'))).toBe(false);
  });

  describe('Scout location dialog (Story 16.7)', () => {
    const baseProps = {
      open: true, onOpenChange: vi.fn(), value: null, onConfirm: vi.fn(), savedLocations: exampleSaved, savedLocationsStatus: 'ready' as const,
      devicePositionStatus: 'ready' as const, onRequestDevicePosition: vi.fn(), placePicker: <div />, pickedPlace: null, labels: scoutLocationLabels,
    };
    it('speaks the dialog name, each row with its hint, the saved row with its radius and the checked state', async () => {
      render(<ScoutLocationDialog {...baseProps} />);
      const dialog = await screen.findByRole('dialog', { name: 'Choose event location' });
      const log = await spoken(dialog, 120);
      expect(has(log, 'Choose event location')).toBe(true);
      expect(log.some((p) => p.startsWith('radio, Everywhere') && p.includes('checked'))).toBe(true);
      expect(has(log, 'radio, Home, 8 km')).toBe(true);
      expect(has(log, 'Pick another place...')).toBe(true);
      expect(log.some((p) => p.includes('saved:') || p.includes('loc-'))).toBe(false);
      expect(screen.getByRole('button', { name: 'Use this place' })).toBeEnabled();
      expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
    });
    it('the status and alert regions exist before their text: the empty reason region is in the tree and the device status changes in place', async () => {
      const { rerender } = render(<ScoutLocationDialog {...baseProps} value={{ kind: 'CURRENT_POSITION', radiusMeters: 3000 }} />);
      const dialog = await screen.findByRole('dialog');
      const statusBefore = within(dialog).getAllByRole('status');
      expect(statusBefore.length).toBeGreaterThanOrEqual(2);
      rerender(<ScoutLocationDialog {...baseProps} value={{ kind: 'CURRENT_POSITION', radiusMeters: 3000 }} devicePositionStatus="capturing" />);
      expect(statusBefore.some((el) => el.isConnected && el.textContent === 'Finding your position...')).toBe(true);
      const button = screen.getByRole('button', { name: 'Use this place' });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('Waiting for your position.');
    });
    it('speaks the saved-places error as an alert, with its own retry button', async () => {
      render(<ScoutLocationDialog {...baseProps} savedLocations={[]} savedLocationsStatus="error" onRetrySavedLocations={vi.fn()} />);
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 160);
      expect(has(log, 'alert')).toBe(true);
      expect(has(log, 'Your saved places could not be loaded.')).toBe(true);
      expect(has(log, 'button, Reload saved places')).toBe(true);
    });
    it('speaks the note of a saved place that was deleted', async () => {
      render(
        <ScoutLocationDialog {...baseProps} value={{ kind: 'SAVED_LOCATION', locationPreferenceId: 'gone', radiusMeters: 3000 }} />
      );
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 160);
      expect(has(log, 'The saved place of this filter was deleted. Choose another place.')).toBe(true);
      expect(within(dialog).getByRole('button', { name: 'Use this place' })).toBeDisabled();
    });
    it.each([
      ['denied', 'Your position was refused. Allow location for this site in your browser settings, then try again.'],
      ['unavailable', 'Your device cannot give its position now.'],
    ] as const)('speaks the %s device state in text, with a retry button and the reason on the disabled button', async (status, sentence) => {
      render(<ScoutLocationDialog {...baseProps} value={{ kind: 'CURRENT_POSITION', radiusMeters: 3000 }} devicePositionStatus={status} />);
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 160);
      expect(has(log, sentence)).toBe(true);
      expect(has(log, 'button, Try finding my position again')).toBe(true);
      expect(screen.getByRole('button', { name: 'Use this place' })).toHaveAccessibleDescription('Your position is not available. Choose another place.');
    });
    it('speaks the saved-places loading text in the live region, with the group busy', async () => {
      render(<ScoutLocationDialog {...baseProps} savedLocations={[]} savedLocationsStatus="loading" />);
      const dialog = await screen.findByRole('dialog');
      expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-busy', 'true');
      expect(screen.getByText('Loading saved places...').closest('[role="status"]')).not.toBeNull();
      const log = await spoken(dialog, 160);
      expect(has(log, 'Loading saved places...')).toBe(true);
    });
    it('speaks an empty saved list with the three fixed rows and no "Saved places" heading', async () => {
      render(<ScoutLocationDialog {...baseProps} savedLocations={[]} />);
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 160);
      expect(has(log, 'Saved places')).toBe(false);
      expect(has(log, 'radio, Everywhere')).toBe(true);
      expect(has(log, 'radio, My location now')).toBe(true);
      expect(has(log, 'radio, Pick another place...')).toBe(true);
    });
    it('speaks the heading of the saved rows as a heading', async () => {
      render(<ScoutLocationDialog {...baseProps} />);
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 160);
      expect(log.some((p) => p.includes('heading') && p.includes('Saved places'))).toBe(true);
    });
    it('speaks a picked place: the row checked, the picker, the optional-map sentence, and an enabled button', async () => {
      render(
        <ScoutLocationDialog
          {...baseProps}
          value={{ kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 }, radiusMeters: 3000 }}
          pickedPlace={{ label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 } }}
          placePicker={<input aria-label="Address" type="text" defaultValue="Example Hall" />}
        />
      );
      const dialog = await screen.findByRole('dialog');
      const log = await spoken(dialog, 200);
      expect(log.some((p) => p.startsWith('radio, Pick another place') && p.includes('checked'))).toBe(true);
      expect(has(log, 'The map is optional: you can search by address.')).toBe(true);
      expect(has(log, 'Address')).toBe(true);
      expect(screen.getByRole('button', { name: 'Use this place' })).toBeEnabled();
    });
    it('"My location now" chosen but not asked for: the reason is the button\'s description', async () => {
      const user = userEvent.setup();
      render(<ScoutLocationDialog {...baseProps} />);
      await screen.findByRole('dialog');
      screen.getByRole('radio', { name: /^Everywhere/ }).focus();
      await user.keyboard('{ArrowDown>}');
      await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked());
      await user.keyboard('{/ArrowDown}');
      expect(screen.getByRole('button', { name: 'Use this place' })).toHaveAccessibleDescription('Press the row, or Enter, to find your position.');
    });
  });
});

describe('screen reader: the app header', () => {
  it('speaks the product name and the bottom part, and nothing for the decorative mark', async () => {
    const { container } = render(<AppHeader><button type="button">Back</button></AppHeader>);
    const log = await spoken(container, 20);
    expect(has(log, 'Fest')).toBe(true);
    expect(has(log, 'Daily')).toBe(true);
    expect(has(log, 'button, Back')).toBe(true);
    expect(has(log, 'graphics-document')).toBe(false);
    expect(has(log, 'img')).toBe(false);
  });
});

const pullLabels = { pullStart: 'Keep pulling to refresh', pullArmed: 'Release to refresh', pullCancelHint: 'Slide up to cancel', building: 'Building your list…' };
const listOptions = <ListOptionsMenu items={[{ label: 'Refresh', onClick: () => undefined, brand: true }]} triggerLabel="List options" triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS} />;

describe('screen reader: Discovery list options and pull indicator (Story 15.7)', () => {
  it('speaks the three dots as one named button with a popup menu, then the open menu with its one item', async () => {
    const { container } = render(<DiscoveryTitleRow title="Discover Events" count={6} countLabel="6 events" summary="All events" actions={listOptions} />);
    let log = await spoken(container, 30);
    expect(log.some((p) => p.startsWith('button, List options') && p.includes('has popup menu'))).toBe(true);
    expect(has(log, 'heading, Discover Events, level 1')).toBe(true);
    expect(has(log, 'graphics-document')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'List options' }));
    log = await spoken(document.body, 80);
    expect(log.some((p) => p.startsWith('menu') && p.includes('List options'))).toBe(true);
    expect(has(log, 'menuitem, Refresh')).toBe(true);
  });
  it.each([
    ['pulling', 'Keep pulling to refresh'],
    ['armed', 'Release to refresh'],
    ['building', 'Building your list…'],
  ] as const)('the indicator is a polite status that speaks its %s text', async (phase, text) => {
    const { container } = render(<PullToRefreshIndicator phase={phase} progress={1} labels={pullLabels} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    const log = await spoken(container, 20);
    expect(has(log, text)).toBe(true);
    expect(has(log, 'graphics-document')).toBe(false);
    if (phase === 'armed') expect(has(log, 'Slide up to cancel')).toBe(true);
  });
});

describe('screen reader: the card three dots (Story 15.8)', () => {
  it('speaks one named button with a popup menu beside the card link, then the open menu with its one item', async () => {
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2999-08-15" href="/en/events/summer" onNotInterested={() => undefined} />);
    let log = await spoken(container, 40);
    expect(log.some((p) => p.startsWith('button, More actions for this event') && p.includes('has popup menu'))).toBe(true);
    expect(has(log, 'graphics-document')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'More actions for this event' }));
    log = await spoken(document.body, 80);
    expect(log.some((p) => p.startsWith('menu') && p.includes('More actions for this event'))).toBe(true);
    expect(has(log, 'menuitem, Not interested')).toBe(true);
  });
});

describe('screen reader: Scout filter editor (Story 16.8)', () => {
  it('speaks the dialog name, the group names, the pressed chips, the radio state of time and the Save button with its reason', async () => {
    render(<ScoutFilterEditor {...editorProps({ issues: ['EMPTY_FILTER'], value: { types: ['FESTIVAL' as never], categories: [], keyword: null, time: 'TODAY', location: null } })} />);
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' });
    const log = await spoken(dialog, 160);
    expect(has(log, 'Filter 1')).toBe(true);
    expect(log.some((p) => p.includes('radiogroup') && p.includes('Time'))).toBe(true);
    expect(log.some((p) => p.startsWith('radio, Today') && p.includes('checked'))).toBe(true);
    expect(log.some((p) => p.includes('group') && p.includes('Type'))).toBe(true);
    expect(log.some((p) => p.startsWith('button, Festival') && p.includes('pressed'))).toBe(true);
    expect(log.some((p) => p.includes('group') && p.includes('Category'))).toBe(true);
    expect(log.some((p) => p.startsWith('button, Music'))).toBe(true);
    expect(has(log, 'Save filter')).toBe(true);
    expect(has(log, 'Fill in at least one part to save.')).toBe(true);
    expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
    expect(screen.getByRole('button', { name: 'Save filter' })).toHaveAccessibleDescription('Fill in at least one part to save.');
  });

  it('the reason region exists before its text and changes in place', async () => {
    const { rerender } = render(<ScoutFilterEditor {...editorProps()} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('');
    rerender(<ScoutFilterEditor {...editorProps({ issues: ['EMPTY_FILTER'] })} />);
    expect(status.isConnected).toBe(true);
    expect(status).toHaveTextContent('Fill in at least one part to save.');
  });

  it('speaks a server error as an alert and the invalid keyword as invalid with its issue', async () => {
    render(<ScoutFilterEditor {...editorProps({ saveError: 'Could not save the filter. Try again.', issues: ['KEYWORD_INVALID'], value: { types: [], categories: [], keyword: '#', time: null, location: null } })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the filter. Try again.');
    const input = screen.getByLabelText('Keyword');
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('The keyword needs at least one letter or number.');
  });

  it('a blocked Save is described by the alert that says why; an inert Delete is named and aria-disabled', async () => {
    render(<ScoutFilterEditor {...editorProps({ onDelete: vi.fn(), saveBlocked: true, saveError: 'This filter no longer exists. Close this and open the list again.' })} />);
    const save = screen.getByRole('button', { name: 'Save filter' });
    expect(save).toHaveAccessibleDescription('This filter no longer exists. Close this and open the list again.');
    expect(screen.getByRole('alert')).toHaveTextContent('This filter no longer exists.');
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' });
    const log = await spoken(dialog, 160);
    expect(log.some((p) => p.startsWith('button, Delete'))).toBe(true);
  });

  it('while saving or deleting the status line holds no spoken text (the Blocking loader is the one live region) and Delete is aria-disabled', () => {
    render(<ScoutFilterEditor {...editorProps({ isSaving: true, busyAction: 'delete', onDelete: vi.fn() })} />);
    const status = screen.getByRole('status');
    expect(status.querySelector('[aria-hidden="true"]')).toHaveTextContent('Deleting the filter...');
    expect(Array.from(status.childNodes).filter((n) => n.nodeType === 3 && n.textContent)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute('aria-disabled', 'true');
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('read-only chips are still named buttons with their pressed state while saving', () => {
    render(<ScoutFilterEditor {...editorProps({ isSaving: true, value: { types: ['FESTIVAL' as never], categories: [], keyword: 'jazz', time: null, location: null } })} />);
    expect(screen.getByRole('button', { name: 'Festival' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Concert' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('screen reader: Scout filter bell (Story 16.11)', () => {
  it('speaks one fixed name with the number and PRO, the pressed state, and the waiting line once; the PRO mark is not read twice', async () => {
    const { container } = render(<ScoutFilterRow {...rowProps({ bell: scoutBellProps({ requested: true, name: 'Notifications for filter 1, PRO' }) })} />);
    const log = await spoken(container, 60);
    const bellSpeech = log.filter((p) => p.includes('Notifications for filter 1, PRO'));
    expect(bellSpeech.length).toBeGreaterThan(0);
    expect(bellSpeech.some((p) => p.startsWith('button, Notifications for filter 1, PRO'))).toBe(true);
    // The waiting line is spoken once as text: the description of the button is not a second reading of the page.
    // The virtual reader loops: one pass is the entries before the first one comes round again. In it the line is its own text once; on the button it is the description.
    const pass = log.slice(0, log.indexOf(log[0], 1));
    expect(pass.filter((p) => p === 'Notifications are waiting for the feature')).toHaveLength(1);
    expect(log.some((p) => p === 'PRO')).toBe(false); // the visual mark is aria-hidden: only the name says PRO
    expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
    expect(screen.getByRole('button', { name: /Notifications/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Notifications/ })).toHaveAccessibleDescription('Notifications are waiting for the feature');
  });
});

describe('screen reader: Scout filter bell, off and in the editor header (Story 16.11)', () => {
  it('an off row bell is not pressed and has no waiting line', async () => {
    const { container } = render(<ScoutFilterRow {...rowProps({ bell: scoutBellProps({ name: 'Notifications for filter 1, PRO' }) })} />);
    const log = await spoken(container, 60);
    expect(log.some((p) => p.startsWith('button, Notifications for filter 1, PRO'))).toBe(true);
    expect(screen.getByRole('button', { name: 'Notifications for filter 1, PRO' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Notifications are waiting for the feature')).toBeNull();
  });

  it('the editor header bell keeps the one fixed name, its state and the waiting line as its description', () => {
    render(<ScoutFilterEditor {...editorProps({ onDelete: () => {}, value: { ...emptyParts, keyword: 'jazz' }, bell: scoutBellProps({ requested: true, name: 'Notifications for filter 1, PRO' }) })} />);
    const bell = screen.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    expect(bell).toHaveAttribute('aria-pressed', 'true');
    expect(bell).toHaveAccessibleDescription('Notifications are waiting for the feature');
    expect(bell.closest('[data-sheet-header]')).not.toBeNull();
  });
});

describe('screen reader: Scout filter row (Story 16.10)', () => {
  it('speaks the button name, the word or, and the problem text', async () => {
    const { container } = render(<ScoutFilterRow {...rowProps({ number: 2, showOr: true, problem: 'Turn on your location to use this filter.', labels: { edit: 'Edit filter 2: "jazz", Music', or: 'or' } })} />);
    const log = await spoken(container, 40);
    expect(has(log, 'or')).toBe(true);
    expect(log.some((p) => p.startsWith('button, Edit filter 2: "jazz", Music'))).toBe(true);
    expect(has(log, 'Turn on your location to use this filter.')).toBe(true);
    expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
    expect(screen.getByRole('button', { name: /Edit filter 2/ })).toHaveAccessibleDescription('Turn on your location to use this filter.');
  });

  it('the delete-only variant speaks its text and a Delete button, and no edit button', async () => {
    const { container } = render(<ScoutFilterRow {...rowProps({ variant: 'unreadable', title: 'This filter cannot be shown', detail: 'It uses a setting this version does not know.' })} />);
    const log = await spoken(container, 40);
    expect(has(log, 'This filter cannot be shown')).toBe(true);
    expect(log.some((p) => p.startsWith('button, Delete filter 1'))).toBe(true);
    expect(log.some((p) => p.includes('Edit filter'))).toBe(false);
  });
});
