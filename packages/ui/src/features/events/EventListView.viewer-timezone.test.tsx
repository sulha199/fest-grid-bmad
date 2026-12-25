/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventListView } from './EventListView';
import type { EventListViewItem } from './EventListView.types';
import { ScopedLocaleProvider } from '../../hooks/useScopedLocale';

// Story 16.2 (AD-70 rule 3, AC 4): the date a card shows is the date of the viewer's day, given by the `viewerTimezone` prop. EventCard is
// replaced by a probe so the test sees the date the list hands to the card; the real chooser runs.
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
} as const;

const day = (id: string, date: string, main = false) => ({
  isMainSchedule: main,
  isDisplay: true,
  eventStartDate: date,
  eventEndDate: date,
  displayStartDate: date,
  displayEndDate: date,
  id,
});

// One schedule ended on 2033-06-10, a later one is on 2033-06-12.
const event: EventListViewItem = {
  id: '1',
  slug: 'one',
  eventName: 'One',
  schedules: [day('ended', '2033-06-10', true), day('later', '2033-06-12')] as unknown as EventListViewItem['schedules'],
};

describe('EventListView — the viewer timezone (Story 16.2)', () => {
  beforeEach(() => {
    cardProps.calls.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('just after local midnight in Asia/Jakarta the card shows the later schedule; with no zone (UTC day) the earlier one', () => {
    // 2033-06-10T17:00:00Z is 2033-06-11 00:00 in Jakarta (UTC+7) and still 2033-06-10 in UTC.
    vi.setSystemTime(new Date('2033-06-10T17:00:00Z'));
    render(<EventListView status="success" events={[event]} viewerTimezone="Asia/Jakarta" {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-12');

    cardProps.calls.length = 0;
    render(<EventListView status="success" events={[event]} {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-10');
  });

  it('just before local midnight in Asia/Jakarta the card still shows the earlier schedule', () => {
    vi.setSystemTime(new Date('2033-06-10T16:59:59Z'));
    render(<EventListView status="success" events={[event]} viewerTimezone="Asia/Jakarta" {...baseProps} />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-10');
  });

  it('does not read the zone from the scoped provider: a provider zone with no prop counts the UTC day', () => {
    vi.setSystemTime(new Date('2033-06-10T17:00:00Z'));
    render(
      <ScopedLocaleProvider locale="en-US" timezone="Asia/Jakarta">
        <EventListView status="success" events={[event]} {...baseProps} />
      </ScopedLocaleProvider>
    );
    expect(cardProps.calls[0].startDate).toBe('2033-06-10');
  });
});
