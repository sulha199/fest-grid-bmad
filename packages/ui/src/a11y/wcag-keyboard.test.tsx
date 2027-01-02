/// <reference types="@testing-library/jest-dom" />
/**
 * Automated keyboard-operability checks (user-event drives Tab, Shift+Tab, Enter, Space, Arrow keys and Escape) for the
 * navbar, the event list controls and the event detail popups. They prove the key handling and the focus moves in the
 * DOM; they do not prove focus order on screen, focus visibility or real browser behaviour (that is the manual
 * keyboard pass in project-context.md "Accessibility").
 */
import React from 'react';
import { DiscoveryTitleRow } from '../features/events/DiscoveryTitleRow';
import { EventActionsMenu as ListOptionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS } from '../features/events/EventActionsMenu';
import { ComingSoonHarness, comingSoonProps } from './coming-soon-support';
import { ComingSoonDialog } from '../core/coming-soon-dialog';
import { ContactSectionHarness, phoneOption, whatsAppOption } from './registration-contact-support';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as RadixDialog from '@radix-ui/react-dialog';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { AppShell } from '../core/app-shell/AppShell';
import { BottomBarSlot } from '../core/app-shell/bottom-bar-slot';
import { EventCard } from '../features/events/EventCard';
import { SearchBar } from '../features/events/SearchBar';
import { TemporalFilterToggle } from '../features/events/TemporalFilterToggle';
import { CalendarRangeFilterToggle } from '../features/events/CalendarRangeFilterToggle';
import { FilterHub } from '../features/events/FilterHub';
import { LocationFilterDialog } from '../features/events/LocationFilterDialog';
import { ScoutLocationDialog } from '../features/scout/ScoutLocationDialog';
import { scoutLocationLabels, exampleSaved } from '../features/scout/test-labels';
import { ScoutFilterEditor } from '../features/scout/ScoutFilterEditor';
import { ScoutFilterRow } from '../features/scout/ScoutFilterRow';
import { editorProps, EditorHarness, emptyParts, rowProps } from './scout-editor-support';
import { scoutBellProps, scoutFilterEditorLabels } from '../features/scout/test-labels';
import { AIFilterOverlay } from '../features/events/AIFilterOverlay';
import { EventDetailView } from '../features/events/EventDetailView';
import { EventActionPanel } from '../features/events/EventActionPanel';
import { EventHeaderActions } from '../features/events/EventHeaderActions';
import { EventActionsMenu } from '../features/events/EventActionsMenu';
import { DestinationCaution } from '../features/events/DestinationCaution';
import { EventWithCalendarControl, panelLabels, actionsFor, registerActions, registrations, RegistrationSheetHarness, tiersSectionProps } from './event-action-support';
import { EventTiersSection } from '../features/events/EventTiersSection';
import { ReextractOptionList } from '../features/moderation/ReextractOptionList';
import { CorrectionForm } from '../features/events/CorrectionForm';
import { bodyTestLabels } from '../features/events/test-body-labels';

vi.mock('nuqs', async () => {
  const ReactMock = await vi.importActual<typeof import('react')>('react');
  return {
    useQueryState: (_key: string, options?: { defaultValue?: unknown }) => ReactMock.useState(options?.defaultValue ?? ''),
    parseAsString: { withDefault: (val: unknown) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: unknown) => ({ defaultValue: val }) }),
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function TestLink({ href, children, className, ...rest }: { href: string; className?: string; children: React.ReactNode }) {
  return <a href={href} className={className} {...rest}>{children}</a>;
}
const navLabels = { discover: 'Discover', scout: 'Scout', favorites: 'Favorites', calendar: 'Calendar', login: 'Login', menu: 'Menu' };

/** Names of the focused elements after each Tab press, de-duplicated in order (the mobile and desktop navbars both exist in jsdom). */
async function tabOrder(user: ReturnType<typeof userEvent.setup>, presses: number) {
  const names: string[] = [];
  for (let i = 0; i < presses; i++) {
    await user.tab();
    const el = document.activeElement as HTMLElement | null;
    const name = el?.getAttribute('aria-label') || el?.textContent?.trim() || el?.tagName || '';
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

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
  schedules: [
    { id: 's1', eventStartDate: '2026-08-10T10:00:00Z', title: 'Morning Session' },
    { id: 's2', eventStartDate: '2026-08-11T14:00:00Z', title: 'Afternoon Session' },
  ],
  onAddToCalendar: vi.fn(), isAddedToCalendar: false, onCorrectData: vi.fn(), onReport: vi.fn(),
} as unknown as DetailProps;

const TIME_LABELS = { anytime: 'Any', today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', date: 'Date', dateInputLabel: 'Pick a date', pastDateNotice: 'That date has passed, so all dates are shown.', groupLabel: 'Filter events by time' };

describe('keyboard: navbar', () => {
  it('Tab reaches every destination, then the profile control, in reading order', async () => {
    const user = userEvent.setup();
    render(<AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
    const order = await tabOrder(user, 12);
    expect(order.slice(0, 5)).toEqual(['Discover', 'Scout', 'Favorites', 'Calendar', 'Shulha']);
  });

  it('Enter opens the profile menu, Escape closes it and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}><h1>Page</h1></AppShell>);
    const trigger = screen.getAllByRole('button', { name: 'Shulha' })[0];
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});

describe('keyboard: signed-in menu, History entry (Story 15.3)', () => {
  it('Tab reaches the History link from the Archive link, and it links to /history', async () => {
    const user = userEvent.setup();
    render(
      <AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}
        userMenuLabels={{ archive: 'Archive', history: 'History', widgets: 'Widgets', close: 'Close' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Shulha' })[0]);
    const menu = screen.getByTestId('user-menu');
    const history = within(menu).getByRole('link', { name: 'History' });
    expect(history).toHaveAttribute('href', '/history');
    within(menu).getByRole('link', { name: 'Archive' }).focus();
    await user.tab();
    expect(history).toHaveFocus();
  });
});

describe('keyboard: signed-in menu, Feed entry (Story 16.12)', () => {
  const open = (role: string) => {
    render(
      <AppShell isAuthenticated role={role} displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}
        userMenuLabels={{ widgets: 'Widgets', feed: 'Feed', moderatorMark: 'Moderator', moderatorItems: 'Moderator Items', close: 'Close' }}>
        <h1>Page</h1>
      </AppShell>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Shulha' })[0]);
    return screen.getByTestId('user-menu');
  };

  it('a moderator Tabs from Embed Widgets to the Feed, then to Moderator Items', async () => {
    const user = userEvent.setup();
    const menu = open('moderator');
    const feed = within(menu).getByRole('link', { name: 'Feed Moderator' });
    expect(feed).toHaveAttribute('href', '/feed');
    within(menu).getByRole('link', { name: 'Widgets' }).focus();
    await user.tab();
    expect(feed).toHaveFocus();
    await user.tab();
    expect(within(menu).getByRole('link', { name: /Moderator Items/ })).toHaveFocus();
  });

  it('a user has no Feed link to reach', () => {
    const menu = open('user');
    expect(within(menu).queryByRole('link', { name: /^Feed/ })).toBeNull();
  });
});

describe('keyboard: signed-out menu', () => {
  const SignedOut = ({ onSelectLanguage }: { onSelectLanguage?: (code: string) => void }) => (
    <AppShell
      isAuthenticated={false} currentPath="/" renderLink={TestLink} labels={navLabels}
      userMenuLabels={{ language: 'Language', terms: 'Terms of Service', privacy: 'Privacy Policy', close: 'Close' }}
      languageOptions={[{ code: 'en', label: 'English' }, { code: 'id', label: 'Bahasa Indonesia' }]} currentLanguage="en"
      onSelectLanguage={onSelectLanguage}
    >
      <h1>Page</h1>
    </AppShell>
  );

  it('Enter opens it, Tab reaches every entry, Escape closes it and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<SignedOut />);
    const trigger = screen.getAllByRole('button', { name: 'Menu' })[0];
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByTestId('user-menu');
    const entries = [
      within(menu).getByRole('link', { name: 'Login' }),
      within(menu).getByRole('button', { name: 'English' }),
      within(menu).getByRole('button', { name: 'Bahasa Indonesia' }),
      within(menu).getByRole('link', { name: 'Terms of Service' }),
      within(menu).getByRole('link', { name: 'Privacy Policy' }),
    ];
    entries[0].focus();
    for (const next of entries.slice(1)) {
      await user.tab();
      expect(next).toHaveFocus();
    }
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('Space on the other language chooses it', async () => {
    const user = userEvent.setup();
    const onSelectLanguage = vi.fn();
    render(<SignedOut onSelectLanguage={onSelectLanguage} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Menu' })[0]);
    screen.getByRole('button', { name: 'Bahasa Indonesia' }).focus();
    await user.keyboard(' ');
    expect(onSelectLanguage).toHaveBeenCalledWith('id');
    expect(screen.queryByTestId('user-menu')).not.toBeInTheDocument();
  });
});

describe('keyboard: bottom-bar slot (Story 12.5b)', () => {
  const Page = ({ on }: { on: boolean }) => (
    <AppShell isAuthenticated displayName="Shulha" currentPath="/" renderLink={TestLink} labels={navLabels}>
      <button type="button">Content control</button>
      {on && <BottomBarSlot><div role="region" aria-label="Fixture actions"><button type="button">Bar one</button><button type="button">Bar two</button></div></BottomBarSlot>}
    </AppShell>
  );

  it('while claimed Tab goes through the page content and then the bar, and reaches no tab-bar entry after the rail', async () => {
    const user = userEvent.setup();
    const { container } = render(<Page on />);
    expect(container.querySelector('nav > div[data-tab-bar]')).toBeNull();
    const order = await tabOrder(user, 14);
    // The rail (hidden by CSS only below md) comes first in the DOM; the content and the bar follow, the bar after the content.
    const [content, one, two] = ['Content control', 'Bar one', 'Bar two'].map((n) => order.indexOf(n));
    expect(content).toBeGreaterThan(-1);
    expect(one).toBe(content + 1);
    expect(two).toBe(one + 1);
    expect(order.filter((n) => n === 'Shulha')).toHaveLength(1);
  });

  it('after release the tab bar is back in the tab order', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<Page on />);
    rerender(<Page on={false} />);
    expect(container.querySelector('nav > div[data-tab-bar]')).not.toBeNull();
    const order = await tabOrder(user, 14);
    expect(order).not.toContain('Bar one');
    expect(order).toContain('Content control');
  });
});

describe('keyboard: event list', () => {
  it('card: the favorite toggle works with Enter and Space and does not also open the card', async () => {
    const user = userEvent.setup();
    const onFavoriteToggle = vi.fn();
    const onClick = vi.fn();
    render(<EventCard eventName="Summer Music Festival" startDate={new Date('2026-08-15T18:00:00Z')} prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={onFavoriteToggle} onClick={onClick} />);
    const fav = screen.getByRole('button', { name: 'Toggle favorite' });
    fav.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onFavoriteToggle).toHaveBeenCalledTimes(2);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('card: Tab reaches the favorite toggle and the card control, in that order', async () => {
    const user = userEvent.setup();
    render(<EventCard eventName="Summer Music Festival" startDate={new Date('2026-08-15T18:00:00Z')} prominentPoster imageUrl="https://example.com/p.jpg" onFavoriteToggle={vi.fn()} href="/en/events/summer" />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Toggle favorite' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link'));
  });

  it('card: with the month-date line the link and the favorite stay reachable in order and nothing is nested (Story 11.33 part B)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-10T05:00:00Z'));
    const user = userEvent.setup();
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2999-05-01" endDate="2999-05-31" locale="en-US" timezone="UTC" monthDate={{ stage: 'event', month: '2999-05-01', lastDay: '2999-05-31' }} labels={{ monthDateLabel: (_stage, m) => `${m} · date TBC`, monthDateSentence: (m) => `The exact date has not been announced; planned for ${m}.`, statusThisMonth: 'This month' }} onFavoriteToggle={vi.fn()} href="/en/events/summer" />);
    expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('May 2999 · date TBC');
    expect(container.querySelector('a button, button a, a a')).toBeNull();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Toggle favorite' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link'));
  });

  it('card: with the dummy-date label the link and the favorite stay reachable in order and nothing is nested', async () => {
    // A fixed clock (Time in Tests rule), the start 3 days out: without the override the pill reads "Tuesday".
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T05:00:00Z'));
    const user = userEvent.setup();
    const { container } = render(<EventCard eventName="Summer Music Festival" startDate="2026-12-15" locale="en-US" timezone="UTC" dummyDate={{ stage: 'registration', day: '2999-11-06', lastDay: '2999-11-06' }} labels={{ dummyDateLabel: (_stage, date) => `Reg. by ${date}` }} onFavoriteToggle={vi.fn()} href="/en/events/summer" />);
    expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('Reg. by Nov 6');
    expect(container.querySelector('[data-event-card-status-badge]')).toHaveTextContent(/^Upcoming$/);
    expect(container.querySelector('a button, button a, a a')).toBeNull();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Toggle favorite' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link'));
  });

  it('search bar: Enter submits the typed query, and the clear button works from the keyboard', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    render(<SearchBar query="festival" onChange={onChange} onSubmit={onSubmit} placeholder="Search..." clearLabel="Clear search" />);
    await user.click(screen.getByPlaceholderText('Search...'));
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalled();
    screen.getByRole('button', { name: 'Clear search' }).focus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('time toggle: one tab stop on the chosen chip, arrows move the choice and commit it, Tab leaves the group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <div>
        <TemporalFilterToggle value="TOMORROW" onChange={onChange} labels={TIME_LABELS} todayISO="2027-01-02" />
        <button type="button">after</button>
      </div>,
    );
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Tomorrow' })).toHaveFocus();
    // Radix focuses the next radio a tick after the key goes down and checks it only while the arrow key is still held,
    // so the key is held until the move is done (a real key press lasts longer than a tick; user-event's default releases at once).
    await user.keyboard('{ArrowLeft>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Today' })).toHaveFocus());
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith('TODAY'));
    await user.keyboard('{/ArrowLeft}');
    await user.keyboard('{ArrowLeft>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Any' })).toHaveFocus());
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
    await user.keyboard('{/ArrowLeft}');
    await user.tab();
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus();
  });

  it('time toggle: Space chooses the focused chip', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TemporalFilterToggle value={null} onChange={onChange} labels={TIME_LABELS} todayISO="2027-01-02" />);
    screen.getByRole('radio', { name: 'Today' }).focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenLastCalledWith('TODAY');
  });

  it('time toggle: choosing Date opens the date input without moving focus, and Tab goes from the group to the input, then on', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <TemporalFilterToggle value={null} onChange={vi.fn()} labels={TIME_LABELS} todayISO="2027-01-02" />
        <button type="button">after</button>
      </div>,
    );
    const dateChip = screen.getByRole('radio', { name: 'Date' });
    dateChip.focus();
    await user.keyboard(' ');
    const input = screen.getByLabelText('Pick a date');
    expect(input).not.toHaveFocus();
    expect(dateChip).toHaveFocus();
    await user.tab();
    expect(input).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus();
  });

  it('calendar range filter: Space and Enter toggle each pressed button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CalendarRangeFilterToggle value={{ start: false, end: false }} onChange={onChange} labels={{ groupLabel: 'Range', startsWeek: 'Starts this week', endsWeek: 'Ends this week', startsDay: 'Starts today', endsDay: 'Ends today' }} />);
    const buttons = screen.getAllByRole('button');
    buttons[0].focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenLastCalledWith({ start: true, end: false });
    buttons[1].focus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ start: false, end: true });
  });

  const hubLocationLabels = { filterLabel: 'Nearby', offOptionLabel: 'All locations', currentLocationOptionLabel: 'Current location', radiusLabel: 'Radius', radiusUnit: (n: number) => `${n} km`, detectingLocationLabel: 'Detecting...', permissionDeniedLabel: 'Denied', unavailableLabel: 'Unavailable', locationsErrorLabel: 'Error', noSavedLocationsHint: 'Hint' };
  const hubProps = { isLoadingLocations: false, locationsError: false, savedLocations: [], selectedValue: 'off', radiusKm: 5, isCapturingCurrentLocation: false, currentLocationError: null, onSelectLocation: vi.fn(), onRadiusChange: vi.fn() };

  it('filter hub: Enter and Space open an accordion, opening one closes the other, a chip is chosen with Space', async () => {
    const user = userEvent.setup();
    render(
      <FilterHub labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', locationFilterLabels: hubLocationLabels }} types={[{ value: 'festival', label: 'Festival' }]} categories={[{ value: 'music', label: 'Music' }]}
        isAuthenticated={false} {...hubProps} />,
    );
    const category = screen.getByRole('button', { name: 'Categories' });
    const type = screen.getByRole('button', { name: 'Types' });
    await user.tab();
    expect(category).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(category).toHaveAttribute('aria-expanded', 'true');
    await user.tab();
    expect(screen.getByRole('button', { name: 'All' })).toHaveFocus();
    await user.tab();
    const music = screen.getByRole('button', { name: 'Music' });
    expect(music).toHaveFocus();
    await user.keyboard(' ');
    expect(music).toHaveAttribute('aria-pressed', 'true');
    type.focus();
    await user.keyboard(' ');
    expect(type).toHaveAttribute('aria-expanded', 'true');
    expect(category).toHaveAttribute('aria-expanded', 'false');
  });

  it('filter hub: the coming-soon AI button opens with Enter and with Space, focus enters the popover, Tab stays inside, Escape closes it and focus returns to the button (Story 11.28)', async () => {
    const user = userEvent.setup();
    const onAITriggerClick = vi.fn();
    render(
      <FilterHub labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', locationFilterLabels: hubLocationLabels }} types={[{ value: 'festival', label: 'Festival' }]} categories={[{ value: 'music', label: 'Music' }]}
        isAuthenticated={false} {...hubProps} showAITrigger onAITriggerClick={onAITriggerClick} aiComingSoon={{ message: 'AI filters are coming soon.', closeLabel: 'Close' }} />,
    );
    const trigger = screen.getByRole('button', { name: 'Filter with AI' });
    for (const key of ['{Enter}', ' ']) {
      trigger.focus();
      await user.keyboard(key);
      const dialog = await screen.findByRole('dialog');
      await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
      expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      await user.keyboard('{Escape}');
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
    }
    // The Close button is a real button: Enter closes the popover as well.
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onAITriggerClick).not.toHaveBeenCalled();
  });

  it('filter hub: with a chosen category the preview x is the next tab stop after its header', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FilterHub labels={{ typeLabel: 'Types', categoryLabel: 'Categories', clearLabel: 'Clear all', locationFilterLabels: hubLocationLabels }} types={[{ value: 'festival', label: 'Festival' }]} categories={[{ value: 'music', label: 'Music' }]}
        onChange={onChange} isAuthenticated={false} {...hubProps} />,
    );
    const category = screen.getByRole('button', { name: 'Categories' });
    await user.click(category);
    await user.click(screen.getByRole('button', { name: 'Music' }));
    await user.click(category); // collapse
    category.focus();
    await user.tab();
    const clear = screen.getByRole('button', { name: 'Clear all Categories' });
    expect(clear).toHaveFocus();
    // (clearing itself is covered in FilterHub.test.tsx: this file's nuqs stub cannot hold a null state)
    await user.tab();
    expect(screen.getByRole('button', { name: 'Types' })).toHaveFocus();
  });

  it('location popup: Enter opens it with focus inside, Tab stays inside, Escape closes it and focus returns to the trigger', async () => {
    const user = userEvent.setup();
    render(
      <LocationFilterDialog {...hubProps} savedLocations={[{ id: 'loc-1', name: 'Home', radiusKm: 10 }]} labels={{ ...hubLocationLabels, caption: 'Location', title: 'Choose event location', allHint: 'Everywhere', currentHint: 'Device position', reset: 'Reset location', close: 'Close' }} />,
    );
    const trigger = screen.getByRole('button', { name: 'All locations' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Choose event location' });
    await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('location popup: arrows move between the choices and a choice is reported', async () => {
    const user = userEvent.setup();
    const onSelectLocation = vi.fn();
    render(
      <LocationFilterDialog {...hubProps} onSelectLocation={onSelectLocation} savedLocations={[{ id: 'loc-1', name: 'Home', radiusKm: 10 }]} labels={{ ...hubLocationLabels, caption: 'Location', title: 'Choose event location', allHint: 'Everywhere', currentHint: 'Device position', reset: 'Reset location', close: 'Close' }} />,
    );
    await user.click(screen.getByRole('button', { name: 'All locations' }));
    const all = await screen.findByRole('radio', { name: /^All locations/ });
    all.focus();
    await user.keyboard('{ArrowDown>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^Home/ })).toHaveFocus());
    await vi.waitFor(() => expect(onSelectLocation).toHaveBeenLastCalledWith('loc-1'));
    await user.keyboard('{/ArrowDown}');
  });

  it('AI filter dialog: focus moves inside, Tab stays inside, Escape closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<AIFilterOverlay isOpen onClose={onClose} onSubmit={vi.fn()} labels={{ title: 'Search with AI', description: 'Describe what you are looking for', placeholder: 'e.g. music festivals this weekend', submit: 'Apply Filter', cancel: 'Cancel', errorTitle: 'Error occurred' }} />);
    const dialog = screen.getByRole('dialog');
    await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('keyboard: schedule calendar toggle (Story 11.25, rule A-11)', () => {
  it('is reached by Tab with the name "Remind me: Add to Calendar", and Enter and Space each send the full selection with the focus kept', async () => {
    const user = userEvent.setup();
    const onAddToCalendar = vi.fn();
    const props = {
      ...detailProps,
      onAddToCalendar,
      labels: { ...detailLabels, scheduleRemindLabel: 'Remind me' },
      schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', title: 'Morning Session', isAddedToCalendar: false }],
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    const toggle = screen.getByRole('button', { name: 'Remind me: Add to Calendar' });
    expect(toggle).toHaveTextContent('Remind me');
    for (let i = 0; i < 12 && document.activeElement !== toggle; i++) await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onAddToCalendar).toHaveBeenLastCalledWith(['s1']);
    await user.keyboard(' ');
    expect(onAddToCalendar).toHaveBeenCalledTimes(2);
    expect(toggle).toHaveFocus();
  });
});

describe('keyboard: the schedule rail with a month row (Story 11.33 part B review)', () => {
  it('only the day row has a calendar toggle in the Tab order; the month row adds no stop', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-12T05:00:00Z'));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onAddToCalendar = vi.fn();
    const props = {
      ...detailProps,
      onAddToCalendar,
      labels: { ...detailLabels, scheduleRemindLabel: 'Remind me', scheduleStatusUpcoming: 'Upcoming', scheduleStatusMonthUpcoming: 'Upcoming', scheduleStatusThisMonth: 'This month', scheduleStatusMonthEnded: 'Ended', monthDateSentence: (m: string) => `The exact date has not been announced; planned for ${m}.` },
      schedules: [
        { id: 's1', eventStartDate: '2999-05-10T10:00:00Z', title: 'Morning Session', isAddedToCalendar: false },
        { id: 'm1', title: 'Month plan', eventStartDate: '2999-05-01', eventEndDate: '2999-05-31', datePrecision: 'month', stage: 'event' },
      ],
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    expect(screen.getByText('The exact date has not been announced; planned for May 2999.')).toBeInTheDocument();
    const toggles = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
    expect(toggles).toHaveLength(1);
    const stops: Element[] = [];
    for (let i = 0; i < 20; i++) {
      await user.tab();
      const el = document.activeElement;
      if (!el || el === document.body || stops.includes(el)) break;
      stops.push(el);
    }
    expect(stops).toContain(toggles[0]);
    // No stop sits inside the month row (its list item holds the sentence).
    const monthItem = screen.getByText('The exact date has not been announced; planned for May 2999.').closest('li') as HTMLElement;
    expect(stops.filter((el) => monthItem.contains(el))).toEqual([]);
    // Enter on the one toggle that exists sends the day id only.
    toggles[0].focus();
    await user.keyboard('{Enter}');
    expect(onAddToCalendar.mock.calls).toEqual([[['s1']]]);
  });
});

describe('keyboard: category and type filter tiles (Story 11.25, rule 7)', () => {
  it('each tile is a Tab stop in reading order, Enter and Space each pick its own filter value, and the focus stays on it', async () => {
    const user = userEvent.setup();
    const onCategoryClick = vi.fn();
    const onTypeClick = vi.fn();
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      categories: [{ value: 'running', label: 'Running' }],
      types: [{ value: 'race', label: 'Race' }],
      onCategoryClick,
      onTypeClick,
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    const list = screen.getByRole('list', { name: detailLabels.categoriesAndTypesAriaLabel });
    const category = within(list).getByRole('button', { name: 'Running' });
    const type = within(list).getByRole('button', { name: 'Race' });
    for (let i = 0; i < 12 && document.activeElement !== category; i++) await user.tab();
    expect(category).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onCategoryClick).toHaveBeenLastCalledWith('running');
    await user.keyboard(' ');
    expect(onCategoryClick).toHaveBeenCalledTimes(2);
    expect(category).toHaveFocus();
    await user.tab();
    expect(type).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onTypeClick).toHaveBeenLastCalledWith('race');
    await user.keyboard(' ');
    expect(onTypeClick).toHaveBeenCalledTimes(2);
    expect(type).toHaveFocus();
  });
});

describe('keyboard: event detail', () => {
  // Story 12.5, layout fix L8: the kebab moved out of EventDetailView into EventActionsMenu (the top header row); the same pattern, now on a Radix popover.
  it('More actions menu: Enter opens it, focus lands on the first item, ArrowDown walks the items, Escape closes and returns focus', async () => {
    const user = userEvent.setup();
    render(<EventActionsMenu items={[{ label: 'Correct Data', onClick: vi.fn() }, { label: 'Report', onClick: vi.fn() }]} triggerLabel="More actions" />);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    const first = screen.getByRole('menuitem', { name: 'Correct Data' });
    await vi.waitFor(() => expect(first).toHaveFocus());
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Report' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(first).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Report' })).toHaveFocus();
    expect(menu).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('More actions menu: Tab wraps inside the open menu in both directions and never leaves it stranded', async () => {
    const user = userEvent.setup();
    render(<EventActionsMenu items={[{ label: 'Correct Data', onClick: vi.fn() }, { label: 'Report', onClick: vi.fn() }]} triggerLabel="More actions" />);
    screen.getByRole('button', { name: 'More actions' }).focus();
    await user.keyboard(' ');
    const menu = await screen.findByRole('menu');
    await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Correct Data' })).toHaveFocus());
    for (let i = 0; i < 5; i++) {
      await user.tab();
      expect(menu).toContainElement(document.activeElement as HTMLElement);
    }
    for (let i = 0; i < 5; i++) {
      await user.tab({ shift: true });
      expect(menu).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('More actions menu: picking an item with Enter closes the menu and opens a dialog that takes focus; Escape closes the dialog', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <EventActionsMenu items={[{ label: 'Correct Data', onClick: vi.fn() }, { label: 'Report', onClick: () => setOpen(true) }]} triggerLabel="More actions" />
          <RadixDialog.Root open={open} onOpenChange={setOpen}>
            <RadixDialog.Portal>
              <RadixDialog.Content aria-describedby={undefined}>
                <RadixDialog.Title>Report this event</RadixDialog.Title>
                <button type="button">Send</button>
              </RadixDialog.Content>
            </RadixDialog.Portal>
          </RadixDialog.Root>
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{ArrowDown}{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Report this event' });
    await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // Where focus lands after the dialog closes is NOT pinned: a controlled Radix dialog has no Trigger, so it drops focus to the page
    // body (the case for ReportDialog and CorrectionDialog; deferred, see deferred-work.md, code review of story-12-5 2026-12-17).
  });

  it('event links (Story 12.4 part B): Tab reaches each /go/ link in order and Enter follows it', async () => {
    const user = userEvent.setup();
    const props = {
      ...detailProps,
      links: [
        { id: 'el_a', label: 'Tickets', host: 'tickets.example.test' },
        { id: 'el_b', label: null, host: 'rsvp.example.test' },
      ],
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    const first = screen.getByRole('link', { name: /Tickets/ });
    const second = screen.getByRole('link', { name: /rsvp\.example\.test/ });
    const followed: string[] = [];
    for (const link of [first, second]) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        followed.push(link.getAttribute('href') ?? '');
      });
    }
    first.focus();
    expect(first).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(second).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(followed).toEqual(['/go/el_a', '/go/el_b']);
  });

  it('page body (Story 11.25): Enter and Space on the poster button; focus stays on the poster button', async () => {
    const user = userEvent.setup();
    const onSubscribe = vi.fn();
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      accountId: '123', accountUsername: 'festorganizer', accountPlatform: 'instagram', accountName: 'FestOrganizer',
      onSubscribeToAccount: onSubscribe,
      originalPostUrl: 'https://instagram.com/p/123',
      imageUrl: 'https://example.com/image.jpg', imageAlt: 'Poster',
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    // The organizer row was removed (owner 2026-12-23): there is no follow button to act on.
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(onSubscribe).not.toHaveBeenCalled();
    const poster = screen.getByRole('button', { name: 'View poster' });
    poster.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('img', { name: 'Poster' })).toBeInTheDocument();
    const hide = screen.getByRole('button', { name: 'Hide poster' });
    expect(hide).toHaveFocus();
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(screen.queryByRole('img', { name: 'Poster' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View poster' })).toHaveFocus();
  });

  it('page body: Tab visits the place map link first, then the poster button and the source link, with no follow button and no control outside the reading order', async () => {
    const user = userEvent.setup();
    const props = {
      ...detailProps,
      onAddToCalendar: undefined,
      accountId: '123', accountUsername: 'festorganizer', accountPlatform: 'instagram',
      onSubscribeToAccount: vi.fn(),
      originalPostUrl: 'https://instagram.com/p/123',
      imageUrl: 'https://example.com/image.jpg',
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await user.tab();
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) break;
      seen.push(el.getAttribute('data-testid') === 'subscribe-toggle' ? 'follow' : (el.getAttribute('aria-label') ?? el.textContent ?? '').trim());
    }
    expect(seen).not.toContain('follow');
    // The place chip of the title block is the first tab stop (owner 2026-12-23: a link to the map, 'target=_blank').
    const placeAt = seen.findIndex((t) => t.includes('Test Location'));
    const followAt = placeAt;
    const linkAt = seen.findIndex((t) => t.includes('View original post'));
    const posterAt = seen.findIndex((t) => t.includes('View poster'));
    expect(followAt).toBe(0);
    // One compact row: the poster button comes first, then the icon-only source link (its name is its aria-label).
    expect(posterAt).toBeGreaterThan(followAt);
    expect(linkAt).toBeGreaterThan(posterAt);
  });

  it('co-author rows for a viewer who may not follow: no Follow button, and unfollowing with Enter moves focus to the account, not to the body', async () => {
    const user = userEvent.setup();
    const onUnsubscribe = vi.fn();
    const props = {
      ...detailProps,
      coauthors: [
        { accountId: 'a1', platform: 'instagram', username: 'followed', displayName: 'Followed Co', accountHref: '/ig/followed', isSubscribed: true },
        { accountId: 'a2', platform: 'instagram', username: 'other', displayName: 'Other Co', accountHref: '/ig/other', isSubscribed: false },
      ],
      onUnsubscribeFromCoauthor: onUnsubscribe,
    } as unknown as DetailProps;
    render(<EventDetailView {...props} />);
    const toggles = screen.getAllByTestId('subscribe-toggle');
    expect(toggles).toHaveLength(1);
    toggles[0].focus();
    await user.keyboard('{Enter}');
    expect(onUnsubscribe).toHaveBeenCalledWith('a1');
    expect(screen.getByRole('link', { name: /Followed Co/ })).toHaveFocus();
  });

  it('an online-only location is not a tab stop', async () => {
    const user = userEvent.setup();
    const props = { ...detailProps, schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z', location: 'Online' }] } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    const address = container.querySelector('address') as HTMLElement;
    expect(address).toHaveTextContent('Online');
    for (let i = 0; i < 15; i++) {
      await user.tab();
      expect(address).not.toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('the "Location not specified" placeholder renders no location element and no extra tab stop (Story 11.19)', async () => {
    const user = userEvent.setup();
    const props = { ...detailProps, location: 'Location not specified', schedules: [{ id: 's1', eventStartDate: '2026-08-10T10:00:00Z' }] } as unknown as DetailProps;
    const { container } = render(<EventDetailView {...props} />);
    expect(container.querySelector('address')).toBeNull();
    for (let i = 0; i < 15; i++) {
      await user.tab();
      expect(document.activeElement?.textContent ?? '').not.toContain('Location not specified');
    }
  });

  it('add-to-calendar dialog: opens from the panel with the keyboard, traps Tab, Escape closes and returns focus to the control that opened it', async () => {
    const user = userEvent.setup();
    render(<EventWithCalendarControl {...detailProps} />);
    const trigger = within(screen.getByRole('region', { name: 'Event actions' })).getByRole('button', { name: 'Add to Calendar' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    for (let i = 0; i < 10; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    for (let i = 0; i < 10; i++) {
      await user.tab({ shift: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('registration options list: adds no tab stop and does not trap focus', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button type="button">Before</button>
        <ReextractOptionList
          labels={{ heading: 'Registration options found', host: (h) => `to ${h}`, lowConfidence: 'Low confidence' }}
          options={[{ typeLabel: 'Link', label: 'Register now', host: 'tickets.example.test', maskedPhone: null, lowConfidence: true }]}
        />
        <button type="button">After</button>
      </div>,
    );
    const list = screen.getByRole('list', { name: 'Registration options found' });
    expect(list.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
  });
});

describe('keyboard: correction form, locked links (Story 12.4 part B)', () => {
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

  it('while the stored links are read, Tab skips every field and reaches only Cancel; Cancel works from the keyboard', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <CorrectionForm initialValues={correctionInitialValues as never} typeOptions={[]} categoryOptions={[]} onSubmit={vi.fn()} onCancel={onCancel} labels={correctionLabels as never} isFormDisabled linksDisabled linksDisabledHint="Loading current links…" />,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('after a failed read the other fields are tab stops and the locked links field is skipped', async () => {
    const user = userEvent.setup();
    render(
      <CorrectionForm initialValues={correctionInitialValues as never} typeOptions={[]} categoryOptions={[]} onSubmit={vi.fn()} onCancel={vi.fn()} labels={correctionLabels as never} linksDisabled linksDisabledHint="Links stay unchanged." />,
    );
    const stops: HTMLElement[] = [];
    for (let i = 0; i < 25; i++) {
      await user.tab();
      stops.push(document.activeElement as HTMLElement);
    }
    expect(stops.some((el) => el.id === 'eventName')).toBe(true);
    expect(stops.some((el) => el.textContent === 'Add link')).toBe(false);
  });
});

describe('keyboard: the sheet of registration options (Story 12.6)', () => {
  describe.each(['bar', 'aside'] as const)('trigger on the %s variant', (variant) => {
    it(`Enter opens it, focus moves into it, Tab stays inside, Escape closes it and focus returns to the button`, async () => {
      const user = userEvent.setup();
      render(<RegistrationSheetHarness variant={variant} />);
      const button = screen.getByRole('button', { name: 'Choose registration (2)' });
      button.focus();
      await user.keyboard('{Enter}');
      const dialog = await screen.findByRole('dialog', { name: 'Choose registration' });
      expect(dialog.contains(document.activeElement)).toBe(true);
      for (let i = 0; i < 14; i += 1) {
        await user.tab();
        expect(dialog.contains(document.activeElement)).toBe(true);
      }
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(button).toHaveFocus();
    });
    it(`Space opens it; the close button closes it and focus returns`, async () => {
      const user = userEvent.setup();
      render(<RegistrationSheetHarness variant={variant} />);
      const button = screen.getByRole('button', { name: 'Choose registration (2)' });
      button.focus();
      await user.keyboard(' ');
      await user.click(await screen.findByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(button).toHaveFocus();
    });
  });
  it('the "from" line (side card and sheet header) is text, not a Tab stop: the first Tab from the side card reaches its button', async () => {
    const user = userEvent.setup();
    render(<RegistrationSheetHarness />);
    expect(screen.getByText('From Rp50.000')).toBeInTheDocument();
    await user.tab();
    expect(document.activeElement).not.toBe(screen.getByText('From Rp50.000'));
    expect(document.activeElement?.tagName).toBe('BUTTON');
    await user.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('From Rp50.000')).toBeInTheDocument();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(within(dialog).getByText('From Rp50.000'));
  });
  it('Tab order inside: the close button, then each row in order (the post link before its action), closed rows keep their link', async () => {
    const user = userEvent.setup();
    render(<RegistrationSheetHarness />);
    await user.click(screen.getByRole('button', { name: 'Choose registration (2)' }));
    const dialog = await screen.findByRole('dialog');
    const stops = [] as HTMLElement[];
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      stops.push(document.activeElement as HTMLElement);
    }
    expect(stops.every((el) => dialog.contains(el))).toBe(true);
    // The order itself: focus opens on Close, then each row top to bottom (the post link of a low-confidence row before that row's action),
    // then the trap wraps back to Close (review 2026-12-24).
    expect(stops.map((el) => el.getAttribute('href'))).toEqual([
      '/go/ro_00000000-0000-4000-8000-000000000001',
      '/go/ro_00000000-0000-4000-8000-000000000002',
      'https://posts.example/p/1',
      '/go/ro_00000000-0000-4000-8000-000000000003',
      '/go/ro_00000000-0000-4000-8000-000000000004',
      null,
    ]);
    expect(stops[2]).toHaveAccessibleName(/View original post/);
    expect(stops[4].getAttribute('aria-label')).toMatch(/^Open link anyway/);
    expect(stops[5]).toHaveAccessibleName('Close');
    const names = stops.map((el) => el.getAttribute('aria-label') ?? el.textContent);
    expect(names.some((n) => n?.startsWith('Open link anyway'))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    expect(dialog.querySelectorAll('a[href^="/go/"]')).toHaveLength(4);
  });
});

describe('keyboard: Register call to action (Story 12.5a)', () => {
  const base = { onShare: vi.fn(), onAddToCalendar: vi.fn(), labels: panelLabels, favorite: { isFavorited: false, onToggle: vi.fn() } };
  it('bar: Tab order is the low-confidence post link, then Register, then Calendar; the anchor is a new-tab link to /go/{id}', async () => {
    const user = userEvent.setup();
    render(<EventActionPanel {...base} variant="bar" actions={registerActions} registration={registrations.lowConfidence} />);
    await user.tab();
    expect(screen.getByRole('link', { name: 'View original post' })).toHaveFocus();
    await user.tab();
    const register = screen.getByRole('link', { name: /Register/ });
    expect(register).toHaveFocus();
    expect(register).toHaveAttribute('href', '/go/ro_00000000-0000-4000-8000-000000000001');
    expect(register).toHaveAttribute('target', '_blank');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Calendar' })).toHaveFocus();
  });
  it('the skeleton has no tab stop, and focus stays on the primary slot when Register replaces it', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<EventActionPanel {...base} variant="aside" actions={actionsFor.upcoming} registrationPending />);
    expect(screen.getByRole('status', { name: 'Loading registration' })).not.toHaveAttribute('tabindex');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveFocus();
    rerender(<EventActionPanel {...base} variant="aside" actions={registerActions} registration={registrations.plain} />);
    const stops = [] as HTMLElement[];
    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      stops.push(document.activeElement as HTMLElement);
    }
    expect(stops.some((el) => el.textContent?.includes('Register'))).toBe(true);
  });
});

describe('keyboard: event action panel (Story 12.5)', () => {
  const base = { directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall', onShare: vi.fn(), onAddToCalendar: vi.fn(), labels: panelLabels };
  it('bar: Tab order is the primary, then Calendar (Share and Favorite are in the header); Enter and Space activate', async () => {
    const user = userEvent.setup();
    const onAddToCalendar = vi.fn();
    render(<EventActionPanel {...base} onAddToCalendar={onAddToCalendar} variant="bar" actions={actionsFor.live} favorite={{ isFavorited: false, onToggle: vi.fn() }} />);
    expect(screen.queryByRole('button', { name: 'Favorite' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    await user.tab();
    expect(screen.getByRole('link', { name: /Directions/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Calendar' })).toHaveFocus();
    await user.keyboard(' ');
    expect(onAddToCalendar).toHaveBeenCalledTimes(1);
  });

  it('header actions: Tab order is Favorite, then Share; Enter and Space activate, the count adds no tab stop', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onShare = vi.fn();
    render(<EventHeaderActions favorite={{ isFavorited: false, count: 3, onToggle }} onShare={onShare} labels={panelLabels} buttonClassName="h-10 w-10" />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onToggle).toHaveBeenCalledTimes(1);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Share' })).toHaveFocus();
    await user.keyboard(' ');
    expect(onShare).toHaveBeenCalledTimes(1);
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  for (const variant of ['aside', 'footer'] as const) {
    it(`${variant}: Tab order is the primary, then the three labelled or icon controls, and Enter and Space activate them`, async () => {
      const user = userEvent.setup();
      const onToggle = vi.fn();
      const onShare = vi.fn();
      const onAddToCalendar = vi.fn();
      render(<EventActionPanel {...base} onShare={onShare} onAddToCalendar={onAddToCalendar} variant={variant} actions={actionsFor.live} favorite={{ isFavorited: false, onToggle }} />);
      await user.tab();
      expect(screen.getByRole('link', { name: /Directions/ })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Favorite' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onToggle).toHaveBeenCalledTimes(1);
      await user.tab();
      expect(screen.getByRole('button', { name: 'Calendar' })).toHaveFocus();
      await user.keyboard(' ');
      expect(onAddToCalendar).toHaveBeenCalledTimes(1);
      await user.tab();
      expect(screen.getByRole('button', { name: 'Share' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onShare).toHaveBeenCalledTimes(1);
      // Nothing after the panel takes focus away: Tab leaves the region.
      await user.tab();
      expect(screen.getByRole('region', { name: 'Event actions' }).contains(document.activeElement)).toBe(false);
    });
  }

  it.each(['footer', 'row'] as const)('%s: a favorite with a count keeps the same Tab order, and the count adds no tab stop (L2, F7)', async (variant) => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const actions = variant === 'row' ? actionsFor.ended : actionsFor.live;
    render(<EventActionPanel {...base} variant={variant} actions={actions} favorite={{ isFavorited: false, count: 3, onToggle }} />);
    const region = screen.getByRole('region', { name: 'Event actions' });
    const expected = variant === 'row' ? ['Favorite', 'Share'] : ['Directions', 'Favorite', 'Calendar', 'Share'];
    const seen: string[] = [];
    for (let i = 0; i < expected.length; i++) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      expect(region.contains(el)).toBe(true);
      seen.push(el.getAttribute('aria-label') ?? el.textContent ?? '');
      if (el.getAttribute('aria-label') === 'Favorite' || /^Directions/.test(el.textContent ?? '')) {
        // The figure lives inside the favorite button as a non-focusable, aria-hidden element.
        if (el.getAttribute('aria-label') === 'Favorite') {
          expect(el.querySelector('[data-count]')).toHaveAttribute('aria-hidden', 'true');
          await user.keyboard(' ');
          expect(onToggle).toHaveBeenCalledTimes(1);
        }
      }
    }
    expect(seen.map((n) => n.replace(/Opens Google Maps.*$/, '').trim().replace(/^Directions.*/, 'Directions'))).toEqual(expected);
    await user.tab();
    expect(region.contains(document.activeElement)).toBe(false);
  });

  it('the ended row: favorite then share only, with the same fixed names', async () => {
    const user = userEvent.setup();
    render(<EventActionPanel {...base} variant="row" actions={actionsFor.ended} favorite={{ isFavorited: false, onToggle: vi.fn() }} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Share' })).toHaveFocus();
  });
});

describe('keyboard: destination caution mark (Story 12.3a part B)', () => {
  afterEach(cleanup);
  it('adds no tab stop, and Enter on the control around it still activates that control', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <div>
        <button type="button">Before</button>
        <button type="button" onClick={onClick}>
          Register
          <DestinationCaution kind="SHORTENER" label="Opens another page via tickets.example.test" />
        </button>
        <button type="button">After</button>
      </div>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
    await user.tab();
    const register = screen.getByRole('button', { name: /Register/ });
    expect(register).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
  });
});

describe('contact the organizer (Story 12.10 part B): keyboard', () => {
  afterEach(cleanup);
  it('Tab order of an idle WhatsApp tile: the preview control, then Show number', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Message on WhatsApp' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Show number' })).toHaveFocus();
  });
  it('Enter and Space press Show number; focus lands on the revealed block, then Copy, then Hide; Hide returns focus', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} />);
    await user.tab();
    await user.keyboard('{Enter}');
    const group = await screen.findByRole('group', { name: 'Phone number' });
    await waitFor(() => expect(group).toHaveFocus());
    await user.tab();
    expect(screen.getByRole('button', { name: 'Copy number' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Hide number' })).toHaveFocus();
    await user.keyboard(' ');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show number' })).toHaveFocus());
  });
  it('the preview dialog takes focus, keeps Tab inside, Escape closes and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    const open = within(dialog).getByRole('link', { name: /Open WhatsApp/ });
    open.focus();
    expect(open).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
    expect(trigger).toHaveFocus();
  });
  it('Cancel is operable with Enter and Space', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    cancel.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
  });
  it('after a refused reveal the focus is never lost to <body>', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'ERROR' })} />);
    await user.tab();
    await user.keyboard('{Enter}');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await waitFor(() => expect(retry).toHaveFocus());
  });
  it('when UNAVAILABLE removes the LAST tile the heading takes focus and the notice stays (never <body>)', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [options, setOptions] = React.useState([phoneOption]);
      return <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} onUnavailable={() => setOptions([])} />;
    };
    render(<Harness />);
    await user.tab();
    await user.keyboard('{Enter}');
    const heading = await screen.findByRole('heading', { level: 2, name: 'Contact the organizer' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('This contact is no longer available.');
  });
  it('after Hide in the preview dialog opened later, focus stays inside the dialog (never <body>)', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByRole('button', { name: 'Hide number' });
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(await within(dialog).findByRole('button', { name: 'Hide number' }));
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.body).not.toHaveFocus();
  });
  it('Cancel closes the preview dialog with Enter and with Space and returns focus to the trigger; "Open WhatsApp" is a focusable anchor to /go/ (its activation opens a new tab and is not simulated)', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
    for (const key of ['{Enter}', ' ']) {
      await user.click(trigger);
      const cancel = await screen.findByRole('button', { name: 'Cancel' });
      cancel.focus();
      await user.keyboard(key);
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
      expect(trigger).toHaveFocus();
    }
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    const open = within(dialog).getByRole('link', { name: /Open WhatsApp/ });
    expect(open).toHaveAttribute('href', expect.stringMatching(/^\/go\/ro_/));
    open.focus();
    expect(open).toHaveFocus();
  });
  it('coarse pointer, revealed: Tab reaches the "Call" link (a tel: anchor) and "Hide number", Enter on Hide returns focus to "Show number"', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} isCoarsePointer />);
    await user.tab();
    await user.keyboard('{Enter}');
    const group = await screen.findByRole('group', { name: 'Phone number' });
    await waitFor(() => expect(group).toHaveFocus());
    await user.tab();
    const call = screen.getByRole('link', { name: 'Call' });
    expect(call).toHaveFocus();
    expect(call.getAttribute('href')).toMatch(/^tel:\+\d+$/);
    expect(screen.queryByRole('button', { name: 'Copy number' })).toBeNull();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Hide number' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show number' })).toHaveFocus());
  });
  it('UNAVAILABLE from the keyboard inside the open preview dialog: focus is never <body> (next tile control, or the heading when it was the last)', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [options, setOptions] = React.useState([whatsAppOption, phoneOption]);
      return <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} onUnavailable={() => setOptions((current) => current.slice(1))} />;
    };
    render(<Harness />);
    await user.click(screen.getAllByRole('button', { name: 'Message on WhatsApp' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    const show = within(dialog).getByRole('button', { name: 'Show number' });
    show.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
    const [remaining] = screen.getAllByRole('listitem');
    await waitFor(() => expect(remaining.contains(document.activeElement)).toBe(true));
    expect(document.body).not.toHaveFocus();
    await user.keyboard('{Enter}');
    const heading = await screen.findByRole('heading', { level: 2, name: 'Contact the organizer' });
    await waitFor(() => expect(heading).toHaveFocus());
  });
  it('"Contacts (N)": Enter and Space open the sheet, Tab stays inside it, Escape closes it and focus returns to the button', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness open={false} options={[phoneOption, whatsAppOption]} />);
    const button = screen.getByRole('button', { name: 'Contacts (2)' });
    for (const key of ['{Enter}', ' ']) {
      button.focus();
      await user.keyboard(key);
      const sheet = await screen.findByRole('dialog', { name: 'Contact the organizer' });
      expect(button).toHaveAttribute('aria-expanded', 'true');
      for (let i = 0; i < 8; i++) {
        await user.tab();
        expect(sheet.contains(document.activeElement)).toBe(true);
      }
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveFocus();
    }
  });
  it('Escape on the message preview closes the preview and leaves the contact sheet open', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Contact the organizer' })).toBeInTheDocument();
  });
  it('the preview Close button is focusable and closes the preview with Enter and with Space', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
    for (const key of ['{Enter}', ' ']) {
      await user.click(trigger);
      const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
      const close = within(dialog).getByRole('button', { name: 'Close' });
      close.focus();
      expect(close).toHaveFocus();
      await user.keyboard(key);
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
      expect(trigger).toHaveFocus();
    }
  });
});

describe('keyboard: the price section (Story 12.6 Part B)', () => {
  it('Tab reaches the toggle, Enter and Space expand and collapse it, and focus stays on the toggle', async () => {
    const user = userEvent.setup();
    render(<EventTiersSection {...tiersSectionProps} />);
    await user.tab();
    const toggle = screen.getByRole('button', { name: 'Show all prices (5)' });
    expect(toggle).toHaveFocus();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await user.keyboard('{Enter}');
    const open = screen.getByRole('button', { name: 'Show less' });
    expect(open).toHaveFocus();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Show all prices (5)' })).toHaveFocus();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
  it('collapsed, nothing but the toggle is a Tab stop (the hidden rows are not in the document)', async () => {
    const user = userEvent.setup();
    render(<EventTiersSection {...tiersSectionProps} />);
    await user.tab();
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});

describe('keyboard: coming-soon popup (Story 16.5)', () => {
  it('opens with the switch focused, keeps Tab inside, Space toggles through the callback, Escape closes and focus returns to the opener', async () => {
    const user = userEvent.setup();
    const onInterestedChange = vi.fn();
    render(<ComingSoonHarness over={{ onInterestedChange }} />);
    const opener = screen.getByRole('button', { name: 'Open popup' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('switch')).toHaveFocus());
    await user.keyboard(' ');
    expect(onInterestedChange).toHaveBeenCalledWith(true);
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('while loading, focus starts on Close (the switch is disabled)', async () => {
    const user = userEvent.setup();
    render(<ComingSoonHarness over={{ interestStatus: 'loading' }} />);
    await user.click(screen.getByRole('button', { name: 'Open popup' }));
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
  });
});

describe('keyboard: coming-soon popup after a failed read (Story 16.5 review patch)', () => {
  it('with loadError, focus starts on Close (the switch is disabled) and Escape returns focus to the opener', async () => {
    const user = userEvent.setup();
    render(<ComingSoonHarness over={{ interestStatus: 'loadError' }} />);
    const opener = screen.getByRole('button', { name: 'Open popup' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe('keyboard: coming-soon popup while saving (Story 16.5 review patch)', () => {
  it('a Space on the switch enters saving, and when saving ends focus is back on the switch', async () => {
    const user = userEvent.setup();
    let finish: () => void = () => {};
    function SavingHarness() {
      const [status, setStatus] = React.useState<'ready' | 'saving'>('ready');
      return (
        <ComingSoonDialog
          {...comingSoonProps({ interestStatus: status })}
          onInterestedChange={() => {
            // What the browser does when the focused button becomes disabled: focus is dropped.
            (document.activeElement as HTMLElement | null)?.blur();
            setStatus('saving');
            finish = () => setStatus('ready');
          }}
        />
      );
    }
    render(<SavingHarness />);
    const toggle = screen.getByRole('switch');
    await vi.waitFor(() => expect(toggle).toHaveFocus());
    await user.keyboard(' ');
    await vi.waitFor(() => expect(screen.getByRole('switch')).toBeDisabled());
    React.act(() => finish());
    await vi.waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await vi.waitFor(() => expect(screen.getByRole('switch')).toHaveFocus());
  });

  it('with the switch disabled during a save, Tab stays inside, Escape still closes and focus returns to the opener', async () => {
    const user = userEvent.setup();
    render(<ComingSoonHarness over={{ interestStatus: 'saving' }} />);
    const opener = screen.getByRole('button', { name: 'Open popup' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
    await user.tab();
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe('keyboard: Scout location dialog (Story 16.7)', () => {
  function ScoutHarness({ onOpenChangeSpy, onRequest = vi.fn() }: { onOpenChangeSpy?: (open: boolean) => void; onRequest?: () => void }) {
    const [open, setOpen] = React.useState(false);
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}>Location row</button>
        <ScoutLocationDialog
          open={open}
          onOpenChange={(next) => { onOpenChangeSpy?.(next); setOpen(next); }}
          value={{ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 }}
          onConfirm={vi.fn()}
          savedLocations={exampleSaved}
          savedLocationsStatus="ready"
          devicePositionStatus="ready"
          onRequestDevicePosition={onRequest}
          placePicker={<input aria-label="Address" type="text" />}
          pickedPlace={null}
          labels={scoutLocationLabels}
        />
      </div>
    );
  }

  it('opens with the selected row focused, keeps Tab inside, Escape closes and focus returns to the opener', async () => {
    const user = userEvent.setup();
    render(<ScoutHarness />);
    const opener = screen.getByRole('button', { name: 'Location row' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Choose event location' });
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Home, 8 km' })).toHaveFocus());
    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('Tab order: the rows are one stop, then the radius slider, Cancel and Use this place; Close comes before the rows', async () => {
    const user = userEvent.setup();
    render(<ScoutHarness />);
    await user.click(screen.getByRole('button', { name: 'Location row' }));
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Home, 8 km' })).toHaveFocus());
    await user.tab();
    expect(screen.getByRole('slider', { name: 'Radius' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Use this place' })).toHaveFocus();
    // Close is in the title bar, before the rows: Shift+Tab from the rows reaches it.
    screen.getByRole('radio', { name: 'Home, 8 km' }).focus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('arrow keys move the choice between the rows, and never ask for the device position', async () => {
    const user = userEvent.setup();
    const onRequest = vi.fn();
    render(<ScoutHarness onRequest={onRequest} />);
    await user.click(screen.getByRole('button', { name: 'Location row' }));
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Home, 8 km' })).toHaveFocus());
    await user.keyboard('{ArrowUp>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toHaveFocus());
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked());
    await user.keyboard('{/ArrowUp}');
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('Space and Enter on the "My location now" row ask for the position, once each', async () => {
    const user = userEvent.setup();
    const onRequest = vi.fn();
    render(<ScoutHarness onRequest={onRequest} />);
    await user.click(screen.getByRole('button', { name: 'Location row' }));
    await screen.findByRole('dialog');
    const device = screen.getByRole('radio', { name: /^My location now/ });
    device.focus();
    await user.keyboard(' ');
    expect(onRequest).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }));
    device.focus();
    await user.keyboard('{Enter}');
    expect(onRequest).toHaveBeenCalledTimes(2);
    expect(device).toBeChecked();
  });

  it('the device retry is a button reached and pressed by keyboard, and it keeps focus while it runs', async () => {
    const user = userEvent.setup();
    const onRequest = vi.fn();
    const props = {
      open: true, onOpenChange: vi.fn(), value: { kind: 'CURRENT_POSITION' as const, radiusMeters: 3000 }, onConfirm: vi.fn(),
      savedLocations: exampleSaved, savedLocationsStatus: 'ready' as const, onRequestDevicePosition: onRequest,
      placePicker: <input aria-label="Address" type="text" />, pickedPlace: null, labels: scoutLocationLabels,
    };
    const { rerender } = render(<ScoutLocationDialog {...props} devicePositionStatus="denied" />);
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toHaveFocus());
    await user.tab(); // the rows are one stop (the device row); the retry button comes before the slider
    const retry = screen.getByRole('button', { name: 'Try finding my position again' });
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onRequest).toHaveBeenCalledTimes(1);
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="capturing" />);
    expect(screen.getByRole('button', { name: 'Try finding my position again' })).toHaveFocus();
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="ready" />);
    expect(screen.getByRole('radio', { name: /^My location now/ })).toHaveFocus();
  });

  it('the saved-places retry is reached and pressed by keyboard, and focus is never left on a removed button', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const props = {
      open: true, onOpenChange: vi.fn(), value: null, onConfirm: vi.fn(), savedLocations: [], devicePositionStatus: 'ready' as const,
      onRequestDevicePosition: vi.fn(), onRetrySavedLocations: onRetry, placePicker: <input aria-label="Address" type="text" />,
      pickedPlace: null, labels: scoutLocationLabels,
    };
    const { rerender } = render(<ScoutLocationDialog {...props} savedLocationsStatus="error" />);
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^Everywhere/ })).toHaveFocus());
    await user.tab(); // the rows are one stop (Everywhere, no slider), then the retry button
    const retry = screen.getByRole('button', { name: 'Reload saved places' });
    expect(retry).toHaveFocus();
    await user.keyboard(' ');
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<ScoutLocationDialog {...props} savedLocationsStatus="loading" />);
    expect(screen.getByRole('button', { name: 'Reload saved places' })).toHaveFocus();
    rerender(<ScoutLocationDialog {...props} savedLocationsStatus="ready" />);
    expect(screen.queryByRole('button', { name: 'Reload saved places' })).toBeNull();
    expect(screen.getAllByRole('radio').some((r) => r === document.activeElement)).toBe(true);
  });

  it('the Cancel button closes it and returns focus to the opener', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<ScoutHarness onOpenChangeSpy={spy} />);
    const opener = screen.getByRole('button', { name: 'Location row' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(spy).toHaveBeenLastCalledWith(false);
    expect(opener).toHaveFocus();
  });
});

const listOptions = <ListOptionsMenu items={[{ label: 'Refresh', onClick: () => undefined, brand: true }]} triggerLabel="List options" triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS} />;

describe('keyboard: Discovery list options (Story 15.7)', () => {
  it('the three dots open the menu with Enter, focus lands on "Refresh", Escape closes it and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<DiscoveryTitleRow title="Discover Events" summary="All events" actions={listOptions} />);
    const trigger = screen.getByRole('button', { name: 'List options' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const item = await screen.findByRole('menuitem', { name: 'Refresh' });
    await vi.waitFor(() => expect(item).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
  it('the trigger is box-less with a 44 px hit area', () => {
    render(listOptions);
    const trigger = screen.getByRole('button', { name: 'List options' });
    expect(trigger.className).toContain('min-h-11');
    expect(trigger.className).toContain('min-w-11');
    expect(trigger.className).toContain('bg-transparent');
    expect(trigger.className).toContain('shadow-none');
    expect(trigger.className).not.toMatch(/\bborder\b/);
  });
  it('the trigger is reachable by Tab in the title row after the summary', async () => {
    const user = userEvent.setup();
    render(<DiscoveryTitleRow title="Discover Events" summary="All events" actions={listOptions} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'List options' })).toHaveFocus();
  });
});

describe('keyboard: the card three dots (Story 15.8)', () => {
  const renderCard = (onNotInterested = vi.fn()) =>
    render(<EventCard eventName="Summer Music Festival" startDate="2999-08-15" href="/en/events/summer" onFavoriteToggle={vi.fn()} onNotInterested={onNotInterested} />);
  it('Tab reaches the favorite, the card link and then the three dots, in that order', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Toggle favorite' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: /Summer Music Festival/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'More actions for this event' })).toHaveFocus();
  });
  it('Enter opens the menu, focus lands on "Not interested", Enter picks it and closes the menu; Escape returns focus to the dots', async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    renderCard(pick);
    const trigger = screen.getByRole('button', { name: 'More actions for this event' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const item = await screen.findByRole('menuitem', { name: 'Not interested' });
    await vi.waitFor(() => expect(item).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Not interested' })).toHaveFocus());
    await user.keyboard('{Enter}');
    expect(pick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
  it('the three dots are box-less with a 44 px hit area, like the list options', () => {
    renderCard();
    const trigger = screen.getByRole('button', { name: 'More actions for this event' });
    for (const c of ['min-h-11', 'min-w-11', 'bg-transparent', 'shadow-none']) expect(trigger.className).toContain(c);
  });
});

describe('keyboard: Scout filter editor (Story 16.8)', () => {
  it('focus enters the sheet; Tab order is close, keyword, time group, location row, type chips, category chips, Delete, Save; Escape closes and focus returns to the opener', async () => {
    const user = userEvent.setup();
    render(<EditorHarness />);
    const opener = screen.getByRole('button', { name: 'Open editor' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' });
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    const nameOf = (el: HTMLElement) => (el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute('aria-label') || el.textContent || '';
    const names: string[] = [nameOf(document.activeElement as HTMLElement)];
    for (let i = 0; i < 9; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      names.push(nameOf(document.activeElement as HTMLElement));
    }
    // The exact order, one stop per control: the time group is one stop (its checked radio), every chip is a stop.
    expect(names[3]).toMatch(/Choose/);
    expect(names.map((n, i) => (i === 3 ? 'Location row' : n))).toEqual(['Close', 'Keyword', 'Anytime', 'Location row', 'Concert', 'Festival', 'Music', 'Food & Drink', 'Delete', 'Save filter']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('the time group is one tab stop and the arrow keys move and choose', async () => {
    const user = userEvent.setup();
    render(<EditorHarness />);
    await user.click(screen.getByRole('button', { name: 'Open editor' }));
    await screen.findByRole('dialog');
    screen.getByRole('radio', { name: 'Anytime' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Today' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Today' })).toBeChecked();
  });

  it('Space toggles a chip; Enter on Save presses it', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onChange = vi.fn();
    render(<ScoutFilterEditor {...editorProps({ onSave, onChange, value: { types: [], categories: [], keyword: 'jazz', time: null, location: null } })} />);
    const chip = screen.getByRole('button', { name: 'Concert' });
    chip.focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ types: ['CONCERT'], categories: [], keyword: 'jazz', time: null, location: null });
    screen.getByRole('button', { name: 'Save filter' }).focus();
    await user.keyboard('{Enter}');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Save is reachable by keyboard when off (aria-disabled), and Enter on it moves focus to the keyword input', async () => {
    const user = userEvent.setup();
    render(<ScoutFilterEditor {...editorProps({ issues: ['EMPTY_FILTER'] })} />);
    const save = screen.getByRole('button', { name: 'Save filter' });
    save.focus();
    expect(save).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Keyword')).toHaveFocus();
  });

  it('a blocked Save (the filter is gone) stays focusable, keeps its description and Enter moves focus to the reason', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<ScoutFilterEditor {...editorProps({ onSave, onDelete: vi.fn(), saveBlocked: true, saveError: 'This filter no longer exists. Close this and open the list again.' })} />);
    const save = screen.getByRole('button', { name: 'Save filter' });
    save.focus();
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveFocus();
  });

  it('while a write runs the chips, the time group and Delete keep focus and do nothing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onDelete = vi.fn();
    render(<ScoutFilterEditor {...editorProps({ isSaving: true, busyAction: 'delete', onChange, onDelete })} />);
    const chip = screen.getByRole('button', { name: 'Concert' });
    chip.focus();
    await user.keyboard(' ');
    expect(chip).toHaveFocus();
    const del = screen.getByRole('button', { name: 'Delete' });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    del.focus();
    await user.keyboard('{Enter}');
    expect(del).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('keyboard: Scout filter bell (Story 16.11)', () => {
  it('Tab goes edit then bell; Enter and Space press the bell and never open the editor', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onPress = vi.fn();
    render(<ScoutFilterRow {...rowProps({ onEdit, bell: scoutBellProps({ onPress, name: 'Notifications for filter 1, PRO' }) })} />);
    await user.tab();
    expect(screen.getByRole('button', { name: /Edit filter 1/ })).toHaveFocus();
    await user.tab();
    const bell = screen.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    expect(bell).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe('keyboard: Scout filter bell in the editor header (Story 16.11)', () => {
  it('the header bell is reached by Tab before Close, and Enter and Space press it', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<ScoutFilterEditor {...editorProps({ onDelete: () => {}, value: { ...emptyParts, keyword: 'jazz' }, bell: scoutBellProps({ onPress, name: 'Notifications for filter 1, PRO' }) })} />);
    const bell = screen.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    bell.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(bell.closest('[data-sheet-header]')).not.toBeNull();
    await user.tab();
    expect(screen.getByRole('button', { name: scoutFilterEditorLabels.close })).toHaveFocus();
  });
});

describe('keyboard: Scout filter row (Story 16.10)', () => {
  it('Tab reaches the row button once and Enter and Space both open the editor', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(<ScoutFilterRow {...rowProps({ onEdit })} />);
    await user.tab();
    const button = screen.getByRole('button', { name: /Edit filter 1/ });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onEdit).toHaveBeenCalledTimes(2);
    await user.tab();
    expect(button).not.toHaveFocus();
  });

  it('the delete-only row is reached by Tab and Delete works from the keyboard; there is no edit stop', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<ScoutFilterRow {...rowProps({ variant: 'unreadable', onDelete })} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Delete filter 1' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
