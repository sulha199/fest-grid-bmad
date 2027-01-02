import type { ReactElement, ReactNode } from 'react';
import type { DayOfWeek as DomainDayOfWeek } from '@festgrid/domain/events';
import { EventCardLabels, EventCardProps } from './EventCard.types';

export interface EventListViewScheduleShape {
  isMainSchedule: boolean;
  eventStartDate: string;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  eventEndTime?: string | null;
  ticketPrice?: string | number | null;
  locationDetails?: { coordinates?: { lat: number; lng: number } | null } | null;
  /**
   * Story 1.3k (AC6) — the weekdays this schedule actually occurs on. Already mapped to
   * `packages/domain`'s own `DayOfWeek` enum by the caller (AD-19 Rule 2/3). Unset/empty means
   * the schedule occurs on every day of its span (legacy/default behavior).
   */
  applicableDaysOfWeek?: DomainDayOfWeek[] | null;
  /** The schedule's own IANA timezone + confirmation status; used only when `RESOLVED` (`resolveScheduleTimezone`). */
  timezone?: string | null;
  timezoneStatus?: string | null;
  /**
   * Story 11.13 (AD-58): the derived display fields of `Schedule`. Optional: an older cached payload lacks them
   * (then every row counts and the real dates are used). `isDisplay === false` rows never reach a list or the calendar.
   */
  stage?: string | null;
  isDisplay?: boolean | null;
  displayStartDate?: string | null;
  displayEndDate?: string | null;
  displayIsDummy?: boolean | null;
  /** Story 11.33 part B: `day` or `month` (the `Schedule.datePrecision` enum value, lower case); absent means `day`. */
  datePrecision?: string | null;
}

export interface EventListViewItem {
  id: string;
  slug: string;
  eventName: string;
  imageUrl?: string | null;
  durableImageUrl?: string | null;
  durableThumbnailUrl?: string | null;
  location?: string | null;
  categories?: string[] | null;
  /** The stored card highlight (`events.highlight`), shown in the card footer. */
  highlight?: string | null;
  types?: string[] | null;
  schedules: EventListViewScheduleShape[];
}

export interface EventListViewProps<TEvent extends EventListViewItem> {
  status: 'loading' | 'error' | 'success';
  events: TEvent[];
  errorMessage?: string;
  errorDetail?: string;
  emptyState: ReactNode;
  getCardProps: (event: TEvent) => Partial<EventCardProps>;
  /**
   * Story 15.7: wraps each rendered card (the page puts a per-card observer there). Generic: no analytics here. Omitted, the card renders
   * as before.
   */
  cardWrapper?: (event: TEvent, card: ReactElement) => ReactNode;
  cardLabels?: EventCardLabels;
  sentinelRef: (node: Element | null) => void;
  isFetchingNextPage: boolean;
  /**
   * Story 15.3: `false` leaves out the infinite-scroll sentinel and the end-of-list line, for a page that stacks several lists (the History
   * page, one per day) and puts the sentinel under the last only. Default `true`: every other page is unchanged.
   */
  showListFooter?: boolean;
  hasNextPage?: boolean; // whether there are more pages to load (BUG-031 fix: show end-of-list indicator)
  loadingMoreLabel: string;
  /** The line under the last card once every page is loaded (AC 14: every string in en and id, so the caller passes it). */
  endOfListLabel: string;
  skeletonCount?: number; // default 6
  className?: string;
  /**
   * Story 16.2 (AD-70 rule 3, contracts 6.4): the viewer's IANA zone (the page's `useViewerTimezoneState()` / `useViewerTimezone()` value). It
   * is the zone of "today" for choosing which schedule a card shows, so the date on a card is the date the list is sorted by (the server counts
   * the same viewer day). Every page that renders the list passes it (`event-list-view-viewer-timezone.ratchet.test.ts`). It is NOT read from
   * `useScopedTimezone()`: no page sets that zone. Absent: the UTC day, as before the story.
   */
  viewerTimezone?: string;
  /**
   * Story 16.10 (owner 2026-12-30): the schedule row a card shows, handed to `mapEventToCardProps`. The Scout list passes the row its day
   * heading was made from. Absent: each card chooses its own row, as before.
   */
  getDisplaySchedule?: (event: TEvent) => EventListViewScheduleShape | null;
  /** Story 16.10: handed to each card (`EventCardProps.startTimeOnly`): the mono line shows the start time in place of the date. */
  startTimeOnly?: boolean;
  /**
   * Story 16.10 (review round 2): the clock the cards are mapped with. A caller that also groups the events by day (the Scout page) passes
   * the one `now` it grouped with: it decides the row each card chooses AND is handed to the card (`EventCardProps.now`), so a heading and the card under it read one instant. Default: a fresh `new Date()` per card.
   */
  now?: Date;
}
