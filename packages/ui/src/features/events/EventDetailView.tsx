import React from 'react';
import { CalendarDays, CalendarPlus, ExternalLink, Heart, User, DollarSign, MoreVertical, AlertCircle, Instagram, Phone, Link as LinkIcon } from 'lucide-react';
import { detectPlatformFromUrl } from '@festgrid/domain';
import { isOnlineOnlyPlace, isUnfilledValue, LOCATION_NOT_SPECIFIED } from '@festgrid/domain/events';
import { buildLocationSearchQuery } from '@festgrid/domain/geolocation';
import { EventDetailViewProps, ScheduleDetail, EventDetailViewLabels, EventDetailViewCoauthor, EventDetailViewSourcePost, EventDetailViewRelatedEventGroup, EventDetailViewRelatedEvent } from './EventDetailView.types';
import { EventImage } from './EventImage';
import { EventDetailSkeleton } from './EventDetailSkeleton';
import { InstagramEmbed } from './InstagramEmbed';
import { SubscribedAccountCard } from '../subscriptions';
import { PlatformIcon } from '../../core/platform-icon';
import { LocationLink } from '../../core/LocationLink';
import { formatShortEventDateTime, computeRelatedEventDateBox, selectAndSortRelatedEvents } from './format-event-date';
import { EventCardCompact } from './EventCardCompact';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';

/** Story 3.6u (AC6) — how many events render inline per Related Events group before the
 * "See all N" link takes over. Not a prop: EXPERIENCE.md §3 fixes this at 5, same as the
 * server-side cap documented in AC6's own text. */
const RELATED_EVENTS_INLINE_CAP = 5;

/**
 * Story 11.9 — one location line: the map link for a place, plain text for an online-only location ("Zoom", "Online"). An
 * online-only location has no place to open on a map, so it renders no link and no icon, and keeps the inherited text colour. The
 * decision reads the text and its keywords (not a stored resolution), so it also holds for old rows and follows a moderator's edit.
 *
 * `ownKeywords` are the keywords that belong to `name`, the same ones the backend decides with; `keywords` are the ones the map
 * search uses, which may be borrowed from the event. `searchQuery` is built here so an online-only line never pays for it.
 */
function LocationLine({
  name,
  keywords,
  ownKeywords,
}: {
  name: string;
  keywords?: readonly string[] | null;
  ownKeywords?: readonly string[] | null;
}) {
  if (isOnlineOnlyPlace(name, ownKeywords)) return <span>{name}</span>;
  return <LocationLink name={name} searchQuery={buildLocationSearchQuery({ keywords, name })} />;
}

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
  accountId,
  accountPlatformIconUrl,
  accountHref,
  accountLocation,
  isSubscribedToAccount,
  onSubscribeToAccount,
  isSubscribingToAccount,
  isSubscriptionStatusLoading,
  onUnsubscribeFromAccount,
  isUnsubscribingFromAccount,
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
  isFavorited,
  favoriteCount,
  onFavoriteToggle,
  isAuthenticated = true,
  onAddToCalendar,
  onResolveScheduleTimezone,
  onCorrectData,
  onReport,
}) => {
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const menuContainerRef = React.useRef<HTMLDivElement>(null);
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null);

  const [timezoneStates, setTimezoneStates] = React.useState<Record<string, { value: string }>>({})

  // Story 11.19: the stored placeholder ("Location not specified") is not a place: no address line, no map link, like a blank one.
  const hasEventLocation = !isUnfilledValue(location, [LOCATION_NOT_SPECIFIED]);


  const handleTriggerClick = React.useCallback(() => {
    if (!isAuthenticated && onAddToCalendar) {
      onAddToCalendar([]);
      return;
    }
    setIsDialogOpen(true);
  }, [isAuthenticated, onAddToCalendar]);

  const menuActions = React.useMemo(() => {
    const list: { label: string; onClick: () => void }[] = [];
    if (onCorrectData) {
      list.push({
        label: labels.correctDataMenuItemLabel,
        onClick: onCorrectData,
      });
    }
    if (onReport) {
      list.push({
        label: labels.reportMenuItemLabel || 'Report',
        onClick: onReport,
      });
    }
    if (onAddToCalendar) {
      list.push({
        label: labels.addToCalendarButtonLabel,
        onClick: handleTriggerClick,
      });
    }
    return list;
  }, [onCorrectData, onReport, onAddToCalendar, handleTriggerClick, labels.correctDataMenuItemLabel, labels.reportMenuItemLabel, labels.addToCalendarButtonLabel]);

  React.useEffect(() => {
    if (!isMenuOpen) return;

    // WAI-ARIA menu button pattern: opening the menu moves focus to its first item.
    const menuItems = () =>
      Array.from(menuContainerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    menuItems()[0]?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
        menuTriggerRef.current?.focus();
        return;
      }

      // Arrow keys, Home and End move between the items (the trigger counts as "before the first item").
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) && menuContainerRef.current?.contains(document.activeElement)) {
        const items = menuItems();
        if (items.length > 0) {
          e.preventDefault();
          const current = items.indexOf(document.activeElement as HTMLElement);
          let next = 0;
          if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
          else if (e.key === 'ArrowUp') next = current <= 0 ? items.length - 1 : current - 1;
          else if (e.key === 'End') next = items.length - 1;
          items[next]?.focus();
        }
        return;
      }
      
      if (e.key === 'Tab' && menuContainerRef.current) {
        const focusable = menuContainerRef.current.querySelectorAll<HTMLElement>(
          'button, [tabindex="0"]'
        );
        const focusableElements = Array.from(focusable).filter((el) => el.tabIndex !== -1);
        if (focusableElements.length > 0) {
          const first = focusableElements[0];
          const last = focusableElements[focusableElements.length - 1];
          if (e.shiftKey) {
            if (document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            }
          } else {
            if (document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }
      }
    };

    const handleOutsideClick = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleOutsideClick);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsideClick);
    };
  }, [isMenuOpen]);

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

  const isTogglePending = isSubscribingToAccount || isUnsubscribingFromAccount;
  const canActOnSubscription = !!(accountPlatform && accountUsername);
  const hasTags = (types && types.length > 0) || (categories && categories.length > 0);
  const hasSourceAttribution = originalPostUrl || sourcePostUrl;
  const hasHashtags = hashtags && hashtags.length > 0;

  // Story 3.6u (AC4/AC5, Design Decision #1) — `sourcePosts.length > 1` is the only gate.
  // `<= 1` (including `sourcePosts` absent entirely, e.g. an older cached response or a caller
  // that never passes it) falls through to the exact existing Attributions + flat-`coauthors`
  // branch below, byte-identical to today.
  const hasMultiplePosts = !!sourcePosts && sourcePosts.length > 1;

  return (
    <article className="flex flex-col gap-6">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 lg:gap-8">
        {/* Left Column: Media */}
        <div className="order-2 lg:order-1 lg:col-span-3 min-w-0 flex flex-col gap-6">
          {instagramEmbedStatus ? (
            <InstagramEmbed
              status={instagramEmbedStatus}
              html={instagramEmbedHtml}
              durableImageUrl={instagramEmbedDurableImageUrl}
              durableImageAlt={imageAlt}
              eventName={eventName}
              labels={{
                contentNoLongerAvailableLabel: labels.contentNoLongerAvailableLabel,
                embedLoadingLabel: labels.embedLoadingLabel,
                embedRegionLabel: labels.embedRegionLabel,
              }}
            />
          ) : (
            <EventImage
              imageUrl={imageUrl}
              imageAlt={imageAlt}
              eventName={eventName}
              videoUrl={videoUrl}
              videoAlt={videoAlt}
              imageFallbackUrl={imageFallbackUrl}
              originalPostUrl={originalPostUrl}
              sourcePostUrl={sourcePostUrl}
              videoUnavailableLabel={labels.videoUnavailableLabel}
              viewOriginalPostLabel={labels.viewOriginalPostLabel}
              viewSourceLabel={labels.viewSourceLabel}
            />
          )}
        </div>

        {/* Right Column: Details & Content */}
        <div className="order-1 lg:order-2 lg:col-span-2 min-w-0 flex flex-col gap-6">
          {/* Header controls */}
          <div className="flex justify-between items-center gap-3 mb-2">
            <div className="flex-1 min-w-0">
              {accountId && (
                <SubscribedAccountCard
                  account={{
                    accountId,
                    platform: accountPlatform,
                    username: accountUsername,
                    displayName: accountName,
                    profileImageUrl: accountPlatformIconUrl,
                  }}
                  accountHref={accountHref}
                  isSubscribed={!!isSubscribedToAccount}
                  onSubscribe={canActOnSubscription ? onSubscribeToAccount : undefined}
                  onUnsubscribe={canActOnSubscription ? onUnsubscribeFromAccount : undefined}
                  isStatusLoading={isSubscriptionStatusLoading}
                  isTogglePending={isTogglePending}
                  location={accountLocation}
                  variant="detail"
                  labels={{
                    subscribeLabel: labels.subscribeButtonLabel,
                    unsubscribeLabel: labels.unsubscribeButtonLabel,
                    checkingSubscriptionLabel: labels.checkingSubscriptionLabel,
                    unknownAccountLabel: labels.unknownAccountLabel,
                  }}
                  size="sm"
                />
              )}
            </div>
            {menuActions.length > 0 && (
              <div className="flex items-center gap-3 shrink-0">
                <div className="relative" ref={menuContainerRef}>
                  <button
                    ref={menuTriggerRef}
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    aria-label={labels.moreActionsButtonLabel}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                  >
                    <MoreVertical className="w-6 h-6 text-gray-500" />
                  </button>
                  {isMenuOpen && (
                    <div
                      className={`absolute right-0 mt-1 w-48 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md shadow-lg py-1 ${OVERLAY_MODAL_Z} focus:outline-none`}
                      role="menu"
                      aria-orientation="vertical"
                    >
                      {menuActions.map((action, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setIsMenuOpen(false);
                            action.onClick();
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                          role="menuitem"
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold break-words text-gray-900 dark:text-gray-100">{eventName}</h1>
          {onFavoriteToggle && (
            <button
              onClick={onFavoriteToggle}
              className={`rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center shrink-0 ${
                favoriteCount !== undefined ? 'px-2.5 py-2 gap-1.5' : 'p-2'
              }`}
              // The name changes with the state, so no aria-pressed (a screen reader would say both).
              aria-label={`${isFavorited ? labels.removeFavoriteButtonLabel : labels.favoriteButtonLabel}${favoriteCount !== undefined ? ` ${favoriteCount}` : ''}`}
            >
              <Heart className={`w-6 h-6 ${isFavorited ? 'fill-red-500 text-red-500' : 'text-gray-500'}`} />
              {favoriteCount !== undefined && (
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 select-none">
                  {favoriteCount}
                </span>
              )}
            </button>
          )}
        </div>

        {hasTags && (
          <ul className="flex flex-wrap gap-2" aria-label={labels.categoriesAndTypesAriaLabel}>
            {categories?.map((category, idx) => (
              <li key={`cat-${idx}`}>
                {onCategoryClick ? (
                  <button
                    type="button"
                    onClick={() => onCategoryClick(category.value)}
                    className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium hover:bg-primary/20 transition-colors"
                  >
                    {category.label}
                  </button>
                ) : (
                  <span className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium inline-block">
                    {category.label}
                  </span>
                )}
              </li>
            ))}
            {types?.map((type, idx) => (
              <li key={`type-${idx}`}>
                {onTypeClick ? (
                  <button
                    type="button"
                    onClick={() => onTypeClick(type.value)}
                    className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                  >
                    {type.label}
                  </button>
                ) : (
                  <span className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full text-sm font-medium inline-block">
                    {type.label}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </header>

      {/* Description */}
      {description && (
        <section>
          <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words leading-relaxed">{description}</p>
        </section>
      )}

      {/* Contact Info (Story 3.6i): private-contact fallback message takes
          precedence over a stored contactInfo value -- hasPrivateContact means
          any contactInfo has already been discarded server-side, so this branch
          never has a stored value to lose by preferring the fallback. */}
      {(hasPrivateContact || contactInfo) && (
        <section>
          {hasPrivateContact ? (
            (() => {
              const privateContactLinkUrl = originalPostUrl || sourcePostUrl;
              return privateContactLinkUrl ? (
                <a
                  href={privateContactLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400 hover:underline hover:text-primary"
                >
                  <Instagram className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{labels.privateContactMessageLabel}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                </a>
              ) : (
                <div className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <Instagram className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{labels.privateContactMessageLabel}</span>
                </div>
              );
            })()
          ) : (
            <div className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
              <Phone className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{contactInfo}</span>
            </div>
          )}
        </section>
      )}

      {/* Event links (Story 12.4 part B, AD-57): every link is a plain anchor to the first-party `/go/{id}` route (never next/link, which would
          prefetch it). The text is the label, or the host when there is no label (shown once), or a generic text when both are missing; when a
          label is shown the host stays visible next to it. The destination URL never reaches this component. Entirely omitted when links is
          absent or empty -- no empty-state placeholder. */}
      {links && links.length > 0 && (
        <section className="flex flex-col gap-2">
          {links.map((link, index) => {
            const label = link.label?.trim() || null;
            const host = link.host?.trim() || null;
            // The host is shown once: next to a label that differs from it, or as the text itself.
            const showHostBesideLabel = label !== null && host !== null && label.toLowerCase() !== host.toLowerCase();
            return (
              <a
                // The index stays in the key: two identical stored URLs derive the same id.
                key={`${link.id}-${index}`}
                href={`/go/${link.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400 hover:underline hover:text-primary"
              >
                <LinkIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {label ?? host ?? labels.linkFallbackLabel ?? 'Event link'}
                  {showHostBesideLabel && (
                    <>
                      {' '}
                      <span className="ml-1 text-xs opacity-80">{host}</span>
                    </>
                  )}{' '}
                  <span className="sr-only">{labels.linkOpensNewTabLabel ?? 'opens in a new tab'}</span>
                </span>
                <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
              </a>
            );
          })}
        </section>
      )}

      {/* Schedules */}
      <section className="flex flex-col gap-4">
        {schedules && schedules.length > 0 ? (
          <ul className="flex flex-col gap-4">
            {schedules.map((schedule, idx) => {
              const scheduleAsHeader = !schedule.title && schedules.length === 1;
              return (
                <li key={idx} className="p-4 border border-gray-200 dark:border-gray-800 rounded-lg flex flex-col gap-3">
                  <h3 className="font-semibold flex items-center gap-2">
                    {onAddToCalendar ? (
                      <button
                        type="button"
                        onClick={() => {
                          // onAddToCalendar takes the FULL intended selection (same contract as the
                          // dialog's confirm): flip only this schedule against what is already added,
                          // never "just this one", which would un-add every other added schedule.
                          const addedIds = schedules.filter((s) => s.isAddedToCalendar).map((s) => s.id);
                          onAddToCalendar?.(
                            schedule.isAddedToCalendar
                              ? addedIds.filter((id) => id !== schedule.id)
                              : [...addedIds, schedule.id],
                          );
                        }}
                        className="p-1 -m-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        aria-label={labels.addToCalendarButtonLabel}
                        aria-pressed={!!schedule.isAddedToCalendar}
                      >
                        <CalendarPlus className={`w-5 h-5 ${schedule.isAddedToCalendar ? 'fill-primary text-primary' : 'text-gray-500'}`} />
                      </button>
                    ) : (
                      <CalendarDays className="w-5 h-5 text-gray-500" />
                    )}
                    {
                      scheduleAsHeader ?
                        formatScheduleDate(schedule) :
                        (schedule.title || `${labels.defaultScheduleTitle} ${idx + 1}`)
                    }
                  </h3>

                  {schedule.timezoneStatus === 'NEEDS_CLARIFICATION' && onResolveScheduleTimezone && (
                    <div className="flex items-start gap-2 p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded">
                      <AlertCircle className="w-4 h-4 text-yellow-600 dark:text-yellow-500 shrink-0 mt-0.5" />
                      <div className="flex-1 flex flex-col gap-2">
                        <p className="text-sm text-yellow-800 dark:text-yellow-200">{labels.timezoneClarificationLabel}</p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={timezoneStates[schedule.id]?.value || ''}
                            onChange={(e) => setTimezoneStates(prev => ({ ...prev, [schedule.id]: { value: e.target.value } }))}
                            placeholder={labels.timezoneSelectPlaceholder}
                            className="px-2 py-1 text-sm border border-yellow-300 dark:border-yellow-700 bg-white dark:bg-gray-900 rounded text-gray-900 dark:text-gray-100"
                            aria-label={labels.timezoneSelectLabel}
                          />
                          <button
                            onClick={() => {
                              const value = timezoneStates[schedule.id]?.value;
                              if (value) {
                                onResolveScheduleTimezone(schedule.id, value);
                                setTimezoneStates(prev => ({ ...prev, [schedule.id]: { value: '' } }));
                              }
                            }}
                            disabled={!timezoneStates[schedule.id]?.value}
                            className="px-3 py-1 text-sm bg-primary text-white rounded hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            {labels.timezoneSubmitLabel}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className={`flex flex-col gap-2 text-sm text-gray-600 dark:text-gray-400 ${scheduleAsHeader ? "" : "ml-7"}`}>
                    {!scheduleAsHeader && (
                      <p className="font-medium text-gray-900 dark:text-gray-100">
                        {formatScheduleDate(schedule)}
                      </p>
                    )}

                    {schedule.location ? (
                      <address className="not-italic flex items-start gap-2">
                        <span className="sr-only">{labels.locationLabel}:</span>
                        <LocationLine
                          name={schedule.location}
                          keywords={schedule.locationKeywords?.length ? schedule.locationKeywords : locationKeywords}
                          ownKeywords={schedule.locationKeywords}
                        />
                      </address>
                    ) : hasEventLocation ? (
                      <address className="not-italic flex items-start gap-2">
                        <span className="sr-only">{labels.locationLabel}:</span>
                        <LocationLine
                          name={location}
                          keywords={locationKeywords}
                          ownKeywords={locationKeywords}
                        />
                      </address>
                    ) : null}

                    {schedule.performers && (
                      <div className="flex items-start gap-2">
                        <User className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <span className="sr-only">{labels.performersLabel}:</span>
                          <span>{schedule.performers}</span>
                        </div>
                      </div>
                    )}

                    {schedule.ticketPrice && (
                      <div className="flex items-start gap-2">
                        <DollarSign className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <span className="sr-only">{labels.ticketPriceLabel}:</span>
                          <span>{schedule.ticketPrice}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-gray-500 dark:text-gray-400 italic">{labels.noSchedulesLabel}</p>
        )}
      </section>

      {/* Hashtags (Story 1.6g) — the linked post's extracted hashtags, rendered above the
          Attributions/View Original section regardless of whether the single-linked-post or
          multi-post (sourcePosts) attribution branch is active below. */}
      {hasHashtags && (
        <ul className="flex flex-wrap gap-2" aria-label={labels.hashtagsListAriaLabel}>
          {hashtags!.map((tag, idx) => (
            <li key={`hashtag-${idx}`}>
              {onHashtagClick ? (
                <button
                  type="button"
                  onClick={() => onHashtagClick(tag)}
                  className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium hover:bg-primary/20 transition-colors"
                >
                  #{tag}
                </button>
              ) : (
                <span className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium inline-block">
                  #{tag}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Attributions (Story 3.6u AC4) — single-/no-linked-post regression branch, completely
          unchanged from pre-3.6u markup/data source (EventDetailViewProps.coauthors, not
          sourcePosts). */}
      {!hasMultiplePosts && (
        <>
          {hasSourceAttribution && (
            <section className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800 flex flex-col gap-3 text-sm text-gray-500 dark:text-gray-400">
              <div className="flex items-center gap-4 flex-wrap">
                {hasSourceAttribution && publishedAt && (
                  <span className="flex items-center gap-1">
                    <span className="sr-only">{labels.publishedLabel} </span>
                    {formatShortEventDateTime(locale, undefined, new Date(publishedAt), false, {
                      today: labels.today,
                      tomorrow: labels.tomorrow,
                      yesterday: labels.yesterday,
                    })}
                    <span aria-hidden="true"> · </span>
                  </span>
                )}
                {originalPostUrl && (
                  <a href={originalPostUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:underline text-primary">
                    <PlatformIcon
                      platform={accountPlatform || detectPlatformFromUrl(originalPostUrl || sourcePostUrl || '') || 'instagram'}
                      className="w-3 h-3 text-pink-600 dark:text-pink-400"
                    />
                    {labels.viewOriginalPostLabel} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {sourcePostUrl && !(originalPostUrl && detectPlatformFromUrl(sourcePostUrl) === 'instagram') && (
                  <a href={sourcePostUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:underline text-primary">
                    {labels.viewSourceLabel} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </section>
          )}

          {coauthors && coauthors.length > 0 && (
            <ul className="flex flex-col gap-2" aria-label={labels.coauthorsListAriaLabel}>
              {coauthors.map((coauthor: EventDetailViewCoauthor) => (
                <li key={coauthor.accountId}>
                  <SubscribedAccountCard
                    account={{
                      accountId: coauthor.accountId,
                      platform: coauthor.platform,
                      username: coauthor.username,
                      displayName: coauthor.displayName,
                      profileImageUrl: coauthor.profileImageUrl,
                    }}
                    accountHref={coauthor.accountHref}
                    isSubscribed={coauthor.isSubscribed}
                    onSubscribe={onSubscribeToCoauthor ? () => onSubscribeToCoauthor(coauthor.accountId) : undefined}
                    onUnsubscribe={onUnsubscribeFromCoauthor ? () => onUnsubscribeFromCoauthor(coauthor.accountId) : undefined}
                    isStatusLoading={isSubscriptionStatusLoading}
                    isTogglePending={coauthor.isTogglePending}
                    variant="detail"
                    size="sm"
                    labels={{
                      subscribeLabel: labels.subscribeButtonLabel,
                      unsubscribeLabel: labels.unsubscribeButtonLabel,
                      checkingSubscriptionLabel: labels.checkingSubscriptionLabel,
                      unknownAccountLabel: labels.unknownAccountLabel,
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* Source Posts list (Story 3.6u, AC5) — one entry per linked post, in `sourcePosts`' own
          primary-first-then-link-order (rendered as given, not re-sorted here). Replaces the
          Attributions block + flat-coauthors `<ul>` above entirely once there is more than one
          linked post. `<ol>` (not `<ul>`) because list position carries meaning here (primary
          first) — unlike the coauthors `<ul>` above, which has no meaningful order. */}
      {hasMultiplePosts && (
        <ol className="flex flex-col gap-4 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
          {(sourcePosts as EventDetailViewSourcePost[]).map((sourcePost) => {
            const postHasAttribution = sourcePost.originalPostUrl || sourcePost.sourcePostUrl;
            return (
              <li key={sourcePost.postId} className="flex flex-col gap-3 text-sm text-gray-500 dark:text-gray-400">
                <div className="flex items-center gap-2 flex-wrap">
                  {sourcePost.isPrimary && (
                    <span className="px-2 py-0.5 bg-primary/10 text-primary rounded-full text-xs font-medium">
                      {labels.sourcePostsPrimaryLabel}
                    </span>
                  )}
                  {sourcePost.account?.displayName && (
                    <span className="font-medium text-gray-900 dark:text-gray-100">
                      {sourcePost.account.displayName}
                    </span>
                  )}
                  {sourcePost.postedAt && (
                    <span className="flex items-center gap-1">
                      {formatShortEventDateTime(locale, undefined, new Date(sourcePost.postedAt), false, {
                        today: labels.today,
                        tomorrow: labels.tomorrow,
                        yesterday: labels.yesterday,
                      })}
                    </span>
                  )}
                  {postHasAttribution && (
                    <a
                      href={sourcePost.originalPostUrl || sourcePost.sourcePostUrl || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 hover:underline text-primary"
                    >
                      <PlatformIcon
                        platform={sourcePost.account?.platform || detectPlatformFromUrl(sourcePost.originalPostUrl || sourcePost.sourcePostUrl || '') || 'instagram'}
                        className="w-3 h-3 text-pink-600 dark:text-pink-400"
                      />
                      {sourcePost.originalPostUrl ? labels.viewOriginalPostLabel : labels.viewSourceLabel} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {sourcePost.coauthors.length > 0 && (
                  <ul className="flex flex-col gap-2" aria-label={labels.coauthorsListAriaLabel}>
                    {sourcePost.coauthors.map((coauthor) => (
                      <li key={coauthor.accountId}>
                        <SubscribedAccountCard
                          account={{
                            accountId: coauthor.accountId,
                            platform: coauthor.platform,
                            username: coauthor.username,
                            displayName: coauthor.displayName,
                            profileImageUrl: coauthor.profileImageUrl,
                          }}
                          accountHref={coauthor.accountHref}
                          isSubscribed={coauthor.isSubscribed}
                          onSubscribe={onSubscribeToCoauthor ? () => onSubscribeToCoauthor(coauthor.accountId) : undefined}
                          onUnsubscribe={onUnsubscribeFromCoauthor ? () => onUnsubscribeFromCoauthor(coauthor.accountId) : undefined}
                          isStatusLoading={isSubscriptionStatusLoading}
                          isTogglePending={coauthor.isTogglePending}
                          variant="detail"
                          size="sm"
                          labels={{
                            subscribeLabel: labels.subscribeButtonLabel,
                            unsubscribeLabel: labels.unsubscribeButtonLabel,
                            checkingSubscriptionLabel: labels.checkingSubscriptionLabel,
                            unknownAccountLabel: labels.unknownAccountLabel,
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Related Events (Story 3.6u, AC6) — always rendered (even with no groups yet) so the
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
          className="flex flex-col gap-4 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800"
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
                  onRelatedEventClick={onRelatedEventClick}
                />
              ))
          )}
        </div>
      )}
        </div>
      </div>

      {onAddToCalendar && (
        <AddToCalendarDialog
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          schedules={schedules}
          labels={labels}
          onConfirm={onAddToCalendar}
          locale={locale}
          formatScheduleDate={formatScheduleDate}
          triggerEl={triggerRef.current || menuTriggerRef.current}
        />
      )}
    </article>
  );
};

interface RelatedEventsGroupSectionProps {
  group: EventDetailViewRelatedEventGroup;
  locale: string;
  seeAllLabel?: (count: number) => string;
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
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">{group.accountLabel}</h2>
      {group.note ? (
        <p className="text-xs text-gray-500 dark:text-gray-400" data-testid="related-events-note">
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
              const dateBoxContent = computeRelatedEventDateBox(
                locale,
                undefined,
                now,
                event.eventStartDate,
                event.eventStartTime,
                event.eventEndDate,
                event.eventEndTime,
                'till'
              );
              const isMultiDayRun = (event.eventEndDate ?? event.eventStartDate) !== event.eventStartDate;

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
                    imageUrl={event.imageUrl || undefined}
                    imageFallbackUrl={event.imageFallbackUrl}
                    isFavorited={event.isFavorited}
                    favoriteCount={event.favoriteCount}
                    isAddedToCalendar={event.isAddedToCalendar}
                    applicableDaysOfWeek={event.applicableDaysOfWeek}
                    locale={locale}
                    timezone={undefined}
                    onClick={() => onRelatedEventClick?.(event)}
                  />
                </li>
              );
            })}
      </ol>
      {hasOverflow && (
        <a
          href={group.seeAllHref || undefined}
          className="text-sm font-medium text-primary hover:underline self-start"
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
  triggerEl: HTMLButtonElement | null;
}

const AddToCalendarDialog: React.FC<AddToCalendarDialogProps> = ({
  isOpen,
  onClose,
  schedules,
  labels,
  onConfirm,
  formatScheduleDate,
  triggerEl,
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
      if (triggerEl) {
        setTimeout(() => triggerEl.focus(), 0);
      }
    };
  }, [isOpen, onClose, triggerEl, isSubmitting]);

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
