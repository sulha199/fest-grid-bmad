import { describe, it, expect } from 'vitest';
import { mapEventToCardProps } from './map-event-to-card-props';
import type { EventListViewItem, EventListViewScheduleShape } from './EventListView.types';

// Story 16.10 (AC 13): the one card mapping. Fictional fixtures only.
const NOW = new Date('2026-06-01T05:00:00Z');

const day = (id: string, date: string, extra: Partial<EventListViewScheduleShape> = {}): EventListViewScheduleShape & { id: string } => ({
  id,
  isMainSchedule: false,
  isDisplay: true,
  eventStartDate: date,
  eventEndDate: date,
  displayStartDate: date,
  displayEndDate: date,
  ...extra,
});

const event: EventListViewItem = {
  id: 'e1',
  slug: 'fictional-fest',
  eventName: 'Fictional Fest',
  imageUrl: 'https://img.example/a.jpg',
  durableImageUrl: 'https://img.example/b.jpg',
  location: 'Fictional Hall',
  categories: ['MUSIC'],
  types: ['PERFORMANCE'],
  highlight: 'Free entry',
  schedules: [day('s1', '2026-06-10', { isMainSchedule: true, ticketPrice: 50, eventStartTime: '19:00' }), day('s2', '2026-06-03', { eventStartTime: '10:00' })],
};

describe('mapEventToCardProps', () => {
  it('maps an event to card props with the card chooser row, price from the main row and the image chain', () => {
    const labels = { loading: 'x' };
    const props = mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC', cardLabels: labels });
    expect(props).toMatchObject({
      eventName: 'Fictional Fest',
      startDate: '2026-06-03',
      startTime: '10:00',
      endDate: '2026-06-03',
      imageUrl: 'https://img.example/a.jpg',
      imageFallbackUrl: 'https://img.example/b.jpg',
      locationName: 'Fictional Hall',
      categories: ['MUSIC'],
      types: ['PERFORMANCE'],
      highlight: 'Free entry',
      priceFrom: 50,
      dummyDate: null,
      monthDate: null,
      prominentPoster: true,
      variant: 'masonry',
    });
    expect(props.labels).toBe(labels);
    expect('startTimeOnly' in props).toBe(false);
  });

  it('defaults for an event with nothing optional and no schedule', () => {
    const props = mapEventToCardProps({ id: 'x', slug: 'x', eventName: 'Bare', schedules: [] }, { now: NOW, viewerTimezone: undefined });
    expect(props).toMatchObject({ startDate: '', startTime: null, endDate: undefined, categories: [], types: [], priceFrom: undefined, dummyDate: null, monthDate: null, prominentPoster: false });
  });

  it('a given display row is used as it is, also when the chooser would pick another; null means no row', () => {
    const early = event.schedules[1];
    const late = event.schedules[0];
    const picked = mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC', displaySchedule: late });
    expect(picked.startDate).toBe('2026-06-10');
    expect(mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC' }).startDate).toBe(early.eventStartDate);
    const none = mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC', displaySchedule: null });
    expect(none.startDate).toBe('');
    expect(none.priceFrom).toBe(50);
  });

  it('startTimeOnly is passed on only when true', () => {
    expect(mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC', startTimeOnly: true }).startTimeOnly).toBe(true);
    expect('startTimeOnly' in mapEventToCardProps(event, { now: NOW, viewerTimezone: 'UTC', startTimeOnly: false })).toBe(false);
  });

  it('carries the dummy-date and month parts of the shown row', () => {
    const registration = day('r', '2026-06-20', { stage: 'registration', displayIsDummy: true, displayStartDate: '2026-06-05', displayEndDate: '2026-06-05' });
    const dummy = mapEventToCardProps({ ...event, schedules: [registration] }, { now: NOW, viewerTimezone: 'UTC' });
    expect(dummy.dummyDate).toEqual({ stage: 'registration', day: '2026-06-05', lastDay: '2026-06-05' });
    const month = day('m', '2026-07-01', { datePrecision: 'month', eventEndDate: '2026-07-31', displayEndDate: '2026-07-31' });
    const monthProps = mapEventToCardProps({ ...event, schedules: [month] }, { now: NOW, viewerTimezone: 'UTC' });
    expect(monthProps.monthDate).not.toBeNull();
  });
});
