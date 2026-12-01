"use client";

import React, { useMemo } from 'react';
import { useQueryState, parseAsString } from 'nuqs';
import { useTranslations, useLocale } from 'next-intl';
import { useGetEventsForCalendarQuery } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { buildAccountCalendarQueryCondition } from '@festgrid/domain/events';
import { WeeklyCalendarView, useWeeklyCalendarController, getWeekStart, getWeekEnd, formatLocalizedNearbyBadgeDistance } from '@festgrid/ui';
import { useRouter } from '@/i18n/navigation';
import { useSearchParams } from 'next/navigation';
import { usePostHog } from '@festgrid/analytics';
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

interface AccountCalendarViewProps {
  q: string;
  types: string[];
  categories: string[];
  profile: {
    id: string;
    accountId: string;
    platform: string;
    displayName: string;
  };
  onFavoriteToggle?: (eventId: string) => void;
}

export default function AccountCalendarView({ q, types, categories, profile, onFavoriteToggle }: AccountCalendarViewProps) {
  const t = useTranslations('AccountPage');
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

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [week, setWeek] = useQueryState(
    'week',
    parseAsString.withDefault(todayStr)
  );

  const weekStart = useMemo(() => getWeekStart(week), [week]);
  const weekEnd = useMemo(() => getWeekEnd(weekStart), [weekStart]);

  const queryCondition = useMemo(() => {
    return buildAccountCalendarQueryCondition({
      search: q,
      types,
      categories,
      weekStart,
      weekEnd,
      profileId: profile.id,
    });
  }, [q, types, categories, weekStart, weekEnd, profile.id]);

  const timezone = useViewerTimezone();
  const { data, status: queryStatus, error: queryError } = useGetEventsForCalendarQuery(
    graphqlClient,
    {
      limit: 1000,
      query: queryCondition,
      timezone,
    },
    {
      queryKey: ['events', 'account-calendar', queryCondition, timezone],
    }
  );

  // Story 1.3k Task 9 (AC2/AC3 end-to-end) — GQL-to-domain enum mapping applied before the raw
  // events reach `useWeeklyCalendarController`'s shared `mapCalendarSchedules` (packages/ui).
  const mappedRawEvents = useMemo(() => mapEventsDayOfWeek(data?.events?.items), [data?.events?.items]);

  const {
    schedules,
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

  const handleScheduleClick = (schedule: { eventSlug: string }) => {
    const paramsStr = searchParams.toString();
    const url = `/events/${schedule.eventSlug}?fromList=account${paramsStr ? `&${paramsStr}` : ''}`;
    router.push(url);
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

  return (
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
      onFavoriteToggle={
        onFavoriteToggle
          ? (schedule) => schedule.eventId && onFavoriteToggle(schedule.eventId)
          : undefined
      }
      status={status === 'pending' ? 'loading' : (status as any)}
      errorMessage={errorMessage}
      errorDetail={errorDetail}
      labels={labels}
    />
  );
}
