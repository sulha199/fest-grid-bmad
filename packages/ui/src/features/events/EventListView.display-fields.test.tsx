/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventListView } from './EventListView';
import type { EventListViewItem } from './EventListView.types';

// Story 11.13 (AC 20): the list reads the derived display fields. EventCard is replaced by a probe so the
// test sees which date the list hands to the card; the real selectDisplaySchedule runs.
const cardProps = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock('./EventCard', () => ({
  EventCard: (props: Record<string, unknown>) => {
    cardProps.calls.push(props);
    return <div data-testid="card">{String(props.eventName)}</div>;
  },
}));

const baseProps = {
  emptyState: <div>Empty</div>,
  getCardProps: () => ({}),
  sentinelRef: vi.fn(),
  isFetchingNextPage: false,
  loadingMoreLabel: 'Loading more...',
  endOfListLabel: "You've reached the end of the list.",
} as const;

const future = '2999-01-01';

describe('EventListView — display fields (Story 11.13 AC 20)', () => {
  beforeEach(() => {
    cardProps.calls.length = 0;
  });

  it('drops rows with isDisplay === false and shows the flagged row', () => {
    const event: EventListViewItem = {
      id: '1',
      slug: 'one',
      eventName: 'One',
      schedules: [
        { isMainSchedule: false, isDisplay: false, eventStartDate: '2998-01-01', displayStartDate: null, displayEndDate: null },
        { isMainSchedule: true, isDisplay: true, eventStartDate: future, displayStartDate: future, displayEndDate: future },
      ],
    };
    render(<EventListView status="success" events={[event]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe(future);
  });

  it('shows the display date (a dummy date) instead of the real date when present', () => {
    const event: EventListViewItem = {
      id: '2',
      slug: 'two',
      eventName: 'Two',
      schedules: [
        {
          isMainSchedule: true,
          isDisplay: true,
          displayIsDummy: true,
          eventStartDate: '2999-03-01',
          eventEndDate: '2999-03-05',
          displayStartDate: '2999-02-01',
          displayEndDate: '2999-02-01',
        },
      ],
    };
    render(<EventListView status="success" events={[event]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2999-02-01');
    expect(cardProps.calls[0].endDate).toBe('2999-02-01');
  });

  it('keeps the real dates for a payload without the new fields (older cache)', () => {
    const event: EventListViewItem = {
      id: '3',
      slug: 'three',
      eventName: 'Three',
      schedules: [{ isMainSchedule: true, eventStartDate: future, eventEndDate: '2999-01-02' }],
    };
    render(<EventListView status="success" events={[event]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe(future);
    expect(cardProps.calls[0].endDate).toBe('2999-01-02');
  });

  it('renders an event with no flagged row without a date and without throwing', () => {
    const event: EventListViewItem = {
      id: '4',
      slug: 'four',
      eventName: 'Four',
      schedules: [{ isMainSchedule: false, isDisplay: false, eventStartDate: future }],
    };
    render(<EventListView status="success" events={[event]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('');
  });

  it('renders a payload whose every row is an event, flagged and displayed on its real dates exactly like the older payload (AD-58 Rule 4)', () => {
    const real = { isMainSchedule: true, eventStartDate: future, eventStartTime: '19:00:00', eventEndDate: '2999-01-02', eventEndTime: '22:00:00' };
    const flagged: EventListViewItem = {
      id: '5',
      slug: 'five',
      eventName: 'Five',
      schedules: [{ ...real, stage: 'event', isDisplay: true, displayIsDummy: false, displayStartDate: future, displayEndDate: '2999-01-02' }],
    };
    const older: EventListViewItem = { id: '5', slug: 'five', eventName: 'Five', schedules: [real] };
    render(<EventListView status="success" events={[flagged]} {...baseProps} />);
    render(<EventListView status="success" events={[older]} {...baseProps} />);
    const [withFields, withoutFields] = cardProps.calls;
    expect(withFields).toEqual(withoutFields);
  });
});

// Story 11.14: the flagged display schedule reaches the card as `dummyDate`.
describe('EventListView — dummyDate for the card (Story 11.14)', () => {
  beforeEach(() => {
    cardProps.calls.length = 0;
  });

  const eventWith = (stage: string, displayIsDummy: boolean): EventListViewItem => ({
    id: 'd1',
    slug: 'd1',
    eventName: 'Fictional',
    schedules: [
      {
        isMainSchedule: true,
        isDisplay: true,
        stage,
        displayIsDummy,
        eventStartDate: '2999-03-01',
        eventEndDate: '2999-03-05',
        displayStartDate: '2999-02-01',
        displayEndDate: null,
      },
    ],
  });

  it('passes the stage, the printed day and the last day of a flagged registration row', () => {
    render(<EventListView status="success" events={[eventWith('registration', true)]} {...baseProps} />);
    expect(cardProps.calls[0].dummyDate).toEqual({ stage: 'registration', day: '2999-03-05', lastDay: '2999-03-05' });
  });

  it('passes null for an event row and for an unflagged row', () => {
    render(<EventListView status="success" events={[eventWith('event', false), eventWith('registration', false)]} {...baseProps} />);
    expect(cardProps.calls[0].dummyDate).toBeNull();
    expect(cardProps.calls[1].dummyDate).toBeNull();
  });

  it('passes null for an event with no schedule', () => {
    render(<EventListView status="success" events={[{ id: 'n', slug: 'n', eventName: 'N', schedules: [] }]} {...baseProps} />);
    expect(cardProps.calls[0].dummyDate).toBeNull();
  });
});

// Story 11.14 review: the row choice follows the venue day for a flagged dummy-date row (UTC day alone is wrong near midnight).
describe('EventListView — row choice by the venue day (Story 11.14 review)', () => {
  beforeEach(() => {
    cardProps.calls.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const venue = (timezone: string): EventListViewItem => ({
    id: 'v1',
    slug: 'v1',
    eventName: 'Fictional',
    schedules: [
      {
        isMainSchedule: false,
        isDisplay: true,
        stage: 'registration',
        displayIsDummy: true,
        eventStartDate: '2026-11-01',
        eventEndDate: '2026-11-06',
        displayStartDate: '2026-11-01',
        displayEndDate: '2026-11-06',
        timezone,
        timezoneStatus: 'RESOLVED',
      },
      {
        isMainSchedule: true,
        isDisplay: true,
        stage: 'event',
        displayIsDummy: false,
        eventStartDate: '2026-11-20',
        eventEndDate: '2026-11-20',
        displayStartDate: '2026-11-20',
        displayEndDate: '2026-11-20',
        timezone,
        timezoneStatus: 'RESOLVED',
      },
    ],
  });

  it('east of UTC: once the venue day is over the card shows the event row, not the dummy date', () => {
    vi.useFakeTimers({ now: new Date('2026-11-06T20:00:00Z'), toFake: ['Date'] });
    render(<EventListView status="success" events={[venue('Asia/Jakarta')]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2026-11-20');
    expect(cardProps.calls[0].dummyDate).toBeNull();
  });

  it('west of UTC: the flagged row stays through the whole venue day although the UTC day has turned', () => {
    vi.useFakeTimers({ now: new Date('2026-11-07T03:00:00Z'), toFake: ['Date'] });
    render(<EventListView status="success" events={[venue('America/Los_Angeles')]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2026-11-01');
    expect(cardProps.calls[0].dummyDate).toEqual({ stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' });
  });
});

// Story 11.33 part B: a `month` display row reaches the card as `monthDate`; a `day` row passes null.
describe('EventListView — monthDate for the card (Story 11.33 part B)', () => {
  beforeEach(() => {
    cardProps.calls.length = 0;
  });

  const monthEvent = (over: Record<string, unknown> = {}): EventListViewItem => ({
    id: 'm1',
    slug: 'm1',
    eventName: 'Fictional month',
    schedules: [
      {
        isMainSchedule: true,
        isDisplay: true,
        stage: 'event',
        datePrecision: 'month',
        eventStartDate: '2999-05-01',
        eventEndDate: '2999-05-31',
        displayStartDate: '2999-05-01',
        displayEndDate: '2999-05-31',
        ...over,
      },
    ],
  });

  it('passes the stage, the first day and the last day of a month row, and no dummy label', () => {
    render(<EventListView status="success" events={[monthEvent()]} {...baseProps} />);
    expect(cardProps.calls[0].monthDate).toEqual({ stage: 'event', month: '2999-05-01', lastDay: '2999-05-31' });
    expect(cardProps.calls[0].dummyDate).toBeNull();
  });

  it('passes null for a day row, a missing precision, a malformed month row and an event with no schedule', () => {
    render(
      <EventListView
        status="success"
        events={[
          monthEvent({ datePrecision: 'day' }),
          monthEvent({ datePrecision: undefined }),
          monthEvent({ eventEndDate: '2999-05-20', displayEndDate: '2999-05-20' }),
          { id: 'n', slug: 'n', eventName: 'N', schedules: [] },
        ]}
        {...baseProps}
      />,
    );
    for (const call of cardProps.calls) expect(call.monthDate).toBeNull();
  });
});
