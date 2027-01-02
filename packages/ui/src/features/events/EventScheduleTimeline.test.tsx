import React from 'react';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventScheduleTimeline, type EventScheduleTimelineProps } from './EventScheduleTimeline';
import type { EventDetailViewLabels, ScheduleDetail } from './EventDetailView.types';
import { ViewerCoordinateProvider } from '../../hooks/useViewerCoordinate';
import { getDummyDateLabelParts } from '@festgrid/domain/events';

afterEach(cleanup);

const NOW = new Date('2026-12-10T05:00:00Z');

const labels = {
  loadingText: 'Loading',
  errorText: 'Error',
  locationLabel: 'Location',
  performersLabel: 'Performers',
  ticketPriceLabel: 'Ticket Price',
  noSchedulesLabel: 'No schedules available.',
  defaultScheduleTitle: 'Schedule',
  addToCalendarButtonLabel: 'Add to Calendar',
  scheduleHeading: 'Schedule and stages',
  scheduleStatusNow: 'Now',
  scheduleStatusUpcoming: 'Upcoming',
  scheduleStatusEnded: 'Ended',
  scheduleRemindLabel: 'Remind me',
  directionsTrustLine: 'Opens Google Maps',
  linkOpensNewTabLabel: 'opens in a new tab',
  stageLabels: {
    event: 'Main event',
    registration: 'Registration',
    submission: 'Submission',
    announcement: 'Announcement',
    preparation: 'Preparation',
  },
  dummyDateSentence: (stage: string, date: string) =>
    ({ registration: `Registration until ${date}`, submission: `Submission until ${date}`, announcement: `Announcement ${date}`, preparation: `Kit pickup ${date}` })[stage] ?? null,
  timezoneClarificationLabel: 'Which timezone?',
  timezoneSelectLabel: 'Timezone',
  timezoneSelectPlaceholder: 'Asia/Jakarta',
  timezoneSubmitLabel: 'Save',
} as unknown as EventDetailViewLabels;

const run = (over: Partial<ScheduleDetail> = {}): ScheduleDetail => ({
  id: 's1',
  title: 'Main day',
  eventStartDate: '2026-12-09',
  eventEndDate: '2026-12-12',
  stage: 'event',
  ...over,
});

const renderTimeline = (schedules: ScheduleDetail[], over: Partial<EventScheduleTimelineProps> = {}) =>
  render(
    <EventScheduleTimeline
      schedules={schedules}
      labels={labels}
      hasEventLocation={false}
      location=""
      now={NOW}
      viewerTimezone="UTC"
      locale="en-US"
      formatScheduleDate={(s) => `date:${s.eventStartDate}`}
      {...over}
    />,
  );

describe('EventScheduleTimeline (Story 11.25, PB7)', () => {
  it('shows a heading with the place at its right, only when the place is filled', () => {
    const { rerender } = renderTimeline([run()], { place: 'Gedung Contoh' });
    expect(screen.getByRole('heading', { level: 2, name: 'Schedule and stages' })).toBeInTheDocument();
    expect(screen.getByText('Gedung Contoh')).toBeInTheDocument();
    rerender(
      <EventScheduleTimeline schedules={[run()]} labels={labels} place={null} hasEventLocation={false} location="" now={NOW} locale="en-US" formatScheduleDate={() => 'x'} />,
    );
    expect(screen.queryByText('Gedung Contoh')).toBeNull();
  });

  it('the heading chip is a map link: short text, full address in the query and the name (owner 2026-12-23); online-only stays text', () => {
    const full = 'Balai Contoh Yogyakarta, Jalan Contoh No. 1, Kecamatan Contoh 55000, Daerah Istimewa Yogyakarta, Indonesia';
    const { rerender } = renderTimeline([run()], { place: full });
    const link = screen.getByRole('link', { name: `${full}. Opens Google Maps, opens in a new tab` });
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Balai Contoh Yogyakarta$/);
    expect(link).toHaveAttribute('href', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(full)}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    rerender(
      <EventScheduleTimeline schedules={[run()]} labels={labels} place="Zoom Meeting" hasEventLocation location="Zoom Meeting" now={NOW} locale="en-US" formatScheduleDate={() => 'x'} />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Zoom Meeting')).toBeInTheDocument();
  });

  it.each([
    ['NOW', run(), 'Now'],
    ['UPCOMING', run({ eventStartDate: '2026-12-20', eventEndDate: '2026-12-21' }), 'Upcoming'],
    ['ENDED', run({ eventStartDate: '2026-12-01', eventEndDate: '2026-12-02' }), 'Ended'],
  ])('badge text for %s is words, not colour alone', (_state, schedule, text) => {
    renderTimeline([schedule]);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('neobrutalist look (owner prototype 2026-12-20): ink-outlined cards with the hard shadow, the running one tinted yellow, details muted like the others', () => {
    renderTimeline([run({ performers: 'Band A' }), run({ id: 's2', title: 'Later', eventStartDate: '2026-12-20', eventEndDate: '2026-12-21', performers: 'Band B' })]);
    const [running, later] = screen.getAllByRole('listitem');
    for (const card of [running, later]) for (const c of ['rounded-lg', 'border-2', 'border-ink', 'shadow']) expect(card).toHaveClass(c);
    expect(running).toHaveClass('bg-brand/35');
    expect(later).toHaveClass('bg-card');
    expect(later.className).not.toContain('bg-brand');
    const details = (card: HTMLElement) => card.querySelector('div.flex.flex-col.gap-2.text-sm') as HTMLElement;
    expect(details(running)).toHaveClass('text-muted-foreground');
    expect(details(running).className).toBe(details(later).className);
  });

  it('the rail is a 2 px ink line and the nodes are square: the running one yellow with a pulsing dot, an upcoming one white with an ink dot, the climax a star', () => {
    const { container } = renderTimeline([
      run({ id: 'r', stage: 'registration', title: 'Registration' }),
      run({ id: 'n', stage: 'event', title: 'Final', eventStartDate: '2026-12-20', eventEndDate: '2026-12-21' }),
      run({ id: 'u', stage: 'submission', title: 'Submit', eventStartDate: '2026-12-22', eventEndDate: '2026-12-23' }),
    ]);
    const list = screen.getByRole('list');
    expect(list.className).toContain('before:w-0.5');
    expect(list.className).toContain('before:bg-ink');
    const nodes = Array.from(container.querySelectorAll('li > span[aria-hidden="true"]')) as HTMLElement[];
    expect(nodes).toHaveLength(3);
    for (const n of nodes) for (const c of ['h-5', 'w-5', 'rounded-md', 'border-2', 'border-ink']) expect(n).toHaveClass(c);
    expect(nodes[0]).toHaveClass('bg-brand');
    expect(nodes[0].querySelector('.motion-safe\\:animate-pulse')).not.toBeNull();
    expect(nodes[1]).toHaveClass('bg-highlight');
    expect(nodes[1].querySelector('svg')).not.toBeNull();
    expect(nodes[2]).toHaveClass('bg-card');
  });

  it('the badge is words in mono capitals: running yellow, upcoming dashed, and the main event of a staged event is the orange climax pill', () => {
    renderTimeline([
      run({ id: 'r', stage: 'registration', title: 'Registration' }),
      run({ id: 'f', stage: 'event', title: 'Final', eventStartDate: '2026-12-20', eventEndDate: '2026-12-21' }),
      run({ id: 'u', stage: 'submission', title: 'Submit', eventStartDate: '2026-12-22', eventEndDate: '2026-12-23' }),
    ]);
    expect(screen.getByText('Now')).toHaveClass('bg-brand', 'border-ink', 'font-mono', 'uppercase');
    // One "Upcoming" badge only: the climax row of a not yet started stage shows just its orange pill (the prototype's star row).
    expect(screen.getAllByText('Upcoming')).toHaveLength(1);
    expect(screen.getByText('Upcoming')).toHaveClass('border-dashed');
    expect(screen.getByText('Main event')).toHaveClass('bg-highlight', 'border-ink');
  });

  it('the heading carries the decorative pill (hidden from assistive technology) and the place as a boxed chip', () => {
    renderTimeline([run()], { place: 'Gedung Contoh', labels: { ...labels, schedulePillLabel: 'SCHEDULE' } as never });
    const pill = screen.getByText('SCHEDULE');
    expect(pill).toHaveAttribute('aria-hidden', 'true');
    expect(pill).toHaveClass('bg-secondary', 'border-ink', '-rotate-2');
    const heading = screen.getByRole('heading', { level: 2, name: 'Schedule and stages' });
    expect(heading.textContent).toBe('Schedule and stages');
    expect(heading).not.toContainElement(pill);
    expect(screen.getByText('Gedung Contoh').parentElement).toHaveClass('border-2', 'border-ink', 'shadow-sm');
  });

  it('shows the stage label from the stored stage, and "Main event" only when other stages exist; `other` and none show no label', () => {
    renderTimeline([
      run({ id: 'a', title: 'Sign-up', stage: 'registration', eventStartDate: '2026-12-01', eventEndDate: '2026-12-05' }),
      run({ id: 'b', title: 'The show', stage: 'event' }),
      run({ id: 'c', title: 'Misc', stage: 'other' }),
      run({ id: 'd', title: 'Legacy', stage: null }),
    ]);
    const [reg, main, other, legacy] = screen.getAllByRole('listitem');
    expect(within(reg).getByText('Registration')).toBeInTheDocument();
    expect(within(main).getByText('Main event')).toBeInTheDocument();
    for (const card of [other, legacy]) {
      expect(within(card).queryByText(/Main event|Registration|Submission|Announcement|Preparation/)).toBeNull();
    }
  });

  it('shows no "Main event" label while every stored row is `event` (nothing to distinguish)', () => {
    renderTimeline([run(), run({ id: 's2', title: 'Day two' })]);
    expect(screen.queryByText('Main event')).toBeNull();
  });

  // Story 11.14 review: the grid card's label day (domain `getDummyDateLabelParts`) and this timeline's sentence day use the same day rule for a valid window of a known stage; this compares the two real ones on one such window.
  it.each(['registration', 'submission', 'announcement', 'preparation'])('on one valid window the %s sentence names the same day as the grid card label', (stage) => {
    const row = {
      stage,
      displayIsDummy: true,
      eventStartDate: '2026-12-01',
      eventEndDate: '2026-12-05',
      displayStartDate: '2026-12-02',
      displayEndDate: '2026-12-05',
    };
    renderTimeline([run(row), run({ id: 's2', title: 'Other', stage: 'event' })]);
    const day = getDummyDateLabelParts(row)?.day as string;
    const spoken = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
    expect(screen.getAllByRole('listitem')[0].textContent).toContain(spoken);
  });

  it.each([
    ['registration', 'Registration until', '2026-12-05'],
    ['submission', 'Submission until', '2026-12-05'],
    ['announcement', 'Announcement', '2026-12-01'],
    ['preparation', 'Kit pickup', '2026-12-01'],
  ])('a dummy %s row reads the full sentence, not a bare date', (stage, prefix) => {
    renderTimeline([
      run({
        stage,
        displayIsDummy: true,
        eventStartDate: '2026-12-01',
        eventEndDate: '2026-12-05',
        displayStartDate: '2026-12-01',
        displayEndDate: '2026-12-05',
      }),
      run({ id: 's2', title: 'Other', stage: 'event' }),
    ]);
    const card = screen.getAllByRole('listitem')[0];
    expect(card.textContent).toContain(prefix);
    expect(card.textContent).not.toContain('date:2026-12-01');
    if (stage === 'registration' || stage === 'submission') expect(card.textContent).toContain('December 5, 2026');
    else expect(card.textContent).toContain('December 1, 2026');
  });

  it('a non-dummy row, and a dummy flag on an `event` or `other` row, keep the normal date line', () => {
    renderTimeline([
      run({ title: 'A', stage: 'registration', displayIsDummy: false }),
      run({ id: 'b', title: 'B', stage: 'event', displayIsDummy: true }),
      run({ id: 'c', title: 'C', stage: 'other', displayIsDummy: true }),
    ]);
    for (const card of screen.getAllByRole('listitem')) {
      expect(card.textContent).toContain('date:2026-12-09');
      expect(card.textContent).not.toMatch(/until|Kit pickup/);
    }
  });

  it('a single untitled schedule uses its date as the heading (as before)', () => {
    renderTimeline([run({ title: null })]);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('date:2026-12-09');
  });

  it('the per-schedule calendar toggle shows the word "Remind me", is named "Remind me: Add to Calendar", keeps aria-pressed, the full-selection contract and a 44 px target', () => {
    const onAdd = vi.fn();
    renderTimeline(
      [run({ id: 's1', isAddedToCalendar: true }), run({ id: 's2', title: 'Two', isAddedToCalendar: false })],
      { onAddToCalendar: onAdd },
    );
    const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[0]).toHaveClass('h-11', 'min-w-11');
    expect(buttons[0]).toHaveTextContent('Remind me');
    const word = screen.getAllByText('Remind me')[0];
    expect(word.parentElement).toHaveClass('text-xs', 'font-bold', 'border-2', 'border-ink', 'rounded-md');
    expect(word.parentElement?.className).toContain('aria-pressed:bg-brand');
    // WCAG 2.5.3: the visible word is the start of the accessible name.
    expect(buttons[0].getAttribute('aria-label')?.startsWith('Remind me')).toBe(true);
    fireEvent.click(buttons[1]);
    expect(onAdd).toHaveBeenLastCalledWith(['s1', 's2']);
    fireEvent.click(buttons[0]);
    expect(onAdd).toHaveBeenLastCalledWith([]);
  });

  it('the toggle always shows the visible word and its name starts with it (the label is required, rule A-11)', () => {
    renderTimeline([run()], { onAddToCalendar: vi.fn() });
    const button = screen.getByRole('button', { name: 'Remind me: Add to Calendar' });
    expect(button.textContent).toBe('Remind me');
    expect(screen.queryByRole('button', { name: 'Add to Calendar' })).toBeNull();
  });

  it('renders no toggle without onAddToCalendar', () => {
    renderTimeline([run()]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the location, performers, price and the timezone clarification for a moderator', () => {
    const onResolve = vi.fn();
    renderTimeline(
      [run({ location: 'Gedung Y', performers: 'Band A', ticketPrice: 'Rp 50.000', timezoneStatus: 'NEEDS_CLARIFICATION' })],
      { onResolveScheduleTimezone: onResolve },
    );
    expect(screen.getByRole('link', { name: /Gedung Y/ })).toBeInTheDocument();
    expect(screen.getByText('Band A')).toBeInTheDocument();
    expect(screen.getByText('Rp 50.000')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Asia/Jakarta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onResolve).toHaveBeenCalledWith('s1', 'Asia/Jakarta');
  });

  it('shows a place chip on a card only when the stage is somewhere else than the event, and then on its own row, as wide as its text', () => {
    const { container } = renderTimeline(
      [run({ id: 'same', location: 'Gedung Contoh' }), run({ id: 'none' }), run({ id: 'other', location: 'Taman Budaya' })],
      { place: 'Gedung Contoh', location: 'Gedung Contoh', hasEventLocation: true },
    );
    const addresses = container.querySelectorAll('address');
    expect(addresses).toHaveLength(1);
    expect(addresses[0]).toHaveTextContent('Taman Budaya');
    expect(addresses[0]).toHaveClass('w-fit', 'max-w-full');
    expect(addresses[0].closest('li')).toBe(screen.getAllByRole('listitem')[2]);
  });

  it('the climax row of a started or ended stage keeps its state badge next to the orange pill; only an upcoming one drops it', () => {
    renderTimeline([
      run({ id: 'r', stage: 'registration', title: 'Registration' }),
      run({ id: 'f', stage: 'event', title: 'Final', eventStartDate: '2026-12-09', eventEndDate: '2026-12-12' }),
    ]);
    const [, final] = screen.getAllByRole('listitem');
    expect(final).toHaveTextContent('Now');
    expect(final).toHaveTextContent('Main event');
  });

  it('puts the pills in a wrapping line beside the remind button and gives the title and the date line the full card width below', () => {
    renderTimeline([run({ stage: 'registration' })], { onAddToCalendar: vi.fn() });
    const card = screen.getByRole('listitem');
    const row = screen.getByText('Now').parentElement!.parentElement as HTMLElement;
    expect(row).toContainElement(screen.getByText('Registration'));
    expect(row).toContainElement(screen.getByRole('button', { name: /Remind me/ }));
    expect(row).not.toContainElement(screen.getByRole('heading', { level: 3 }));
    expect(card).toContainElement(screen.getByRole('heading', { level: 3 }));
    // The pills share one line and only wrap when they do not fit.
    expect(screen.getByText('Now').parentElement).toHaveClass('flex-wrap');
    expect(screen.getByText('Now').parentElement).not.toHaveClass('flex-col');
  });

  it('shows the no-schedules text without rows', () => {
    renderTimeline([]);
    expect(screen.getByText('No schedules available.')).toBeInTheDocument();
  });

  it.each([
    ['both dates missing', { eventStartDate: undefined, eventEndDate: undefined, displayStartDate: undefined, displayEndDate: undefined }],
    ['an invalid date', { eventStartDate: 'not-a-date', displayStartDate: undefined, displayEndDate: undefined, eventEndDate: undefined }],
  ])('a dummy row with %s never prints "undefined" or the raw value: it falls back to the plain date row', (_name, over) => {
    renderTimeline([run({ stage: 'registration', displayIsDummy: true, ...(over as Partial<ScheduleDetail>) })], { formatScheduleDate: () => 'plain date row' });
    const text = document.body.textContent ?? '';
    expect(text).toContain('plain date row');
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('Registration until');
  });
});

describe('EventScheduleTimeline month rows (Story 11.33 part B)', () => {
  const monthLabels = {
    ...labels,
    scheduleStatusThisMonth: 'This month',
    scheduleStatusMonthUpcoming: 'Upcoming',
    scheduleStatusMonthEnded: 'Ended',
    monthDateSentence: (m: string) => `The exact date has not been announced; planned for ${m}.`,
  } as unknown as EventDetailViewLabels;
  const may = (over: Partial<ScheduleDetail> = {}) =>
    run({ id: 'm1', title: 'May plan', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month', ...over });
  const renderMonth = (iso: string, schedules: ScheduleDetail[] = [may()], over: Partial<EventScheduleTimelineProps> = {}) =>
    renderTimeline(schedules, { labels: monthLabels, now: new Date(iso), onAddToCalendar: vi.fn(), ...over });

  it('shows the full sentence and no calendar toggle', () => {
    renderMonth('2027-04-20T05:00:00Z');
    expect(screen.getByText('The exact date has not been announced; planned for May 2027.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to Calendar/ })).toBeNull();
    expect(screen.queryByText('date:2027-05-01')).toBeNull();
  });

  it.each([
    ['the day before the month', '2027-04-30T10:00:00Z', 'Upcoming'],
    ['the first day', '2027-05-01T10:00:00Z', 'This month'],
    ['the last day', '2027-05-31T10:00:00Z', 'This month'],
    ['the day after', '2027-06-01T10:00:00Z', 'Ended'],
  ])('badge on %s reads %s, never Now', (_when, iso, text) => {
    renderMonth(iso);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText('Now')).toBeNull();
  });

  it('writes the long month name in the sentence (August: the short and the long name differ)', () => {
    renderMonth('2027-07-20T05:00:00Z', [may({ eventStartDate: '2027-08-01', eventEndDate: '2027-08-31' })]);
    expect(screen.getByText('The exact date has not been announced; planned for August 2027.')).toBeInTheDocument();
    cleanup();
    renderMonth('2027-07-20T05:00:00Z', [may({ eventStartDate: '2027-08-01', eventEndDate: '2027-08-31' })], { locale: 'id-ID' });
    expect(screen.getByText('The exact date has not been announced; planned for Agustus 2027.')).toBeInTheDocument();
  });

  it('Indonesian words: Akan Datang, Bulan ini, Berakhir', () => {
    const idLabels = { ...monthLabels, scheduleStatusThisMonth: 'Bulan ini', scheduleStatusMonthUpcoming: 'Akan Datang', scheduleStatusMonthEnded: 'Berakhir' } as unknown as EventDetailViewLabels;
    for (const [iso, text] of [['2027-04-01T00:00:00Z', 'Akan Datang'], ['2027-05-10T00:00:00Z', 'Bulan ini'], ['2027-07-01T00:00:00Z', 'Berakhir']] as const) {
      const { unmount } = renderMonth(iso, [may()], { labels: idLabels });
      expect(screen.getByText(text)).toBeInTheDocument();
      unmount();
    }
  });

  it('a month row is not tinted as running, even during its month', () => {
    renderMonth('2027-05-10T10:00:00Z');
    expect(screen.getByRole('listitem')).not.toHaveClass('bg-brand/35');
  });

  it('falls back to the plain badge words when the month words are not given', () => {
    renderMonth('2027-05-10T10:00:00Z', [may()], { labels: { ...monthLabels, scheduleStatusThisMonth: undefined } as unknown as EventDetailViewLabels });
    expect(screen.getByText('Upcoming')).toBeInTheDocument();
  });

  it('a day row beside a month row keeps its date, its toggle and its own badge', () => {
    renderMonth('2026-12-10T05:00:00Z', [run(), may()]);
    expect(screen.getByText('date:2026-12-09')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Add to Calendar/ })).toHaveLength(1);
    expect(screen.getByText('Now')).toBeInTheDocument();
  });

  it('a malformed month row (not a whole month) shows the normal date and badge, and still no toggle', () => {
    renderMonth('2026-12-10T05:00:00Z', [may({ eventStartDate: '2026-12-09', eventEndDate: '2026-12-12' })]);
    expect(screen.getByText('date:2026-12-09')).toBeInTheDocument();
    expect(screen.getByText('Now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to Calendar/ })).toBeNull();
  });

  it('without a sentence resolver a month row shows the normal date line', () => {
    renderMonth('2027-04-20T05:00:00Z', [may()], { labels: { ...monthLabels, monthDateSentence: undefined } as unknown as EventDetailViewLabels });
    expect(screen.getByText('date:2027-05-01')).toBeInTheDocument();
  });
});

describe('place pills show the distance (owner request 2026-12-24)', () => {
  const viewer = { latitude: -7.8, longitude: 110.36 };
  const withViewer = (ui: React.ReactElement) => <ViewerCoordinateProvider coordinate={viewer}>{ui}</ViewerCoordinateProvider>;
  const timeline = (schedules: ScheduleDetail[], over: Partial<EventScheduleTimelineProps> = {}) => (
    <EventScheduleTimeline
      schedules={schedules}
      labels={{ ...labels, distanceFromYouLabel: 'from your location' }}
      hasEventLocation
      location="Balai Contoh Yogyakarta"
      place="Balai Contoh Yogyakarta"
      now={NOW}
      viewerTimezone="UTC"
      locale="en-US"
      formatScheduleDate={() => '9 Dec'}
      {...over}
    />
  );

  it('the heading chip shows the event place distance and an item in another place shows its own', () => {
    const other = run({ id: 's2', location: 'Gedung Contoh B', locationDetails: { coordinates: { lat: -7.8 + 0.0432, lng: 110.36 } } });
    render(withViewer(timeline([other], { placeCoordinate: { lat: -7.8 + 0.0108, lng: 110.36 } })));
    const distances = Array.from(document.querySelectorAll('[data-place-distance]')).map((el) => el.textContent?.replace(/\s*from your location$/, ''));
    expect(distances).toEqual(['1.2 km', '5 km']);
  });

  it('without the viewer position, or without a coordinate, nothing is added', () => {
    const other = run({ id: 's2', location: 'Gedung Contoh B', locationDetails: { coordinates: null } });
    render(withViewer(timeline([other])));
    expect(document.querySelector('[data-place-distance]')).toBeNull();
    cleanup();
    const located = run({ id: 's3', location: 'Gedung Contoh B', locationDetails: { coordinates: { lat: -7.8, lng: 110.4 } } });
    render(timeline([located], { placeCoordinate: { lat: -7.8, lng: 110.4 } }));
    expect(document.querySelector('[data-place-distance]')).toBeNull();
  });
});
