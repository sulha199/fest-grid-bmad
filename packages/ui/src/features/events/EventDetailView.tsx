import React from 'react';
import { ExternalLink, Info, Instagram, Phone, Link as LinkIcon } from 'lucide-react';
import { isUnfilledValue, LOCATION_NOT_SPECIFIED, getMonthDateParts } from '@festgrid/domain/events';
import { EventDetailViewProps, ScheduleDetail, EventDetailViewLabels, EventDetailViewRelatedEventGroup, EventDetailViewRelatedEvent } from './EventDetailView.types';
import { EventDetailSkeleton } from './EventDetailSkeleton';
import { EventTitleBlock } from './EventTitleBlock';
import { EventHighlightCallout } from './EventHighlightCallout';
import { EventScheduleTimeline } from './EventScheduleTimeline';
import { EventSourcePosts } from './EventSourcePosts';
import { computeMonthDateBox, computeRelatedEventDateBox, selectAndSortRelatedEvents, type EventStatusLabels } from './format-event-date';
import { EventCardCompact } from './EventCardCompact';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import { useScopedTimezone } from '../../hooks/useScopedLocale';

/** The tile of the "Information and files" block (PB6): 44 px minimum, tokens only. */
const INFO_TILE = 'flex min-h-11 items-center gap-2.5 rounded-lg border-2 border-ink bg-card p-3 text-xs font-bold text-foreground shadow-sm';
/** A tile that is a link: it presses like a button and turns yellow on hover (prototype `event-detail-timeline`, "Informasi & Berkas"). */
const INFO_TILE_LINK = `${INFO_TILE} transition-[transform,box-shadow,background-color] hover:bg-brand hover:text-pastel-foreground hover:shadow-md active:shadow-pressed motion-safe:hover:-translate-x-px motion-safe:hover:-translate-y-px motion-safe:active:translate-x-px motion-safe:active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
/** The small square behind a tile's icon. */
const INFO_ICON_BOX = 'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ink bg-background';
/**
 * A tile is half the width on a phone (two columns, as the prototype). A sentence becomes a very tall column there and a long word (a
 * domain, a URL, an e-mail address) breaks in the middle, so such a tile takes the full row below `sm` (owner, 2026-12-23).
 */
function infoTileSpan(...texts: (string | null | undefined)[]): string {
  const text = texts.filter(Boolean).join(' ');
  return text.length > 40 || text.split(/\s+/).some((word) => word.length > 12) ? 'min-w-0 max-sm:col-span-2' : 'min-w-0';
}

/** Story 3.6u (AC6) — how many events render inline per Related Events group before the
 * "See all N" link takes over. Not a prop: EXPERIENCE.md §3 fixes this at 5, same as the
 * server-side cap documented in AC6's own text. */
const RELATED_EVENTS_INLINE_CAP = 5;

/**
 * EventDetailView is a reusable, presentation-only component that displays
 * comprehensive details about an event including multiple schedules,
 * category/type tags, and a hero image.
 * 
 * It supports loading and error states, and is framework-agnostic.
 * 
 * @param props - EventDetailViewProps
 */
export const EventDetailView: React.FC<EventDetailViewProps> = ({
  eventName,
  description,
  highlight,
  highlightItems,
  highlightEntries,
  schedules,
  location,
  locationKeywords,
  types,
  categories,
  onTypeClick,
  onCategoryClick,
  onHashtagClick,
  imageUrl,
  imageAlt,
  videoUrl,
  videoAlt,
  imageFallbackUrl,
  instagramEmbedStatus,
  instagramEmbedHtml,
  instagramEmbedDurableImageUrl,
  instagramEmbedPending,
  originalPostUrl,
  sourcePostUrl,
  publishedAt,
  hashtags,
  contactInfo,
  hasPrivateContact,
  links,
  accountName,
  accountUsername,
  accountPlatform,
  isSubscriptionStatusLoading,
  coauthors,
  onSubscribeToCoauthor,
  onUnsubscribeFromCoauthor,
  sourcePosts,
  relatedEventGroups,
  isRelatedEventsLoading = false,
  relatedEventsSentinelRef,
  onRelatedEventClick,
  loading = false,
  error = null,
  locale = 'en-US',
  labels,
  registrationContacts,
  onAddToCalendar,
  addToCalendarDialog,
  endedNotice,
  endedNoticeClassName,
  underTitle,
  registrationChip,
  onExpandPrimarySource,
  now: nowProp,
  viewerTimezone: viewerTimezoneProp,
  onResolveScheduleTimezone,
}) => {
  // The clock for the schedule badges: a prop (fixed in tests), else the time of the first render.
  const [mountNow] = React.useState(() => new Date());
  const scopedTimezone = useScopedTimezone();

  // Story 11.19: the stored placeholder ("Location not specified") is not a place: no address line, no map link, like a blank one.
  const hasEventLocation = !isUnfilledValue(location, [LOCATION_NOT_SPECIFIED]);

  // Story 11.33 part B: a `month` row cannot be added (the API refuses it), so the dialog does not list it. Memoized: the dialog resets its ticks
  // whenever this array changes, so a new array on every render would wipe them on any parent re-render while it is open.
  const calendarSchedules = React.useMemo(() => schedules.filter((s) => s.datePrecision !== 'month'), [schedules]);

  if (loading) {
    return <EventDetailSkeleton label={labels.loadingText} />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-lg text-center">
        <p className="font-medium">{labels.errorText}</p>
        <p className="text-sm mt-2">{error.message}</p>
      </div>
    );
  }

  // Schedule dates/times are venue wall-clock values (`date` / `time` columns, e.g. "2026-10-12"
  // and "19:00:00"), not instants. They are combined into one UTC-anchored Date and formatted
  // with `timeZone: 'UTC'` so the browser's own timezone can neither shift the day nor invent a
  // time of day for a date-only value.
  const formatScheduleDate = (schedule: ScheduleDetail) => {
    try {
      const wallClockTime = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;
      const toWallClockDate = (date: string, time?: string | null): Date => {
        const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00Z` : date);
        const m = time ? wallClockTime.exec(time.trim()) : null;
        if (m) {
          d.setUTCHours(Number(m[1]), Number(m[2]), 0, 0);
        }
        return d;
      };
      const hasStartTime = !!schedule.eventStartTime && wallClockTime.test(schedule.eventStartTime.trim());
      const hasEndTime = !!schedule.eventEndTime && wallClockTime.test(schedule.eventEndTime.trim());
      const dateOptions: Intl.DateTimeFormatOptions = {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      };
      const timeOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' };

      const startDate = toWallClockDate(schedule.eventStartDate, schedule.eventStartTime);
      let dateString = new Intl.DateTimeFormat(locale, hasStartTime ? { ...dateOptions, ...timeOptions } : dateOptions).format(startDate);

      if (schedule.eventEndDate && schedule.eventEndDate !== schedule.eventStartDate) {
        const endDate = toWallClockDate(schedule.eventEndDate, schedule.eventEndTime);
        dateString += ` - ${new Intl.DateTimeFormat(locale, hasEndTime ? { ...dateOptions, ...timeOptions } : dateOptions).format(endDate)}`;
      } else if (hasEndTime && hasStartTime) {
        dateString += ` - ${new Intl.DateTimeFormat(locale, timeOptions).format(toWallClockDate(schedule.eventStartDate, schedule.eventEndTime))}`;
      }
      return dateString;
    } catch {
      // Fallback if date is invalid
      return schedule.eventStartDate;
    }
  };

  const hasHashtags = hashtags && hashtags.length > 0;
  const place = hasEventLocation ? location : null;
  const hasInformation = !!hasPrivateContact || !!contactInfo || (!!links && links.length > 0);

  return (
    <article className="flex flex-col gap-6">
      {endedNotice && (
        <p className={`ph-no-capture flex items-center gap-2 rounded-lg border-2 border-ink bg-muted p-3 text-sm font-medium text-foreground ${endedNoticeClassName ?? ''}`}>
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{endedNotice}</span>
        </p>
      )}

      {/* Title block and hashtags (owner decision 2026-12-21, follows the prototype): the hashtag row sits directly under the title block, before the highlight and the About card. */}
      <div className="flex flex-col gap-3.5">
        <EventTitleBlock
          eventName={eventName}
          place={place}
          placeKeywords={locationKeywords}
          placeLabels={{ mapTrustLabel: labels.directionsTrustLine, newTabLabel: labels.linkOpensNewTabLabel }}
          categories={categories}
          types={types}
          onCategoryClick={onCategoryClick}
          onTypeClick={onTypeClick}
          underTitle={underTitle}
          registrationChip={registrationChip}
          categoriesAndTypesAriaLabel={labels.categoriesAndTypesAriaLabel}
        />
        {hasHashtags && (
          <ul className="flex flex-wrap gap-x-1.5 gap-y-3" aria-label={labels.hashtagsListAriaLabel}>
            {hashtags!.map((tag, idx) => (
              <li key={`hashtag-${idx}`}>
                {onHashtagClick ? (
                  <button
                    type="button"
                    onClick={() => onHashtagClick(tag)}
                    className="relative rounded-md border-2 border-ink bg-card px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground transition-[transform,background-color] hover:bg-brand hover:text-pastel-foreground motion-safe:hover:-translate-y-px after:absolute after:-inset-x-1 after:-inset-y-[11px] after:content-['']"
                  >
                    #{tag}
                  </button>
                ) : (
                  <span className="inline-block rounded-md border-2 border-ink bg-card px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
                    #{tag}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <EventHighlightCallout highlightEntries={highlightEntries} highlight={highlight} highlightItems={highlightItems} regionLabel={labels.highlightsHeading} />

      {/* About this event (PB5) */}
      {description && (
        <section className="flex flex-col gap-3">
          <div className="rounded-lg border-2 border-ink bg-card p-5 shadow">
            <h2 className="mb-2.5 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border border-ink bg-secondary" />
              {labels.aboutHeading}
            </h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground sm:text-[15px]">{description}</p>
          </div>
        </section>
      )}

      {/* Information and files (PB6). The contact line (Story 3.6i: the private-contact fallback message takes precedence over a stored
          contactInfo value) is the first tile. Event links (Story 12.4 part B, AD-57): every link is a plain anchor to the first-party
          `/go/{id}` route (never next/link, which would prefetch it). The text is the label, or the host when there is no label (shown
          once), or a generic text when both are missing; when a label is shown the host stays visible next to it. The destination URL
          never reaches this component. Entirely omitted when there is neither a contact row nor a link. */}
      {hasInformation && (
        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <span aria-hidden="true" className="inline-block h-2 w-2 border border-ink bg-secondary" />
            {labels.informationHeading}
          </h2>
          <ul className="grid grid-cols-2 gap-2.5">
            {(hasPrivateContact || contactInfo) && (
              <li className={infoTileSpan(hasPrivateContact ? labels.privateContactMessageLabel : contactInfo)}>
                {hasPrivateContact ? (
                  (() => {
                    const privateContactLinkUrl = originalPostUrl || sourcePostUrl;
                    return privateContactLinkUrl ? (
                      <a
                        href={privateContactLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={INFO_TILE_LINK}
                      >
                        <span className={INFO_ICON_BOX} aria-hidden="true">
                          <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 break-words">{labels.privateContactMessageLabel}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <div className={INFO_TILE}>
                        <span className={INFO_ICON_BOX} aria-hidden="true">
                          <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 break-words">{labels.privateContactMessageLabel}</span>
                      </div>
                    );
                  })()
                ) : (
                  <div className={INFO_TILE}>
                    <span className={INFO_ICON_BOX} aria-hidden="true">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 break-words">{contactInfo}</span>
                  </div>
                )}
              </li>
            )}
            {links?.map((link, index) => {
              const label = link.label?.trim() || null;
              const host = link.host?.trim() || null;
              // The host is shown once: next to a label that differs from it, or as the text itself.
              const showHostBesideLabel = label !== null && host !== null && label.toLowerCase() !== host.toLowerCase();
              return (
                // The index stays in the key: two identical stored URLs derive the same id.
                <li key={`${link.id}-${index}`} className={infoTileSpan(label ?? host ?? labels.linkFallbackLabel, showHostBesideLabel ? host : null)}>
                  <a href={`/go/${link.id}`} target="_blank" rel="noopener noreferrer" className={INFO_TILE_LINK}>
                    <span className={INFO_ICON_BOX} aria-hidden="true">
                      <LinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 break-words">
                      {label ?? host ?? labels.linkFallbackLabel}
                      {showHostBesideLabel && (
                        <>
                          {' '}
                          <span className="ms-1 text-xs opacity-80">{host}</span>
                        </>
                      )}{' '}
                      <span className="sr-only">{labels.linkOpensNewTabLabel}</span>
                    </span>
                    <ExternalLink className="ms-auto h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Contact the organizer (Story 12.10 part B, owner answer 1): a slot filled by the web wiring; renders nothing until options arrive. */}
      {registrationContacts}

      {/* Schedule and stages (PB7) */}
      <EventScheduleTimeline
        schedules={schedules}
        labels={labels}
        place={place}
        hasEventLocation={hasEventLocation}
        location={location}
        locationKeywords={locationKeywords}
        now={nowProp ?? mountNow}
        viewerTimezone={viewerTimezoneProp ?? scopedTimezone}
        locale={locale}
        formatScheduleDate={formatScheduleDate}
        onAddToCalendar={onAddToCalendar}
        onResolveScheduleTimezone={onResolveScheduleTimezone}
      />

      {/* Sources (PB8): one disclosure row per source post; the poster / Instagram embed only inside the expanded primary row. */}
      <EventSourcePosts
        sourcePosts={sourcePosts}
        originalPostUrl={originalPostUrl}
        sourcePostUrl={sourcePostUrl}
        publishedAt={publishedAt}
        accountName={accountName}
        accountUsername={accountUsername}
        accountPlatform={accountPlatform}
        coauthors={coauthors}
        onSubscribeToCoauthor={onSubscribeToCoauthor}
        onUnsubscribeFromCoauthor={onUnsubscribeFromCoauthor}
        isSubscriptionStatusLoading={isSubscriptionStatusLoading}
        media={{
          eventName,
          imageUrl,
          imageAlt,
          videoUrl,
          videoAlt,
          imageFallbackUrl,
          instagramEmbedStatus,
          instagramEmbedHtml,
          instagramEmbedDurableImageUrl,
          instagramEmbedPending,
        }}
        onExpandPrimarySource={onExpandPrimarySource}
        labels={labels}
        locale={locale}
      />

      {/* Related Events (Story 3.6u, AC6) -- always rendered (even with no groups yet) so the
          caller's `useVisibleOnce` sentinel, attached via `relatedEventsSentinelRef`, has
          something to observe before any data exists. Lazy-loaded by the caller; this component
          never gates on it, it just renders whatever has been handed to it so far. */}
      {(relatedEventsSentinelRef || isRelatedEventsLoading || (relatedEventGroups && relatedEventGroups.length > 0)) && (
        <div
          ref={relatedEventsSentinelRef}
          // A bare div may not carry an aria-label (axe aria-prohibited-attr): the section is a labelled region.
          role={labels.relatedEventsSectionAriaLabel ? 'region' : undefined}
          aria-label={labels.relatedEventsSectionAriaLabel}
          aria-busy={isRelatedEventsLoading ? 'true' : undefined}
          className="flex flex-col gap-4"
        >
          {isRelatedEventsLoading ? (
            <ol className="flex flex-col gap-2" aria-hidden="true">
              {[0, 1].map((i) => (
                <li key={i}>
                  <EventCardCompact
                    eventName=""
                    isMainSchedule={false}
                    dateBoxMonth=""
                    dateBoxDay=""
                    dateBoxTillLabel=""
                    eventStartDate=""
                    locale={locale}
                    timezone={undefined}
                    onClick={() => {}}
                    loading
                  />
                </li>
              ))}
            </ol>
          ) : (
            relatedEventGroups
              ?.filter((group) => group.isLoading || group.events.length > 0)
              .map((group) => (
                <RelatedEventsGroupSection
                  key={group.postId}
                  group={group}
                  locale={locale}
                  seeAllLabel={labels.relatedEventsSeeAllLabel}
                  monthStatusLabels={{
                    statusUpcoming: labels.scheduleStatusMonthUpcoming,
                    statusThisMonth: labels.scheduleStatusThisMonth,
                    statusEnded: labels.scheduleStatusMonthEnded,
                  }}
                  onRelatedEventClick={onRelatedEventClick}
                />
              ))
          )}
        </div>
      )}

      {onAddToCalendar && addToCalendarDialog && (
        <AddToCalendarDialog
          isOpen={addToCalendarDialog.open}
          onClose={() => addToCalendarDialog.onOpenChange(false)}
          schedules={calendarSchedules}
          labels={labels}
          onConfirm={onAddToCalendar}
          locale={locale}
          formatScheduleDate={formatScheduleDate}
          triggerEl={addToCalendarDialog.triggerRef?.current ?? null}
          getFallbackFocus={addToCalendarDialog.getFallbackFocus}
        />
      )}
    </article>
  );
};

interface RelatedEventsGroupSectionProps {
  group: EventDetailViewRelatedEventGroup;
  locale: string;
  seeAllLabel?: (count: number) => string;
  /** Story 11.33: the pill words of a `month` row (the detail badge words, owner 2026-12-24). */
  monthStatusLabels?: EventStatusLabels;
  onRelatedEventClick?: (event: EventDetailViewRelatedEvent) => void;
}

/**
 * Story 3.6u (AC6) — one Related Events group: a heading naming the shared post/account
 * (`group.accountLabel`, already resolved by the caller), up to `RELATED_EVENTS_INLINE_CAP`
 * events rendered inline as `EventCardCompact` (Story 3.6ua), and a "See all N events" link
 * beyond that cap. A zero-event, non-loading group never reaches this component at all (the
 * caller filters it out) -- no empty-state placeholder, matching this app's existing
 * omit-rather-than-placeholder convention.
 */
const RelatedEventsGroupSection: React.FC<RelatedEventsGroupSectionProps> = ({
  group,
  locale,
  seeAllLabel,
  monthStatusLabels,
  onRelatedEventClick,
}) => {
  // Ended events are hidden and the rest ordered happening-now-first (see
  // selectAndSortRelatedEvents). The overflow decision and its "See all N" count use the
  // filtered list, so hidden ended events never inflate the count.
  const now = React.useMemo(() => new Date(), []);
  const sortedEvents = selectAndSortRelatedEvents(group.events, now, undefined);
  const visibleEvents = sortedEvents.slice(0, RELATED_EVENTS_INLINE_CAP);
  const hasOverflow = !group.isLoading && sortedEvents.length > RELATED_EVENTS_INLINE_CAP && !!group.seeAllHref;

  // Every event in the group has ended: omit the section (same omit-rather-than-placeholder rule).
  if (!group.isLoading && visibleEvents.length === 0) return null;

  return (
    <section className="flex flex-col gap-2 border-t-2 border-ink pt-6">
      <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{group.accountLabel}</h2>
      {group.note ? (
        <p className="text-xs text-muted-foreground" data-testid="related-events-note">
          {group.note}
        </p>
      ) : null}
      <ol className="flex flex-col gap-2">
        {group.isLoading
          ? [0, 1].map((i) => (
              <li key={i}>
                <EventCardCompact
                  eventName=""
                  isMainSchedule={false}
                  dateBoxMonth=""
                  dateBoxDay=""
                  dateBoxTillLabel=""
                  eventStartDate=""
                  locale={locale}
                  timezone={undefined}
                  onClick={() => {}}
                  loading
                />
              </li>
            ))
          : visibleEvents.map((event) => {
              // Story 11.33 part B: a whole-month `month` row shows the month and year in the date box (never its first day as a day) and
              // the month pill; a malformed one falls back to the normal box, as the card does.
              const monthParts = getMonthDateParts({ datePrecision: event.datePrecision, eventStartDate: event.eventStartDate, eventEndDate: event.eventEndDate });
              const monthBox = monthParts ? computeMonthDateBox(locale, monthParts.month) : null;
              const monthDate = monthBox && monthParts ? { month: monthParts.month, lastDay: monthParts.lastDay } : null;
              const dateBoxContent = monthBox ? { ...monthBox, tillLabel: '' } : computeRelatedEventDateBox(
                locale,
                undefined,
                now,
                event.eventStartDate,
                event.eventStartTime,
                event.eventEndDate,
                event.eventEndTime,
                'till'
              );
              const isMultiDayRun = !monthDate && (event.eventEndDate ?? event.eventStartDate) !== event.eventStartDate;

              return (
                <li key={event.id}>
                  <EventCardCompact
                    eventName={event.eventName}
                    isMainSchedule={event.isMainSchedule}
                    locationName={event.locationName || undefined}
                    dateBoxMonth={dateBoxContent.month}
                    dateBoxDay={dateBoxContent.day}
                    dateBoxTillLabel={dateBoxContent.tillLabel}
                    isMultiDayRun={isMultiDayRun}
                    eventStartDate={event.eventStartDate}
                    eventStartTime={event.eventStartTime}
                    eventEndDate={event.eventEndDate}
                    eventEndTime={event.eventEndTime}
                    monthDate={monthDate}
                    statusLabels={monthDate ? monthStatusLabels : undefined}
                    imageUrl={event.imageUrl || undefined}
                    imageFallbackUrl={event.imageFallbackUrl}
                    isFavorited={event.isFavorited}
                    favoriteCount={event.favoriteCount}
                    isAddedToCalendar={event.isAddedToCalendar}
                    applicableDaysOfWeek={event.applicableDaysOfWeek}
                    locale={locale}
                    timezone={undefined}
                    showArrow
                    onClick={() => onRelatedEventClick?.(event)}
                  />
                </li>
              );
            })}
      </ol>
      {hasOverflow && (
        <a
          href={group.seeAllHref || undefined}
          className="inline-flex min-h-11 items-center self-start text-sm font-bold text-foreground underline decoration-2 decoration-red-600 underline-offset-4 hover:bg-brand/40 dark:decoration-red-400"
        >
          {seeAllLabel?.(sortedEvents.length) ?? `${sortedEvents.length}`}
        </a>
      )}
    </section>
  );
};

interface AddToCalendarDialogProps {
  isOpen: boolean;
  onClose: () => void;
  schedules: ScheduleDetail[];
  labels: EventDetailViewLabels;
  onConfirm: (selectedIds: string[]) => void | Promise<void>;
  locale?: string;
  formatScheduleDate: (schedule: ScheduleDetail) => string;
  triggerEl: HTMLElement | null;
  getFallbackFocus?: () => HTMLElement | null;
}

const AddToCalendarDialog: React.FC<AddToCalendarDialogProps> = ({
  isOpen,
  onClose,
  schedules,
  labels,
  onConfirm,
  formatScheduleDate,
  triggerEl,
  getFallbackFocus,
}) => {
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  // Initialize selectedIds with schedules that already have isAddedToCalendar === true
  React.useEffect(() => {
    if (isOpen) {
      const initialSelected = schedules
        .filter((s) => s.isAddedToCalendar)
        .map((s) => s.id);
      setSelectedIds(initialSelected);
    }
  }, [isOpen, schedules]);

  // Handle focus trap
  React.useEffect(() => {
    if (!isOpen) return;

    const container = containerRef.current;
    if (container) {
      container.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSubmitting) return;
        onClose();
        return;
      }

      if (e.key === 'Tab' && container) {
        const focusable = container.querySelectorAll<HTMLElement>(
          'a[href], area[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), iframe, object, embed, [tabindex="0"], [contenteditable]'
        );
        const focusableElements = Array.from(focusable).filter((el) => el.tabIndex !== -1);

        if (focusableElements.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement || document.activeElement === container) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      }
    };

    const handleOutsideClick = (e: PointerEvent) => {
      if (isSubmitting) return;
      if (container && !container.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleOutsideClick);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsideClick);
      const fallback = getFallbackFocus?.() ?? null;
      const target = triggerEl?.isConnected ? triggerEl : fallback?.isConnected ? fallback : null;
      if (target) {
        setTimeout(() => target.focus(), 0);
      }
    };
  }, [isOpen, onClose, triggerEl, getFallbackFocus, isSubmitting]);

  if (!isOpen) return null;

  const handleCheckboxChange = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds((prev) => [...prev, id]);
    } else {
      setSelectedIds((prev) => prev.filter((x) => x !== id));
    }
  };

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      await Promise.resolve(onConfirm(selectedIds));
      onClose();
    } catch {
      // Failure is already surfaced by the caller's own error announcement;
      // keep the dialog open instead of closing on a false-success basis.
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`fixed inset-0 ${OVERLAY_MODAL_Z} flex items-center justify-center bg-black/50 p-4`} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div
        ref={containerRef}
        tabIndex={-1}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-xl max-w-md w-full p-6 flex flex-col gap-4 focus:outline-none"
      >
        <h2 id="dialog-title" className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          {labels.addToCalendarDialogTitle}
        </h2>

        <div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-1">
          {schedules.map((schedule, idx) => {
            const isChecked = selectedIds.includes(schedule.id);
            const labelText = schedule.title || `${labels.defaultScheduleTitle} ${idx + 1}`;
            const dateText = formatScheduleDate(schedule);

            return (
              <label
                key={schedule.id}
                className="flex items-start gap-3 p-3 border border-gray-100 dark:border-gray-800 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer transition-colors"
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => handleCheckboxChange(schedule.id, e.target.checked)}
                  className="mt-1 h-4 w-4 text-primary border-gray-300 rounded focus:ring-primary focus:ring-offset-0"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-gray-900 dark:text-gray-100 text-sm">
                    {labelText}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {dateText}
                  </span>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {labels.addToCalendarCancelLabel}
          </button>
          <button
            onClick={handleConfirm}
            disabled={isSubmitting}
            className="px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-md text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {labels.addToCalendarConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
