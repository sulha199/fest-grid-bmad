import type { Ref, RefObject, ReactNode } from 'react';
import type { EventTiersSectionProps } from './EventTiersSection.types';
import type { DayOfWeek as DomainDayOfWeek } from '@festgrid/domain/events';
import type { EventStatusLabels } from './format-event-date';

/**
 * One organizer link of an event as the page may know it (Story 12.4 part B, AD-57 Rule 3): an opaque public id, the safe label and the
 * destination host. The destination URL is never part of it; the anchor points at the first-party `/go/{id}` route.
 */
export interface EventDetailLink {
  id: string;
  label?: string | null;
  host?: string | null;
}

/**
 * Represents the details of a single schedule for an event.
 * All fields are optional except for the start date.
 */
export interface ScheduleDetail {
  id: string;
  eventStartDate: string;
  eventEndDate?: string | null;
  eventStartTime?: string | null;
  eventEndTime?: string | null;
  timezone?: string | null;
  timezoneStatus?: 'RESOLVED' | 'NEEDS_CLARIFICATION' | null;
  title?: string | null;
  performers?: string | null;
  location?: string | null;
  /** Place-name keywords for the map search, specific to general (slice 1 `locationKeywords`). */
  locationKeywords?: string[] | null;
  ticketPrice?: string | null;
  locationDetails?: {
    coordinates?: { lat: number; lng: number } | null;
    confidence?: number | null;
    matchType?: string | null;
  } | null;
  isAddedToCalendar?: boolean;
  /**
   * Story 11.13 (AD-58): the derived display fields of `Schedule`. Optional: an older cached payload lacks them
   * (then every row counts and the real dates are used). `isDisplay === false` rows never reach a list or the calendar.
   */
  stage?: string | null;
  isDisplay?: boolean | null;
  displayStartDate?: string | null;
  displayEndDate?: string | null;
  displayIsDummy?: boolean | null;
  /** Story 11.33 part B: `day` or `month` (absent means `day`). A `month` row shows the sentence and has no calendar toggle. */
  datePrecision?: string | null;
}

/**
 * Override labels for internal microcopy.
 * Allows localization (e.g. via next-intl) without coupling the component to a framework.
 */
export interface EventDetailViewLabels {
  loadingText: string;
  errorText: string;
  locationLabel: string;
  performersLabel: string;
  ticketPriceLabel: string;
  noSchedulesLabel: string;
  defaultScheduleTitle: string;
  addToCalendarButtonLabel: string;
  viewOriginalPostLabel: string;
  viewSourceLabel: string;
  addToCalendarDialogTitle: string;
  addToCalendarConfirmLabel: string;
  addToCalendarCancelLabel: string;
  scheduleCheckboxLabel?: string;
  subscribeButtonLabel?: string;
  unsubscribeButtonLabel?: string;
  checkingSubscriptionLabel?: string;
  unknownAccountLabel?: string;
  unsubscribeSuccessAnnouncement?: string;
  unsubscribeErrorAnnouncement?: string;
  timezoneClarificationLabel: string;
  timezoneSelectLabel: string;
  timezoneSelectPlaceholder: string;
  timezoneSubmitLabel: string;
  timezoneSubmitSuccessAnnouncement: string;
  timezoneSubmitErrorAnnouncement: string;
  videoUnavailableLabel?: string;
  privateContactMessageLabel: string;
  contentNoLongerAvailableLabel?: string;
  embedLoadingLabel: string;
  embedRegionLabel?: string;
  publishedLabel: string;
  /** Visually hidden suffix of every event link (Story 12.4 part B). English default "opens in a new tab". */
  linkOpensNewTabLabel: string;
  /** "Opens Google Maps": part of the place chip link's accessible name (the same text as the action bar's Directions trust line). */
  directionsTrustLine: string;
  /** "from your location": follows a place pill's distance in its accessible name ("2,4 km from your location"). Optional: without it the distance is still shown, but not spoken with the words. */
  distanceFromYouLabel?: string;
  /** Link text when an event link has neither a label nor a host (Story 12.4 part B). English default "Event link". */
  linkFallbackLabel: string;
  today?: string;
  tomorrow?: string;
  yesterday?: string;
  categoriesAndTypesAriaLabel: string;
  coauthorsListAriaLabel?: string;
  hashtagsListAriaLabel: string;

  // Multi-post Source Posts list + Related Events (Story 3.6u, AC5/AC6/AC8)
  /** Non-positional a11y cue on the one entry whose `isPrimary` is `true` (EXPERIENCE.md §1 accessibility-lens addendum). */
  sourcePostsPrimaryLabel?: string;
  /** Template resolver for the "See all N events" link beyond the first 5 inline cards -- a resolver function (matching `EventCardCompactProps.nearbyBadgeLabel`'s convention) rather than a plain string, since `packages/ui` has no next-intl/ICU interpolation of its own. */
  relatedEventsSeeAllLabel?: (count: number) => string;
  /** `aria-label` for the Related Events section's wrapper region. */
  relatedEventsSectionAriaLabel?: string;
  /** The status pill words, the TILL tag and the repeat badge words of the related-event cards' day rows (BUG-261224-wu4), resolved by the caller. Absent: the compact card's English defaults. */
  relatedCardLabels?: EventStatusLabels & {
    tillLabel?: string;
    dayOfWeekLabels?: Partial<Record<DomainDayOfWeek, string>>;
    repeatBadgeAriaLabel?: (dayLabels: string[]) => string;
  };

  // Story 11.25 (PB1 to PB9): the page body. Every visible word is REQUIRED and resolved by the caller (no English fallback in the components: RTL / i18n rule); `stageLabels` and `dummyDateSentence` stay optional because their absence has a defined non-text behaviour.
  highlightsHeading: string;
  aboutHeading: string;
  informationHeading: string;
  scheduleHeading: string;
  /** The decorative pill before the heading (owner prototype 2026-12-20: "JADWAL"); hidden from assistive technology. Not drawn when missing. */
  schedulePillLabel?: string;
  sourcesHeading: string;
  /** "{count, plural, one {# post} other {# posts}}", resolved by the caller. */
  sourcesCountLabel: (count: number) => string;
  viewPosterButton: string;
  hidePosterButton: string;
  scheduleStatusNow: string;
  scheduleStatusUpcoming: string;
  scheduleStatusEnded: string;
  /** Story 11.33 part B: the badge words of a `month` row (owner, 2026-12-24: the card words). Each falls back to the plain badge word when absent. */
  scheduleStatusThisMonth?: string;
  scheduleStatusMonthUpcoming?: string;
  scheduleStatusMonthEnded?: string;
  /** Story 11.33 part B: the full sentence of a `month` row ("The exact date has not been announced; planned for May 2027."); `month` is the long month and year. Absent: a `month` row shows its normal date line. */
  monthDateSentence?: (month: string) => string;
  /** The visible word on the per-schedule calendar toggle ("Remind me" / "Ingatkan", 10 px by rule A-11); the accessible name is "{word}: {addToCalendarButtonLabel}". */
  scheduleRemindLabel: string;
  /** Stage labels by the stored `stage`; `other` has none. */
  stageLabels?: Partial<Record<'event' | 'registration' | 'submission' | 'announcement' | 'preparation', string>>;
  /** The full dummy-date sentence of a schedule whose `displayIsDummy` is true, by stage ("Registration until 6 November 2026"). */
  dummyDateSentence?: (stage: string, date: string) => string | null;
}

/**
 * A single coauthor of the event's post (Story 0.i6g), rendered below the
 * existing original-post attribution link as its own SubscribedAccountCard row.
 */
export interface EventDetailViewCoauthor {
  accountId: string;
  platform?: string | null;
  displayName?: string | null;
  username?: string | null;
  profileImageUrl?: string | null;
  accountHref?: string | null;
  isSubscribed: boolean;
  isTogglePending: boolean;
}

/**
 * A category/type badge value paired with its already-translated display label
 * (Story 1.6f) -- the raw enum value drives navigation (e.g. Discovery's
 * `?categories=<value>` filter), the label is what renders.
 */
export interface EventDetailViewTagOption {
  value: string;
  label: string;
}

/**
 * A single post linked to this event (Story 3.6u, AD-30 Rule 11) -- every entry including the
 * primary one, primary-first-then-link-order (the order the caller must already supply this
 * array in; `EventDetailView` renders it as-given, it does not re-sort). Supersedes the flat
 * `EventDetailViewCoauthor[]`/Attributions data path once `sourcePosts.length > 1` (AC4/AC5,
 * Design Decision #1) -- `coauthors` on each entry here, never the flat `coauthors` prop, is
 * read for the multi-post branch, including for the primary entry.
 */
export interface EventDetailViewSourcePost {
  postId: string;
  isPrimary: boolean;
  groupingReason?: string | null;
  extractedEventCount?: number | null;
  postedAt?: string | null;
  sourcePostUrl?: string | null;
  originalPostUrl?: string | null;
  account?: {
    accountId: string;
    platform?: string | null;
    username?: string | null;
    displayName?: string | null;
    profileImageUrl?: string | null;
    accountHref?: string | null;
  } | null;
  coauthors: EventDetailViewCoauthor[];
}

/**
 * One event rendered inline inside a Related Events group as an `EventCardCompact` (Story
 * 3.6ua). Deliberately flat/raw (eventStartDate/eventEndDate/eventStartTime/eventEndTime,
 * isMainSchedule) rather than pre-computed date-box strings -- `EventDetailView` itself computes
 * the date box via the existing, unchanged `computeCalendarSegmentDateBoxContent`, passing
 * TODAY's date as `currentDayStr` (this is not a calendar surface, so there is no "current
 * visible day" to use instead -- see the story's Dev Notes/orchestrator guidance).
 */
export interface EventDetailViewRelatedEvent {
  id: string;
  slug: string;
  eventName: string;
  locationName?: string | null;
  imageUrl?: string | null;
  imageFallbackUrl?: string | null;
  isFavorited?: boolean;
  favoriteCount?: number;
  isAddedToCalendar?: boolean;
  isMainSchedule: boolean;
  /** Story 11.33: `month` when the date is only a month (the compact card then shows the month and year, never a day, and never reads live). Absent means `day`. */
  datePrecision?: string | null;
  eventStartDate: string;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  eventEndTime?: string | null;
  applicableDaysOfWeek?: DomainDayOfWeek[] | null;
}

/**
 * One Related Events group (Story 3.6u, AC6) -- one per post this event shares with other
 * events. `accountLabel` (the group heading) arrives already-resolved: the caller interpolates the
 * post-title template (`Events from {title}`) from `sourcePosts[].title`, falling back to the
 * account-name template when the post has no title -- never a second account fetch; `EventDetailView` just
 * renders it verbatim, since it has no next-intl/ICU interpolation of its own.
 */
export interface EventDetailViewRelatedEventGroup {
  postId: string;
  accountLabel: string;
  events: EventDetailViewRelatedEvent[];
  totalCount: number;
  seeAllHref?: string | null;
  isLoading?: boolean;
  /** AD-50: a short note under the heading when the post's list may be incomplete (still being added, or partial). */
  note?: string | null;
}

/**
 * Props for the EventDetailView component.
 * This is a presentation-only component designed to display event details.
 * It does not fetch data or know about its environment (modal vs full page).
 */
export interface EventDetailViewProps {
  // Base data
  eventName: string;
  description?: string | null;
  /** Story 11.13 (AD-59): the card text and the detail list of highlights. Rendered by the highlight callout only as the fallback when `highlightEntries` is empty. */
  highlight?: string | null;
  highlightItems?: string[] | null;
  /** Story 11.25 (decision HA): the detail list with the kind of each item (`Event.highlightEntries`); preferred over `highlightItems`, which stays as the fallback. */
  highlightEntries?: Array<{ kind?: string | null; text: string }> | null;
  schedules: ScheduleDetail[];
  location: string;
  /** Event-level place-name keywords; used when a schedule has none. */
  locationKeywords?: string[] | null;
  /** Owner request 2026-12-24: the coordinate of the event's own place (the title block pill and the schedule heading chip show the distance to it). `null` or omitted: those pills show no distance. */
  locationCoordinates?: { lat: number; lng: number } | null;
  
  // Optional meta
  types?: EventDetailViewTagOption[];
  categories?: EventDetailViewTagOption[];
  onTypeClick?: (value: string) => void;
  onCategoryClick?: (value: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  imageUrl?: string | null;
  imageAlt?: string | null;
  videoUrl?: string | null;
  videoAlt?: string | null;
  imageFallbackUrl?: string | null;

  // Instagram oEmbed transition (Story 3.7d/3.7e)
  instagramEmbedStatus?: 'AVAILABLE' | 'UNAVAILABLE' | null;
  instagramEmbedHtml?: string | null;
  instagramEmbedDurableImageUrl?: string | null;
  /** True while the embed queries (started by the first expand of the primary source row) are in flight (Story 11.25 review patch). */
  instagramEmbedPending?: boolean;

  // External URLs (AC15, AC16)
  originalPostUrl?: string | null;
  sourcePostUrl?: string | null;
  publishedAt?: string | null;
  hashtags?: string[] | null;

  // Contact info (Story 3.6i)
  contactInfo?: string | null;
  hasPrivateContact?: boolean | null;

  // Additional links (Story 0.37)
  links?: EventDetailLink[] | null;
  accountName?: string | null;
  accountUsername?: string | null;
  accountPlatform?: string | null;
  // The organizer row below the highlight was removed (owner 2026-12-23). The props below are no longer read by `EventDetailView`; they stay accepted because
  // `EventDetailWrapper` (owned by slice C6c) and `mapper.ts` still pass them. Follow-up: remove them together with those callers.
  accountId?: string | null;
  accountPlatformIconUrl?: string | null;
  accountHref?: string | null;
  accountLocation?: {
    name: string;
    /** Geocoded city; appended to the name for the map search link. */
    city?: string | null;
    coordinates?: { lat: number; lng: number } | null;
    confidence?: number | null;
    matchType?: string | null;
  } | null;
  isSubscribedToAccount?: boolean;
  onSubscribeToAccount?: () => void;
  isSubscribingToAccount?: boolean;
  isSubscriptionStatusLoading?: boolean;
  onUnsubscribeFromAccount?: () => void;
  isUnsubscribingFromAccount?: boolean;

  // Coauthor attribution (Story 0.i6g)
  coauthors?: EventDetailViewCoauthor[];
  onSubscribeToCoauthor?: (accountId: string) => void;
  onUnsubscribeFromCoauthor?: (accountId: string) => void;

  // Multi-post Source Posts list (Story 3.6u, AC1/AC4/AC5). `sourcePosts.length > 1` gates the
  // new per-post rendering branch; `<= 1` (or absent) keeps today's single-post Attributions +
  // flat-`coauthors` branch completely unchanged (AC4, Design Decision #1).
  sourcePosts?: EventDetailViewSourcePost[];

  // Related Events (Story 3.6u, AC6). `relatedEventsSentinelRef` is attached to the section's
  // own wrapper div so the caller's `useVisibleOnce` sentinel can observe it; the section fires
  // `isLoading`/skeleton rendering per-group rather than one global spinner, so a group that has
  // already resolved can render immediately even while a sibling group (if this ever becomes
  // possible) is still pending.
  relatedEventGroups?: EventDetailViewRelatedEventGroup[];
  isRelatedEventsLoading?: boolean;
  relatedEventsSentinelRef?: Ref<HTMLDivElement>;
  onRelatedEventClick?: (event: EventDetailViewRelatedEvent) => void;

  // State overrides
  loading?: boolean;
  error?: { message: string } | null;

  // Render options
  locale?: string;
  labels: EventDetailViewLabels;
  /** Story 12.10 part B: the "Contact the organizer" section, rendered after "Information and files". No hook inside the view. */
  registrationContacts?: ReactNode;
  /** Story 12.6 Part B: the "Harga" section (between "About" and "Information and files"); omitted or an empty `rows` draws nothing. */
  tiersSection?: EventTiersSectionProps | null;

  // Handlers (AC11)
  isAddedToCalendar?: boolean;
  onAddToCalendar?: (selectedScheduleIds: string[]) => void | Promise<void>;
  /**
   * The add-to-calendar dialog is controlled from outside (Story 12.5): the action panel lives outside the carousel and opens it.
   * Without this prop no dialog is rendered (nothing inside the view opens it any more).
   */
  addToCalendarDialog?: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The control that opened the dialog; focus returns to it. */
    triggerRef?: RefObject<HTMLElement | null>;
    /** Where focus goes when the opening control is gone on close (the event ended, the panel variant swapped): the header kebab. */
    getFallbackFocus?: () => HTMLElement | null;
  };
  /** Ended event: the notice above the title block (plain text on `bg-muted`, not a live region). */
  endedNotice?: string | null;
  /** Extra classes for the notice (the page route hides it at `lg`, where the side card shows the ended state). */
  endedNoticeClassName?: string;
  /** Static content under the `<h1>` (the favorite and share row of an ended event). */
  underTitle?: ReactNode;
  /** Story 12.5a: the yellow "Registration open" chip of the title block (null or omitted: none). */
  registrationChip?: { label: string } | null;
  /**
   * Story 11.25 (PB8): called once when the visitor first expands the primary source row, so the caller can start the Instagram embed
   * queries. Nothing about the embed is fetched or rendered before that (AD-16 Rule 7).
   */
  onExpandPrimarySource?: () => void;
  /** Story 11.25 (PB7): the clock for the schedule badges; a fixed value in tests. Default: the time of the first render. */
  now?: Date;
  /** Story 11.25 (PB7): the viewer zone for a schedule without its own RESOLVED zone. */
  viewerTimezone?: string;
  onResolveScheduleTimezone?: (scheduleId: string, timezone: string) => void;
}
