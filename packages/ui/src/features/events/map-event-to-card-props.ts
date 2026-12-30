import { selectDisplaySchedule, selectCardDisplaySchedule, resolveScheduleTimezone, getDummyDateLabelParts, getMonthDateParts } from '@festgrid/domain/events';
import type { EventCardLabels, EventCardProps } from './EventCard.types';
import type { EventListViewItem, EventListViewScheduleShape } from './EventListView.types';

export interface MapEventToCardPropsOptions {
  /** The clock of the render (the caller reads it once; this function never reads the clock). */
  now: Date;
  /**
   * The viewer's IANA zone, the zone of "today" for choosing the row a card shows (Story 16.2). A REQUIRED key so a new consumer cannot lose it
   * silently (deferred item closed by Story 16.10); a caller that has no zone says so with `undefined` (the UTC day).
   */
  viewerTimezone: string | undefined;
  cardLabels?: EventCardLabels;
  /**
   * Story 16.10: the schedule row the card shows. Given (also `null`: no row), it is used as it is; absent, the card chooses its own row
   * (`selectCardDisplaySchedule`). The Scout list passes the row its day heading was made from, so heading and card agree.
   */
  displaySchedule?: EventListViewScheduleShape | null;
  /** Story 16.10: passed to the card (`EventCardProps.startTimeOnly`). */
  startTimeOnly?: boolean;
  /**
   * Story 16.10 (review round 3): hand THIS clock to the card (`EventCardProps.now`) too, not only to the row choice. Absent: the card reads its
   * own clock, so every existing call maps to the same props as before.
   */
  cardClock?: Date;
}

/**
 * The ONE mapping from a list event to `EventCard` props (moved out of `EventListView.tsx` by Story 16.10, no behaviour change: a caller's own
 * props are merged over this result by the caller). Both the list view and the Scout page use it; no second copy exists.
 */
export function mapEventToCardProps(event: EventListViewItem, options: MapEventToCardPropsOptions): EventCardProps {
  const { now, viewerTimezone, cardLabels, displaySchedule: givenSchedule, startTimeOnly, cardClock } = options;
  // Story 2.7 — prefer the next-upcoming schedule for display (falling back to the main schedule, then the first schedule), instead of
  // always preferring the main schedule.
  // Story 11.14: the row choice follows the venue day for a flagged dummy-date row (`selectCardDisplaySchedule`).
  // Story 16.2 (AD-70 rule 3): `viewerTimezone` is the viewer's day the list is sorted by, so the card shows the date of its place in the list.
  const displaySchedule =
    givenSchedule !== undefined ? givenSchedule : selectCardDisplaySchedule(event.schedules ?? [], now, viewerTimezone, selectDisplaySchedule);
  // Story 2.7 — the display schedule drives the shown date, but price (and by extension any other main-schedule-only field this pattern is
  // applied to) inherits from the main schedule when the picked schedule lacks it (sub-schedules are typically sparser than the main schedule
  // for AI/poster-extracted events).
  const mainSchedule = event.schedules?.find((s) => s.isMainSchedule) ?? null;

  return {
    eventName: event.eventName,
    startDate: displaySchedule?.displayStartDate ?? displaySchedule?.eventStartDate ?? '',
    startTime: displaySchedule?.eventStartTime ?? null,
    endDate: displaySchedule?.displayEndDate ?? displaySchedule?.eventEndDate ?? undefined,
    endTime: displaySchedule?.eventEndTime ?? null,
    // The displayed schedule's own timezone (RESOLVED only): its date/time -- and a date with no time, 00:00 -- are in the venue's zone, not the viewer's.
    eventTimezone: resolveScheduleTimezone(displaySchedule),
    imageUrl: event.imageUrl ?? undefined,
    // BUG-042 (AC-IMG-1): the imageUrl -> imageFallbackUrl retry chain's second URL — this single derivation point also fixes the Archive page,
    // which routes through this same EventListView/getCardProps composition (no separate Archive mapper).
    imageFallbackUrl: event.durableImageUrl ?? undefined,
    locationName: event.location ?? undefined,
    categories: event.categories ?? [],
    // Owner decision 2026-12-20 (neobrutalist grid card): the stored card highlight, shown in the card footer.
    highlight: event.highlight ?? undefined,
    types: event.types ?? [],
    priceFrom: displaySchedule?.ticketPrice ?? mainSchedule?.ticketPrice ?? undefined,
    // Story 11.14: the flagged dummy-date label parts of the displayed schedule (`null` for an `event`/`other` or unflagged row).
    dummyDate: displaySchedule ? getDummyDateLabelParts(displaySchedule) : null,
    // Story 11.33 part B: the month parts of a `month` row (`null` for a `day` row); the card gives them priority over `dummyDate`.
    monthDate: displaySchedule ? getMonthDateParts(displaySchedule) : null,
    // Story 1.3k (AC6) — passed through to `EventCard`'s repeat badge.
    applicableDaysOfWeek: displaySchedule?.applicableDaysOfWeek ?? undefined,
    // A durable copy (sharp) or a face-blurred durable thumbnail (Story 3.6n2) always selects the prominent card (an empty string is "no copy").
    // Which image it shows is the server's call (`resolveServedImageUrl`) with `imageFallbackUrl` as the retry.
    prominentPoster: !!(event.durableImageUrl || event.durableThumbnailUrl),
    labels: cardLabels,
    variant: 'masonry' as const,
    ...(startTimeOnly ? { startTimeOnly: true } : {}),
    ...(cardClock ? { now: cardClock } : {}),
  };
}
