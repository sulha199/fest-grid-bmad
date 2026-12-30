import { MouseEventHandler } from 'react';
import type { DayOfWeek as DomainDayOfWeek } from '@festgrid/domain/events';

export interface EventCardLabels {
  loading?: string;
  favoriteToggle?: string;
  /** Label shown before the starting price (e.g. "From"). Defaults to "From" if not provided. */
  priceFrom?: string;
  /** Translated display label per event type enum member, keyed by the raw enum value (e.g. { FESTIVAL: 'Festival' }). Falls back to the raw value if a key is missing. */
  typeLabels?: Record<string, string>;
  /** Translated display label per event category enum member, keyed by the raw enum value (e.g. { MUSIC: 'Music' }). Falls back to the raw value if a key is missing. */
  categoryLabels?: Record<string, string>;
  today?: string;
  tomorrow?: string;
  yesterday?: string;
  /** Status badge (masonry variant) — event has already ended. Default: "Ended". */
  statusEnded?: string;
  /** Status badge (masonry variant) — event has started and does not end today. Default: "Now" (shortened from "Happening Now" by Story 1.i1l, per DESIGN.md § event_card_status_badge). */
  statusHappeningNow?: string;
  /** Status badge (masonry variant) — event has started, ends today, and no end time is known. Default: "Ends Today". */
  statusEndsToday?: string;
  /** Status badge (masonry variant) — event has started, ends today, AND the end time is known. `{time}` is replaced with the formatted end time. Default: "Ends {time}". */
  statusEndsAt?: string;
  /** Status badge (masonry variant) — event starts later today. `{n}` is replaced with the hour count. Default: "In {n} hour(s)". */
  statusInHours?: string;
  /** Status badge (masonry variant) — event starts 7-13 days out. `{n}` is replaced with the day count. Default: "In {n} days". */
  statusInDays?: string;
  /** Status badge (masonry variant) — event starts 14+ days out. Default: "Upcoming". */
  statusUpcoming?: string;
  /**
   * Story 11.14: the short dummy-date label of a flagged schedule ("Reg. by Nov 6" / "Daftar s/d 6 Nov"), resolved by the caller from its translations like
   * `EventDetailView`'s `dummyDateSentence`: `(stage, date)` where `date` is the card's own short day and month for the locale. Returns `null` for a stage with no label.
   * Absent: the card has no English text of its own for it and shows its normal date line.
   */
  dummyDateLabel?: (stage: string, date: string) => string | null;
  /** Story 11.33 part B: the pill text while the month of a `month` row is running ("This month" / "Bulan ini"). Default: "This month". */
  statusThisMonth?: string;
  /**
   * Story 11.33 part B: the short label of a `month` row ("May 2027 · date TBC" / "Mei 2027 · tgl menyusul"; a stage other than `event` and `other`
   * puts its stage word first), resolved by the caller from its translations: `(stage, month)` where `month` is the short month and year for the locale.
   * Absent: the card shows its normal date line.
   */
  monthDateLabel?: (stage: string, month: string) => string | null;
  /** Story 11.33 part B: the full sentence read to a screen reader for a `month` row; `month` is the long month and year ("May 2027"). */
  monthDateSentence?: (month: string) => string;
  /** Story 15.8: the one item of the card's three-dot menu. Default: "Not interested". */
  notInterestedMenuItem?: string;
  /** Story 15.8: the accessible name of the card's three dots. Default: "More actions for this event". */
  notInterestedCardMenuLabel?: string;
  /** TILL sub-badge (masonry variant) prefix, e.g. "till 6:00 PM" or bare "till". Default: "till". */
  tillLabel?: string;
  /**
   * Nearby badge (masonry variant) text, rendered only when the caller-supplied distance is
   * below `nearbyBadgeThreshold` (`DESIGN.md`'s corrected `< 8`km gate, Story 1.i1i). Resolver
   * FUNCTION, not a static string (BUG-049, AC-NEARBY-1/2/3) — the distance is only known once
   * `distanceKm` resolves, exactly like `moreLabel`/`multiDaySegmentLabel`. Defaults to
   * `formatNearbyBadgeDistance` (`>=2km` → no decimal, e.g. "5 km"; `<2km` → 1 decimal, e.g.
   * "1.2 km").
   */
  nearbyBadge?: (distanceKm: number) => string;
  /**
   * Repeat badge (Story 1.3k AC6) aria-label/tooltip text resolver, invoked with the schedule's
   * translated matching weekday labels in order. Falls back to `EventCardRepeatBadge`'s own
   * `Repeats on ${dayLabels.join(', ')}` default when omitted.
   */
  repeatBadgeAriaLabel?: (dayLabels: string[]) => string;
  /** Story 1.3k (AC9) — translated weekday labels for the repeat badge, keyed by `DayOfWeek` enum member name. */
  dayOfWeekLabels?: Record<string, string>;
}

export interface EventCardProps {
  /** Optional layout variant */
  variant?: 'masonry';

  /** The name of the event (required) */
  eventName: string;
  
  /** The primary schedule's start date/time (required) */
  startDate: Date | string;

  /** Optional starting time of day */
  startTime?: string | null;

  /** Optional explicit locale for formatting the date. If omitted, falls back to the nearest ancestor ScopedLocaleProvider's locale (see useScopedLocale/ScopedLocaleProvider in packages/ui/src/hooks), or that hook's default if none is present. */
  locale?: string;

  /** Optional explicit IANA timezone (e.g. 'Asia/Jakarta') for formatting the date. If omitted, falls back to the nearest ancestor ScopedLocaleProvider's timezone (see useScopedTimezone/ScopedLocaleProvider), or the runtime's default timezone if none is present/set. */
  timezone?: string;
  /**
   * The event's own IANA timezone (already vetted by `resolveScheduleTimezone`, i.e. RESOLVED only):
   * the zone this card's start/end date and time -- and a date with no time, as 00:00 -- are
   * expressed in. Beaten only by an explicit `timezone` prop; beats the ambient provider timezone.
   */
  eventTimezone?: string;

  /** Optional URL for the event image */
  imageUrl?: string;

  /**
   * BUG-042 (AC-IMG-1): optional fallback URL (`durableImageUrl`) tried once, in order, after
   * `imageUrl` is missing or errors — the same `imageUrl -> imageFallbackUrl -> reserved-blank`
   * chain `EventImage.tsx` already implements. Omitted/null callers keep today's single-URL
   * behavior (fails straight to the reserved-blank/favorite-badge fallback).
   */
  imageFallbackUrl?: string | null;

  /** Optional explicit alt text for the image. If not provided, it will be auto-derived from eventName */
  imageAlt?: string;

  /** Boolean to indicate if the component is in a loading skeleton state */
  loading?: boolean;

  /** Optional location name to display */
  locationName?: string;

  /** The event's category enum members. The grid card shows the first one as a tilted pastel pill on the image (neobrutalist redesign, owner decision 2026-12-20, reversing FIND-053); the label comes from `labels.categoryLabels`. */
  categories?: string[];

  /**
   * Story 11.14: set when the displayed schedule is a flagged dummy date (`getDummyDateLabelParts` of `@festgrid/domain/events`; `EventListView` derives it).
   * While `labels.dummyDateLabel` yields a label and the last day (`lastDay`, `YYYY-MM-DD`, venue zone) is not over, the label replaces the date part of the
   * mono line and the status pill says "Upcoming". After the last day the card shows its normal date line and pill.
   */
  dummyDate?: { stage: string; day: string; lastDay: string } | null;

  /**
   * Story 11.33 part B: set when the displayed schedule is a `month` row (`getMonthDateParts` of `@festgrid/domain/events`; `EventListView` derives it):
   * `month` is its first day (`YYYY-MM-01`), `lastDay` its last. While `labels.monthDateLabel` yields a label it replaces the date part of the mono line
   * (before a dummy-date label) and the pill follows `getMonthRowStatus`. A `day` row passes nothing.
   */
  monthDate?: { stage: string; month: string; lastDay: string } | null;

  /** The stored card highlight (`events.highlight`, Story 11.13), shown whole in the card footer with an ellipsis when it does not fit. Absent: the footer shows only the arrow. */
  highlight?: string | null;
  /**
   * The kind of the stored highlight (`HighlightKind`: `PRIZE`, `PROMO`, `FREE`, ...), which picks the icon before the footer text like the owner prototype's
   * per-event icon (a trophy for a prize, a ticket for a free entry, a microphone for performers). Absent or unknown: the neutral sparkle. The list
   * documents do not request the kind yet (it needs a stored column), so until they do every card shows the neutral icon.
   */
  highlightKind?: string | null;

  /** Accepted for backward compatibility, currently unused: FIND-053 removed `variant='standard'`
   * (its only renderer) without removing the prop itself -- see the deferred-work entry. */
  types?: string[];

  /** Accepted for backward compatibility, currently unused: FIND-053 removed `variant='standard'`
   * (its only renderer) without removing the prop itself -- see the deferred-work entry. */
  priceFrom?: string | number;

  /** Optional visual state for deferred unfavorite flows where removal is pending confirmation */
  pendingRemoval?: boolean;

  /** Reserved slot for favorite state. When onFavoriteToggle is provided, a heart icon/button is rendered */
  isFavorited?: boolean;

  /** Optional count of favorites for the event */
  favoriteCount?: number;

  isGreyedOut?: boolean;

  /** Callback when the favorite button is toggled. Must be provided to render the favorite control */
  onFavoriteToggle?: MouseEventHandler<HTMLButtonElement>;

  /**
   * Story 15.8 (UX "Not interested"): when given, the card draws three dots at the right of the status-pill row, a sibling of the card link, with one
   * item (`labels.notInterestedMenuItem`). The caller decides who sees it (signed in, the default list, the server switch); absent: nothing is drawn.
   */
  onNotInterested?: () => void;

  /** Optional href to make the entire card a link */
  href?: string;

  /** Optional onClick handler for the card root */
  onClick?: MouseEventHandler<HTMLElement>;

  /** Optional label overrides for internally-rendered microcopy (i18n-readiness) */
  labels?: EventCardLabels;

  /** Optional absolutely-positioned status badge slot */
  statusBadge?: React.ReactNode;

  /** Optional end date of the primary schedule. Absent `endDate` is treated as "ends same day as start" for the masonry TILL badge (AC14) and status badge (AC15) computations. */
  endDate?: Date | string | null;

  /** Optional end time of the primary schedule */
  endTime?: string | null;

  /** Accepted for callers, no longer changes the card: the neobrutalist redesign (2026-12-20) has one layout for every card. Was the enlarged-poster treatment of PRD §3.16. */
  prominentPoster?: boolean;

  /** Caller-computed distance in kilometers from the viewer to this event (client-side geolocation math — EventCard performs no location/distance logic itself). The grid card shows it as text in the date row ("4.8 km") whenever it is a known, non-negative number. Omit/null when the viewer has not granted location permission. */
  distanceKm?: number | null;

  /**
   * Story 16.10 (owner 2026-12-30): the card sits under a day heading, so the date part of the mono line is the start time (in the schedule's
   * zone; empty when there is none) instead of the date. A flagged dummy-date row shows its label in that place while the label is active, else
   * nothing (never the stage date as a start time). The month label, the status pill and every other behaviour are unchanged.
   */
  startTimeOnly?: boolean;

  /**
   * Story 16.10 (review round 3): the clock this card reads for its status pill, its "till" line and the day arithmetic. A list that groups
   * its cards by day (the Scout page) hands in the one `now` it grouped with, so the heading and the card share one INSTANT. Absent: the card
   * reads its own `new Date()` once per render, as always. It fixes the instant only: the card still counts days in the event's own zone
   * (`eventTimezone`), the heading in the viewer's zone, so the two can name different days for an event far from the viewer.
   */
  now?: Date;

  /** Accepted for callers, currently unused: the grid card no longer has a separate Nearby badge (the distance is plain text in the date row). */
  nearbyBadgeThreshold?: number;

  /**
   * Story 1.3k (AC6) — the weekdays the displayed schedule actually occurs on. Already mapped
   * to `packages/domain`'s own `DayOfWeek` enum by the caller (`apps/web/src/lib/day-of-week-
   * mapping.ts`) — `EventCard` never imports the GraphQL-generated enum directly (AD-19 Rule
   * 2/3). Renders the repeat badge only when non-empty.
   */
  applicableDaysOfWeek?: DomainDayOfWeek[] | null;
}
