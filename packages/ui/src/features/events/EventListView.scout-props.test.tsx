/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { EventListView } from './EventListView';
import type { EventListViewItem } from './EventListView.types';

// Story 16.10 (AC 13): `getDisplaySchedule` and `startTimeOnly` reach the card mapping; a caller's own props still win.
const cardProps = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock('./EventCard', () => ({
  EventCard: (props: Record<string, unknown>) => {
    cardProps.calls.push(props);
    return <div data-testid="card">{String(props.eventName)}</div>;
  },
}));

const base = { emptyState: <div>Empty</div>, sentinelRef: vi.fn(), isFetchingNextPage: false, loadingMoreLabel: 'Loading', endOfListLabel: 'End' } as const;
const row = (id: string, date: string) => ({ id, isMainSchedule: false, isDisplay: true, eventStartDate: date, eventEndDate: date, displayStartDate: date, displayEndDate: date });
const event: EventListViewItem = { id: '1', slug: 'one', eventName: 'One', schedules: [row('a', '2033-06-10'), row('b', '2033-06-12')] };

describe('EventListView getDisplaySchedule and startTimeOnly (Story 16.10)', () => {
  it('uses the row the caller gives and passes startTimeOnly on', () => {
    cardProps.calls.length = 0;
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({})} viewerTimezone="UTC" getDisplaySchedule={(e) => e.schedules[1]} startTimeOnly />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-12');
    expect(cardProps.calls[0].startTimeOnly).toBe(true);
  });

  it('without them each card chooses its own row and gets no startTimeOnly', () => {
    cardProps.calls.length = 0;
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({})} viewerTimezone="UTC" />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-10');
    expect('startTimeOnly' in cardProps.calls[0]).toBe(false);
  });

  it('the caller own card props win over the mapping', () => {
    cardProps.calls.length = 0;
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({ eventName: 'Mine', startTimeOnly: false })} viewerTimezone="UTC" startTimeOnly />);
    expect(cardProps.calls[0].eventName).toBe('Mine');
    expect(cardProps.calls[0].startTimeOnly).toBe(false);
  });

  it('the clock a caller hands in (`now`) decides the row each card chooses, not a fresh clock (review round 2)', () => {
    cardProps.calls.length = 0;
    // Real clock: far before both rows, so a fresh clock would choose row a (06-10). With `now` after row a, row b (06-12) is chosen.
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({})} viewerTimezone="UTC" now={new Date('2033-06-11T12:00:00Z')} />);
    expect(cardProps.calls[0].startDate).toBe('2033-06-12');
  });

  it('hands the same clock to the card itself (`now` prop), and none when the caller gave none (review round 3)', () => {
    cardProps.calls.length = 0;
    const clock = new Date('2033-06-11T12:00:00Z');
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({})} viewerTimezone="UTC" now={clock} />);
    expect(cardProps.calls[0].now).toBe(clock);
    cardProps.calls.length = 0;
    render(<EventListView {...base} status="success" events={[event]} getCardProps={() => ({})} viewerTimezone="UTC" />);
    expect('now' in cardProps.calls[0]).toBe(false);
  });
});
