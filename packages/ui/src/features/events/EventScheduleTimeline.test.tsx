import React from 'react';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventScheduleTimeline, type EventScheduleTimelineProps } from './EventScheduleTimeline';
import type { EventDetailViewLabels, ScheduleDetail } from './EventDetailView.types';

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

  it.each([
    ['NOW', run(), 'Now'],
    ['UPCOMING', run({ eventStartDate: '2026-12-20', eventEndDate: '2026-12-21' }), 'Upcoming'],
    ['ENDED', run({ eventStartDate: '2026-12-01', eventEndDate: '2026-12-02' }), 'Ended'],
  ])('badge text for %s is words, not colour alone', (_state, schedule, text) => {
    renderTimeline([schedule]);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('the running card has the card background, no tint, keeps its border, and its details are muted like the others (Z3, 2026-12-18)', () => {
    renderTimeline([run(), run({ id: 's2', title: 'Later', eventStartDate: '2026-12-20', eventEndDate: '2026-12-21' })]);
    const [running, later] = screen.getAllByRole('listitem');
    expect(running.className).toContain('border-primary/30');
    expect(later.className).not.toContain('border-primary/30');
    for (const card of [running, later]) {
      expect(card).toHaveClass('bg-card');
      expect(card.className).not.toContain('bg-primary');
    }
    const details = (card: HTMLElement) => card.querySelector('div.flex.flex-col.gap-2.text-sm') as HTMLElement;
    expect(details(running)).toHaveClass('text-muted-foreground');
    expect(details(running).className).toBe(details(later).className);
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

  it('the per-schedule calendar toggle shows the word "Remind me" (10 px, rule A-11), is named "Remind me: Add to Calendar", keeps aria-pressed, the full-selection contract and a 44 px target', () => {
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
    expect(word).toHaveClass('text-[10px]', 'font-medium', 'text-muted-foreground');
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
