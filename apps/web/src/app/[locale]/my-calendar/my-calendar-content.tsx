"use client";

import React, { useMemo, useEffect } from 'react';
import { useQueryState, parseAsString, parseAsBoolean } from 'nuqs';
import { useTranslations, useLocale } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { confirmFavorite } from "@/features/discovery/favorite-cache";
import { useGetEventsForMyCalendarQuery, useToggleFavoriteMutation } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { buildMyCalendarQueryCondition } from '@festgrid/domain/events';
import { AppHeader, WeeklyCalendarView, Checkbox, useWeeklyCalendarController, getWeekStart, getWeekEnd, PageContainer, formatLocalizedNearbyBadgeDistance } from '@festgrid/ui';
import { useRouter } from '@/i18n/navigation';
import { useSearchParams } from 'next/navigation';
import { usePostHog } from '@festgrid/analytics';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { useRequireSession } from '@/features/auth/use-require-session';
import { DayOfWeek as DomainDayOfWeek } from '@festgrid/domain/events';
import { mapDaysOfWeekToDomain } from '@/lib/day-of-week-mapping';
import { useViewerTimezone } from "@/features/events/use-viewer-timezone";

// Falls back to the raw enum value if a translation key is missing, matching the same
// pattern already established in home-content.tsx/feed-content.tsx/etc.
function buildEnumLabels(values: string[], translate: (key: string) => string) {
  return Object.fromEntries(values.map((value) => [value, translate(value)]));
}

/**
 * Story 1.3k Task 9 (AC2/AC3 end-to-end) — maps every schedule's GraphQL-typed
 * `applicableDaysOfWeek` to the domain enum before the events reach `useWeeklyCalendarController`
 * (whose shared `mapCalendarSchedules` lives in packages/ui and must not import apps/web's
 * generated types/mapping module — see the story's "Mapping boundary placement" Dev Note).
 */
function mapEventsDayOfWeek<T extends { schedules?: ({ applicableDaysOfWeek?: any } | null | undefined)[] | null }>(
  events: T[] | null | undefined
): T[] | undefined {
  return events?.map((event) => ({
    ...event,
    schedules: (event.schedules ?? []).map((schedule) => ({
      ...schedule,
      applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule?.applicableDaysOfWeek),
    })),
  })) as T[] | undefined;
}

export function MyCalendarContent() {
  const t = useTranslations('MyCalendarPage');
  const tCalendar = useTranslations('WeeklyCalendarView');
  const tDayOfWeek = useTranslations('DayOfWeek');
  const locale = useLocale();

  // Story 1.3k Task 8 (AC9) — DayOfWeek i18n namespace, passed through to WeeklyCalendarView as
  // `dayOfWeekLabels`.
  const dayOfWeekLabels = useMemo(
    () => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek),
    [tDayOfWeek]
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const posthog = usePostHog();
  const { session, isLoading } = useAuthSession();

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [week, setWeek] = useQueryState(
    'week',
    parseAsString.withDefault(todayStr)
  );

  const [showFavorited, setShowFavorited] = useQueryState(
    'showFavorited',
    parseAsBoolean.withDefault(true)
  );

  const [showAdded, setShowAdded] = useQueryState(
    'showAdded',
    parseAsBoolean.withDefault(true)
  );

  const weekStart = useMemo(() => getWeekStart(week), [week]);
  const weekEnd = useMemo(() => getWeekEnd(weekStart), [weekStart]);

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession();

  const queryCondition = useMemo(() => {
    return buildMyCalendarQueryCondition({
      weekStart,
      weekEnd,
    });
  }, [weekStart, weekEnd]);

  const timezone = useViewerTimezone();
  const { data, status: queryStatus, error: queryError } = useGetEventsForMyCalendarQuery(
    graphqlClient,
    {
      limit: 1000,
      query: queryCondition,
      timezone,
    },
    {
      queryKey: ['events', 'my-calendar', queryCondition, timezone],
      enabled: !!session && !isLoading,
    }
  );

  // Story 1.3k Task 9 (AC2/AC3 end-to-end) — GQL-to-domain enum mapping applied before the raw
  // events reach `useWeeklyCalendarController`'s shared `mapCalendarSchedules` (packages/ui).
  const mappedRawEvents = useMemo(() => mapEventsDayOfWeek(data?.events?.items), [data?.events?.items]);

  const {
    schedules: rawSchedules,
    status,
    errorMessage,
    errorDetail,
    handlePrevWeek,
    handleNextWeek,
    handleSelectWeek,
    handleToday,
    isPrevWeekDisabled,
  } = useWeeklyCalendarController({
    week,
    setWeek: (newWeek: string) => {
      setWeek(newWeek);
    },
    todayStr,
    rawEvents: mappedRawEvents,
    queryStatus,
    queryError,
    errorStateLabel: t('calendarErrorState'),
    onNavigate: (direction, newWeek) => {
      posthog.capture('calendar_week_navigated', { direction, weekStart: newWeek });
    },
  });

  // Apply customized post-flattening client-side filters
  const schedules = useMemo(() => {
    return rawSchedules.filter((schedule) => {
      const passesFavorited = schedule.isFavorited && showFavorited;
      const passesAdded = schedule.isAddedToCalendar && showAdded;
      return passesFavorited || passesAdded;
    });
  }, [rawSchedules, showFavorited, showAdded]);

  // Analytics: my_calendar_page_viewed
  useEffect(() => {
    if (status === 'success' && !!session) {
      posthog.capture('my_calendar_page_viewed', {
        visibleScheduleCount: schedules.length,
      });
    }
  }, [status, schedules.length, session, weekStart, posthog]); // trigger on week changes too

  const handleScheduleClick = (schedule: { eventSlug: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    const url = `/events/${schedule.eventSlug}?fromList=true&${params.toString()}`;
    router.push(url);
  };

  const handleToggleFavorited = (val: boolean) => {
    setShowFavorited(val);
    posthog.capture('calendar_visibility_toggled', { filter: 'favorited', visible: val });
  };

  const handleToggleAdded = (val: boolean) => {
    setShowAdded(val);
    posthog.capture('calendar_visibility_toggled', { filter: 'addedToCalendar', visible: val });
  };

  const labels = {
    prevWeekLabel: t('calendarPrevWeekLabel'),
    nextWeekLabel: t('calendarNextWeekLabel'),
    todayLabel: t('calendarTodayLabel'),
    selectWeekLabel: t('calendarSelectWeekLabel'),
    chooseWeekLabel: t('calendarChooseWeekLabel'),
    belowLabel: (count: number, hasMore: boolean) =>
      t('calendarBelowLabel', { count: count === 0 ? '…' : hasMore ? `${count}+` : String(count) }),
    progressLabel: (shown: number, total: string) => t('calendarProgressLabel', { shown, total }),
    allShownLabel: (total: number) => t('calendarAllShownLabel', { total }),
    loadMoreLabel: t('calendarLoadMoreLabel'),
    loadingMoreLabel: t('calendarLoadingMoreLabel'),
    multiDaySegmentLabel: (dayNumber: number, totalDays: number) => t('calendarMultiDaySegmentLabel', { dayNumber, totalDays }),
    loadingText: tCalendar('loadingText'),
    favoriteToggleLabel: tCalendar('favoriteToggleLabel'),
    // Story 1.i1o Task 4.3: replaced from MyCalendarPage.favoritedBadgeLabel/addedToCalendarBadgeLabel
    // with the new shared WeeklyCalendarView namespace, avoiding a dual-source-of-truth for the
    // same two badges across the app. The old MyCalendarPage keys stay in the locale JSON (unused),
    // per this story's Out of Scope.
    favoritedBadgeLabel: tCalendar('favoritedBadgeLabel'),
    addedToCalendarBadgeLabel: tCalendar('addedToCalendarBadgeLabel'),
    tillLabel: tCalendar('tillLabel'),
    rangeFilterGroupLabel: tCalendar('rangeFilterGroupLabel'),
    startsWeekLabel: tCalendar('startsWeekLabel'),
    endsWeekLabel: tCalendar('endsWeekLabel'),
    startsDayLabel: tCalendar('startsDayLabel'),
    endsDayLabel: tCalendar('endsDayLabel'),
    noSchedulesLabel: tCalendar('noSchedulesLabel'),
    noSchedulesWeekLabel: tCalendar('noSchedulesWeekLabel'),
    statusEnded: tCalendar('statusEnded'),
    statusHappeningNow: tCalendar('statusHappeningNow'),
    statusEndsToday: tCalendar('statusEndsToday'),
    statusEndsAt: tCalendar.raw('statusEndsAt'),
    statusInHours: tCalendar.raw('statusInHours'),
    statusInDays: tCalendar.raw('statusInDays'),
    statusUpcoming: tCalendar('statusUpcoming'),
    tomorrow: tCalendar('tomorrow'),
    nearbyBadge: (distanceKm: number) => formatLocalizedNearbyBadgeDistance(locale, distanceKm),
    dayOfWeekLabels,
  };

  const getWeekRange = (date: Date) => {
    const iso = date.toISOString().slice(0, 10);
    const start = new Date(`${getWeekStart(iso)}T12:00:00Z`);
    const end = new Date(`${getWeekEnd(getWeekStart(iso))}T12:00:00Z`);
    return { start, end };
  };

  // Task 4.7 (Story 1.i1d AC3): this page has no sibling card view, so it
  // instantiates its own favorite-toggle mutation, reusing the exact
  // optimistic-update shape used by home-content.tsx/account-content.tsx but
  // flattened for this page's non-infinite (single `events.items`) query shape.
  // The React Query hook is defined unconditionally (before the `if (!session)`
  // early return) to satisfy React's Rules of Hooks.
  const queryClient = useQueryClient();
  const { mutate: toggleFavorite } = useToggleFavoriteMutation(graphqlClient, {
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ['events', 'my-calendar'] });
      const previousData = queryClient.getQueryData(['events', 'my-calendar', queryCondition]);

      queryClient.setQueriesData({ queryKey: ['events', 'my-calendar'] }, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          events: {
            ...old.events,
            items: old.events.items.map((item: any) =>
              item.id === variables.eventId
                ? {
                    ...item,
                    isFavorited: !item.isFavorited,
                    favoriteCount: Math.max(0, (item.favoriteCount ?? 0) + (item.isFavorited ? -1 : 1)),
                  }
                : item
            ),
          },
        };
      });

      return { previousData };
    },
    onError: (err, variables, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(['events', 'my-calendar', queryCondition], context.previousData);
      }
    },
    onSuccess: (data, variables) => {
      // The Discovery cards (frozen for the visit) and every other card cache say what the server says (`favorite-cache.ts`).
      confirmFavorite(queryClient, String(variables.eventId), data.toggleFavorite.isFavorited)
      posthog.capture(data.toggleFavorite.isFavorited ? 'event_favorited' : 'event_unfavorited', {
        eventId: variables.eventId,
      });
    },
  });

  if (!session) {
    return null;
  }

  return (
    <PageContainer>
      <AppHeader />
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-3xl font-bold">{t('title')}</h1>
        
        {/* Toggles */}
        <div className="flex items-center gap-4 flex-wrap bg-gray-50 dark:bg-slate-900 border border-gray-100 dark:border-slate-800 p-2 px-3 rounded-lg">
          <Checkbox
            id="toggle-favorited"
            label={t('showFavoritedLabel')}
            checked={showFavorited}
            onChange={handleToggleFavorited}
          />
          <Checkbox
            id="toggle-added"
            label={t('showAddedToCalendarLabel')}
            checked={showAdded}
            onChange={handleToggleAdded}
          />
        </div>
      </div>

      <WeeklyCalendarView
        weekStart={weekStart}
        schedules={schedules}
        getWeekRange={getWeekRange}
        onToday={handleToday}
        onPrevWeek={handlePrevWeek}
        isPrevWeekDisabled={isPrevWeekDisabled}
        onNextWeek={handleNextWeek}
        onSelectWeek={handleSelectWeek}
        onScheduleClick={handleScheduleClick}
        onFavoriteToggle={(schedule) => schedule.eventId && toggleFavorite({ eventId: schedule.eventId })}
        status={status === 'pending' ? 'loading' : (status as any)}
        errorMessage={errorMessage}
        errorDetail={errorDetail}
        labels={labels}
      />
    </PageContainer>
  );
}
