import { GetEventBySlugQuery, GetMySubscriptionsQuery } from '@/generated/graphql';
import { EventDetailViewProps, ScheduleDetail, EventDetailViewLabels, EventActionPanelLabels, RegistrationSheetLabels, EventTiersSectionLabels, EventDetailViewCoauthor, EventDetailViewSourcePost } from '@festgrid/ui';
import { useTranslations } from 'next-intl';
import { buildAccountHref } from '@festgrid/domain/scraper';
import { DayOfWeek as DomainDayOfWeek } from '@festgrid/domain/events';

/**
 * The coordinate of the event's own place (owner request 2026-12-24, distance in the place pills). The event has no coordinate of its own: it is the
 * first schedule that has none of its own place text, or the same text as the event's, and a resolved coordinate. `null` when none.
 */
export function eventPlaceCoordinates(
  eventLocation: string | null | undefined,
  schedules: ScheduleDetail[],
): { lat: number; lng: number } | null {
  const own = (eventLocation ?? '').trim();
  if (own === '') return null;
  for (const schedule of schedules) {
    const scheduleLocation = (schedule.location ?? '').trim();
    if (scheduleLocation !== '' && scheduleLocation !== own) continue;
    const coordinates = schedule.locationDetails?.coordinates;
    if (coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng)) return { lat: coordinates.lat, lng: coordinates.lng };
  }
  return null;
}

export function useEventActionPanelLabels(): EventActionPanelLabels {
  const t = useTranslations('EventDetailsPage');
  return {
    actionRegionLabel: t('actionRegionLabel'),
    actionBarLoadingLabel: t('actionBarLoadingLabel'),
    actionFavoriteLabel: t('actionFavoriteLabel'),
    actionCalendarLabel: t('actionCalendarLabel'),
    actionShareLabel: t('actionShareLabel'),
    addToCalendarButtonLabel: t('addToCalendarButtonLabel'),
    directionsButtonLabel: t('directionsButtonLabel'),
    directionsTrustLine: t('directionsTrustLine'),
    linkOpensNewTabLabel: t('linkOpensNewTabLabel'),
    eventEndedLabel: t('eventEndedLabel'),
    registerLoadingLabel: t('registerLoadingLabel'),
  };
}

/** Story 12.6: the sheet of registration options. Every key equals its `EventDetailsPage` locale key (parity test in `mapper.test.ts`). */
export function useRegistrationSheetLabels(): RegistrationSheetLabels {
  const t = useTranslations('EventDetailsPage');
  return {
    registrationSheetTitle: t('registrationSheetTitle'),
    registrationSheetDescription: t('registrationSheetDescription'),
    registrationSheetClose: t('registrationSheetClose'),
    registrationSheetLoadingLabel: t('registrationSheetLoadingLabel'),
  };
}

/** Story 12.6 Part B: the "Harga" section. Every key equals its `EventDetailsPage` locale key (parity test in `mapper.test.ts`). */
export function useEventTiersSectionLabels(): EventTiersSectionLabels {
  const t = useTranslations('EventDetailsPage');
  return {
    pricesHeading: t('pricesHeading'),
    pricesVendorGroup: t('pricesVendorGroup'),
    pricesEndedGroup: t('pricesEndedGroup'),
    pricesEndedBadge: t('pricesEndedBadge'),
    pricesFree: t('pricesFree'),
    pricesLowConfidenceMark: t('pricesLowConfidenceMark'),
    pricesShowAll: (count: number) => t('pricesShowAll', { count }),
    pricesShowLess: t('pricesShowLess'),
  };
}

export function useEventDetailViewLabels(): EventDetailViewLabels {
  const t = useTranslations('EventDetailsPage');
  const tEventCard = useTranslations('EventCard');
  const tDayOfWeek = useTranslations('DayOfWeek');
  return {
    loadingText: t('loadingText'),
    errorText: t('errorText'),
    locationLabel: t('locationLabel'),
    performersLabel: t('performersLabel'),
    ticketPriceLabel: t('ticketPriceLabel'),
    noSchedulesLabel: t('noSchedulesLabel'),
    defaultScheduleTitle: t('defaultScheduleTitle'),
    addToCalendarButtonLabel: t('addToCalendarButtonLabel'),
    viewOriginalPostLabel: t('viewOriginalPostLabel'),
    viewSourceLabel: t('viewSourceLabel'),
    addToCalendarDialogTitle: t('addToCalendarDialogTitle'),
    addToCalendarConfirmLabel: t('addToCalendarConfirmLabel'),
    addToCalendarCancelLabel: t('addToCalendarCancelLabel'),
    timezoneClarificationLabel: t('timezoneClarificationLabel'),
    timezoneSelectLabel: t('timezoneSelectLabel'),
    timezoneSelectPlaceholder: t('timezoneSelectPlaceholder'),
    timezoneSubmitLabel: t('timezoneSubmitLabel'),
    timezoneSubmitSuccessAnnouncement: t('timezoneSubmitSuccessAnnouncement'),
    timezoneSubmitErrorAnnouncement: t('timezoneSubmitErrorAnnouncement'),
    privateContactMessageLabel: t('privateContactMessageLabel'),
    contentNoLongerAvailableLabel: t('contentNoLongerAvailableLabel'),
    embedLoadingLabel: t('embedLoadingLabel'),
    embedRegionLabel: t('embedRegionLabel'),
    subscribeButtonLabel: t('subscribeButtonLabel'),
    unsubscribeButtonLabel: t('unsubscribeButtonLabel'),
    checkingSubscriptionLabel: t('checkingSubscriptionLabel'),
    unknownAccountLabel: t('unknownAccountLabel'),
    unsubscribeSuccessAnnouncement: t('unsubscribeSuccessAnnouncement'),
    unsubscribeErrorAnnouncement: t('unsubscribeErrorAnnouncement'),
    publishedLabel: t('publishedLabel'),
    linkOpensNewTabLabel: t('linkOpensNewTabLabel'),
    directionsTrustLine: t('directionsTrustLine'),
    distanceFromYouLabel: t('distanceFromYouLabel'),
    linkFallbackLabel: t('linkFallbackLabel'),
    today: t('today'),
    tomorrow: t('tomorrow'),
    yesterday: t('yesterday'),
    categoriesAndTypesAriaLabel: t('categoriesAndTypesAriaLabel'),
    coauthorsListAriaLabel: t('coauthorsListAriaLabel'),
    hashtagsListAriaLabel: t('hashtagsListAriaLabel'),
    sourcePostsPrimaryLabel: t('sourcePostsPrimaryLabel'),
    relatedEventsSeeAllLabel: (count: number) => t('relatedEventsSeeAllLabel', { count }),
    relatedEventsSectionAriaLabel: t('relatedEventsSectionAriaLabel'),
    // BUG-261224-wu4: the related cards say the same words as the list cards, from the same keys. `raw`: the view fills `{time}` and `{n}`.
    relatedCardLabels: {
      tillLabel: tEventCard('tillLabel'),
      tomorrow: tEventCard('tomorrow'),
      statusEnded: tEventCard('statusEnded'),
      statusHappeningNow: tEventCard('statusHappeningNow'),
      statusEndsToday: tEventCard('statusEndsToday'),
      statusEndsAt: tEventCard.raw('statusEndsAt'),
      statusInHours: tEventCard.raw('statusInHours'),
      statusInDays: tEventCard.raw('statusInDays'),
      statusUpcoming: tEventCard('statusUpcoming'),
      dayOfWeekLabels: Object.fromEntries(Object.values(DomainDayOfWeek).map((day) => [day, tDayOfWeek(day)])),
      repeatBadgeAriaLabel: (days: string[]) => tEventCard('repeatsOn', { days: days.join(', ') }),
    },
    // Story 11.25 (PB1 to PB9): the page body.
    highlightsHeading: t('highlightsHeading'),
    aboutHeading: t('aboutHeading'),
    informationHeading: t('informationHeading'),
    scheduleHeading: t('scheduleHeading'),
    schedulePillLabel: t('schedulePillLabel'),
    sourcesHeading: t('sourcesHeading'),
    sourcesCountLabel: (count: number) => t('sourcesCount', { count }),
    viewPosterButton: t('viewPosterButton'),
    hidePosterButton: t('hidePosterButton'),
    scheduleStatusNow: t('scheduleStatusNow'),
    scheduleStatusUpcoming: t('scheduleStatusUpcoming'),
    scheduleStatusEnded: t('scheduleStatusEnded'),
    // Story 11.33 part B: the badge words and the sentence of a `month` row (owner, 2026-12-24: the card words).
    scheduleStatusThisMonth: t('scheduleStatusThisMonth'),
    scheduleStatusMonthUpcoming: t('scheduleStatusMonthUpcoming'),
    scheduleStatusMonthEnded: t('scheduleStatusMonthEnded'),
    monthDateSentence: (month: string) => t('monthDateSentence', { month }),
    scheduleRemindLabel: t('scheduleRemindLabel'),
    stageLabels: {
      event: t('stageMainEvent'),
      registration: t('stageRegistration'),
      submission: t('stageSubmission'),
      announcement: t('stageAnnouncement'),
      preparation: t('stagePreparation'),
    },
    dummyDateSentence: (stage: string, date: string) => {
      switch (stage) {
        case 'registration':
          return t('dummyDateRegistration', { date })
        case 'submission':
          return t('dummyDateSubmission', { date })
        case 'announcement':
          return t('dummyDateAnnouncement', { date })
        case 'preparation':
          return t('dummyDatePreparation', { date })
        default:
          return null
      }
    },
  };
}

export interface ResolvedInstagramEmbed {
  status: 'AVAILABLE' | 'UNAVAILABLE'
  html: string | null
  durableImageUrl: string | null
}

export function mapGraphQLEventToDetailViewProps(
  event: NonNullable<GetEventBySlugQuery['eventBySlug']>,
  labels: EventDetailViewLabels,
  locale: string,
  tType: (key: string) => string,
  tCategory: (key: string) => string,
  instagramEmbed?: ResolvedInstagramEmbed | null,
  mySubscriptions?: GetMySubscriptionsQuery['mySubscriptions'] | null,
  pendingCoauthorAccountId?: string | null
): Omit<EventDetailViewProps, 'labels'> & { labels: EventDetailViewLabels } {
  // The UI renders these as plain <a href>s, so they need the locale prefix. Without it the browser
  // requests e.g. `/ig/jktcity.events`, which the i18n middleware's matcher skips (it ignores any
  // path containing a dot) and the route 404s -- true of nearly every Instagram handle.
  const buildLocalizedAccountHref = (platform: string, username: string | null | undefined): string | null => {
    const href = buildAccountHref(platform as any, username);
    return href ? `/${locale}${href}` : null;
  };

  const mappedSchedules: ScheduleDetail[] = (event.schedules || []).map((s) => {
    return {
      id: s.id,
      eventStartDate: s.eventStartDate,
      eventEndDate: s.eventEndDate,
      eventStartTime: s.eventStartTime,
      eventEndTime: s.eventEndTime,
      timezone: s.timezone,
      timezoneStatus: s.timezoneStatus,
      title: s.title ?? null,
      performers: s.performers?.join(', ') || null,
      location: s.location?.trim() ? s.location : null,
      ticketPrice: s.ticketPrice,
      locationKeywords: s.locationKeywords ?? null,
      locationDetails: s.locationDetails ?? null,
      isAddedToCalendar: !!s.isAddedToCalendar,
      stage: s.stage,
      isDisplay: s.isDisplay,
      displayStartDate: s.displayStartDate,
      displayEndDate: s.displayEndDate,
      displayIsDummy: s.displayIsDummy,
      datePrecision: s.datePrecision,
    };
  });

  const mappedTypes = event.types?.map((t) => ({
    value: t,
    label: (() => {
      try {
        return tType(t);
      } catch {
        return t;
      }
    })(),
  }));

  const mappedCoauthors: EventDetailViewCoauthor[] = (event.coauthors || []).map((coauthor) => ({
    accountId: coauthor.accountId,
    platform: coauthor.platform,
    displayName: coauthor.displayName,
    username: coauthor.username,
    profileImageUrl: coauthor.profileImageUrl,
    accountHref: buildLocalizedAccountHref(coauthor.platform, coauthor.username),
    isSubscribed: !!mySubscriptions?.find((s) => s.account.accountId === coauthor.accountId),
    isTogglePending: pendingCoauthorAccountId === coauthor.accountId,
  }));

  // Story 3.6u (AC1/AC2/AC5) — supersedes the flat `coauthors` field for the multi-post
  // rendering branch (Design Decision #1); every linked post, including the primary, maps its
  // own `coauthors` here rather than ever reading the flat field for that branch.
  const mappedSourcePosts: EventDetailViewSourcePost[] = (event.sourcePosts || []).map((sourcePost) => ({
    postId: sourcePost.postId,
    isPrimary: sourcePost.isPrimary,
    groupingReason: sourcePost.groupingReason,
    extractedEventCount: sourcePost.extractedEventCount,
    postedAt: sourcePost.postedAt,
    sourcePostUrl: sourcePost.sourcePostUrl,
    originalPostUrl: sourcePost.originalPostUrl,
    account: sourcePost.account
      ? {
          accountId: sourcePost.account.accountId,
          platform: sourcePost.account.platform,
          username: sourcePost.account.username,
          displayName: sourcePost.account.displayName,
          profileImageUrl: sourcePost.account.profileImageUrl,
          accountHref: buildLocalizedAccountHref(sourcePost.account.platform, sourcePost.account.username),
        }
      : null,
    coauthors: (sourcePost.coauthors || []).map((coauthor) => ({
      accountId: coauthor.accountId,
      platform: coauthor.platform,
      displayName: coauthor.displayName,
      username: coauthor.username,
      profileImageUrl: coauthor.profileImageUrl,
      accountHref: buildLocalizedAccountHref(coauthor.platform, coauthor.username),
      isSubscribed: !!mySubscriptions?.find((s) => s.account.accountId === coauthor.accountId),
      isTogglePending: pendingCoauthorAccountId === coauthor.accountId,
    })),
  }));

  const mappedCategories = event.categories?.map((c) => ({
    value: c,
    label: (() => {
      try {
        return tCategory(c);
      } catch {
        return c;
      }
    })(),
  }));

  return {
    eventName: event.eventName,
    description: event.description,
    highlight: event.highlight ?? null,
    highlightItems: event.highlightItems ?? null,
    highlightEntries: event.highlightEntries?.map((entry) => ({ kind: entry.kind, text: entry.text })) ?? null,
    schedules: mappedSchedules,
    location: event.location || '',
    locationKeywords: event.locationKeywords ?? null,
    locationCoordinates: eventPlaceCoordinates(event.location, mappedSchedules),
    types: mappedTypes,
    categories: mappedCategories,
    imageUrl: event.imageUrl,
    imageFallbackUrl: event.durableImageUrl || event.durableThumbnailUrl,
    imageAlt: event.eventName,
    instagramEmbedStatus: instagramEmbed?.status ?? null,
    instagramEmbedHtml: instagramEmbed?.html ?? null,
    instagramEmbedDurableImageUrl: instagramEmbed?.durableImageUrl ?? null,
    videoUrl: event.videoUrl,
    videoAlt: event.eventName,
    originalPostUrl: event.originalPostUrl,
    sourcePostUrl: event.sourcePostUrl,
    publishedAt: event.publishedAt,
    hashtags: event.hashtags,
    contactInfo: event.contactInfo,
    // A whitelist (Story 12.4 part B): only the opaque id, the safe label and the host reach the page, never a destination URL.
    links: event.links?.map((link) => ({ id: link.id, label: link.label ?? null, host: link.host ?? null })) ?? null,
    hasPrivateContact: event.hasPrivateContact,
    isAddedToCalendar: mappedSchedules.some((s) => s.isAddedToCalendar),
    accountName: event.sourceSocialMediaAccountProfile?.displayName ?? null,
    accountUsername: event.sourceSocialMediaAccountProfile?.username ?? null,
    accountPlatform: event.sourceSocialMediaAccountProfile?.platform ?? null,
    accountId: event.sourceSocialMediaAccountProfile?.accountId ?? null,
    accountPlatformIconUrl: event.sourceSocialMediaAccountProfile?.profileImageUrl ?? null,
    accountHref: event.sourceSocialMediaAccountProfile
      ? buildLocalizedAccountHref(event.sourceSocialMediaAccountProfile.platform, event.sourceSocialMediaAccountProfile.username)
      : null,
    accountLocation: (() => {
      const defaultLocation = event.sourceSocialMediaAccountProfile?.defaultLocation;
      if (!defaultLocation) {
        return null;
      }
      const name = defaultLocation.placeName || defaultLocation.formattedAddress || '';
      if (!name) {
        return null;
      }
      return {
        name,
        city: defaultLocation.city ?? null,
        coordinates: defaultLocation.coordinates ?? null,
        confidence: defaultLocation.confidence ?? null,
        matchType: defaultLocation.matchType ?? null,
      };
    })(),
    coauthors: mappedCoauthors,
    sourcePosts: mappedSourcePosts,
    locale,
    labels,
  };
}
