import { useMemo } from 'react';
import { computeDistanceKm } from '@festgrid/domain/geolocation';
import type { WeeklyCalendarViewScheduleShape } from '../features/events/WeeklyCalendarView.types';
import type {
  CalendarSourceEvent,
  WeeklyCalendarControllerOptions,
  WeeklyCalendarControllerResult,
} from './useWeeklyCalendarController.types';

const parseDateOnly = (dateStr: string) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

const formatIsoDate = (value: Date) => {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const shiftDate = (date: Date, days: number) => {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
};

export const getWeekStart = (dateStr: string) => {
  const d = parseDateOnly(dateStr);
  const day = d.getUTCDay();
  const mondayOffset = (day + 6) % 7;
  const monday = shiftDate(d, -mondayOffset);
  return formatIsoDate(monday);
};

export const getWeekEnd = (weekStartStr: string) => {
  const d = parseDateOnly(weekStartStr);
  const sunday = shiftDate(d, 6);
  return formatIsoDate(sunday);
};

/**
 * Story 1.i1h Task 8.3 — the event → schedule mapping extracted into an exported pure function.
 *
 * `CalendarView.tsx`'s day-scoped overflow `useInfiniteQuery` returns *additional* pages of the
 * same `Event`-shaped rows the week-level fetch returns, and those pages must be mapped into
 * `WeeklyCalendarViewScheduleShape` exactly the way `rawEvents` already is. Exporting the one
 * mapping (instead of duplicating it in `apps/web`) is what keeps the two lists identical —
 * including `distanceKm`, `locationName` and `imageUrl`, which the overflowing cards need.
 */
export function mapCalendarSchedules<TEvent = CalendarSourceEvent, TSchedule = WeeklyCalendarViewScheduleShape>(
  rawEvents: TEvent[] | null | undefined,
  viewerCoord?: { latitude: number; longitude: number }
): TSchedule[] {
  const events = rawEvents ?? [];
  return events.flatMap((rawEvent) => {
    const event = rawEvent as CalendarSourceEvent;
    // Story 11.13 (AD-58 Rule 3): a row the server did not flag (`isDisplay === false`) never reaches the calendar.
    // A payload without the field (older cache) keeps every row.
    return (event.schedules || []).filter((schedule) => schedule.isDisplay !== false).map((schedule) => {
      const targetCoords = schedule.locationDetails?.coordinates;
      const distanceKm =
        viewerCoord && targetCoords
          ? computeDistanceKm(viewerCoord, { latitude: targetCoords.lat, longitude: targetCoords.lng })
          : undefined;

      return {
        id: schedule.id,
        eventSlug: event.slug,
        eventName: event.eventName,
        isMainSchedule: schedule.isMainSchedule,
        // Bucket by the display dates when the server sent them (a dummy date for a registration-only
        // competition); otherwise the real dates, exactly as before.
        eventStartDate: schedule.displayStartDate ?? schedule.eventStartDate,
        eventEndDate: schedule.displayEndDate ?? schedule.eventEndDate,
        eventStartTime: schedule.eventStartTime,
        eventEndTime: schedule.eventEndTime,
        isFavorited: !!event.isFavorited,
        favoriteCount: event.favoriteCount,
        isAddedToCalendar: !!schedule.isAddedToCalendar,
        eventId: event.id,
        imageUrl: event.imageUrl,
        // Story 1.3k (AC4/AC7/AC8) — passthrough only: the caller is responsible for mapping the
        // GraphQL-generated `DayOfWeek` enum to domain's own enum before `rawEvents` reaches this
        // function (packages/ui must not depend on apps/web's generated types/mapping module — see
        // the story's "Mapping boundary placement" Dev Note). This shared mapper simply forwards
        // whatever value is already on `schedule.applicableDaysOfWeek`.
        applicableDaysOfWeek: schedule.applicableDaysOfWeek,
        // The schedule's own timezone + status: the calendar card resolves it (RESOLVED only) via
        // `resolveScheduleTimezone`, so date/time -- and a date with no time -- render in the venue's zone.
        timezone: schedule.timezone,
        timezoneStatus: schedule.timezoneStatus,
        stage: schedule.stage,
        isDisplay: schedule.isDisplay,
        displayIsDummy: schedule.displayIsDummy,
        // BUG-042 (AC-IMG-1): single shared mapping point for every calendar surface
        // (CalendarView, FeedCalendarView, AccountCalendarView, my-calendar-content) —
        // the imageUrl -> imageFallbackUrl retry chain's second URL.
        imageFallbackUrl: event.durableImageUrl,
        // Story 1.i1g AC10 — venue text for the spanning calendar grid item card.
        // `location` is already selected at the Event level by both calendar GraphQL
        // queries, so this is purely a dropped-mapping fix (no query/codegen change),
        // matching EventListView.tsx's existing `locationName` mapping precedent.
        locationName: event.location ?? undefined,
        distanceKm,
      };
    });
  }) as unknown as TSchedule[];
}

export function useWeeklyCalendarController<TEvent = CalendarSourceEvent, TSchedule = WeeklyCalendarViewScheduleShape>(
  options: WeeklyCalendarControllerOptions<TEvent>
): WeeklyCalendarControllerResult<TSchedule> {
  const {
    week,
    setWeek,
    todayStr,
    rawEvents,
    queryStatus,
    queryError,
    onNavigate,
    errorStateLabel = 'An error occurred',
    viewerCoord,
  } = options;

  const weekStart = useMemo(() => getWeekStart(week), [week]);
  const weekEnd = useMemo(() => getWeekEnd(weekStart), [weekStart]);
  const currentWeekStart = useMemo(() => getWeekStart(todayStr), [todayStr]);
  const isPrevWeekDisabled = weekStart <= currentWeekStart;

  const schedules = useMemo(
    () => mapCalendarSchedules<TEvent, TSchedule>(rawEvents, viewerCoord),
    [rawEvents, viewerCoord]
  );

  const handlePrevWeek = () => {
    if (isPrevWeekDisabled) return;
    const current = parseDateOnly(weekStart);
    const newWeek = formatIsoDate(shiftDate(current, -7));
    setWeek(newWeek);
    if (onNavigate) {
      onNavigate('previous', newWeek);
    }
  };

  const handleNextWeek = () => {
    const current = parseDateOnly(weekStart);
    const newWeek = formatIsoDate(shiftDate(current, 7));
    setWeek(newWeek);
    if (onNavigate) {
      onNavigate('next', newWeek);
    }
  };

  const handleSelectWeek = (dateStr: string) => {
    const newWeek = getWeekStart(dateStr);
    setWeek(newWeek);
    if (onNavigate) {
      onNavigate('select', newWeek);
    }
  };

  const handleToday = () => {
    const normalizedToday = getWeekStart(todayStr);
    setWeek(normalizedToday);
    if (onNavigate) {
      onNavigate('today', normalizedToday);
    }
  };

  const status = queryStatus === 'pending' ? 'loading' : queryStatus;
  const errorMessage = errorStateLabel;
  const errorDetail = queryError
    ? (queryError as Error).message || JSON.stringify(queryError)
    : undefined;

  return {
    weekStart,
    weekEnd,
    schedules: schedules as TSchedule[],
    status,
    errorMessage,
    errorDetail,
    handlePrevWeek,
    handleNextWeek,
    handleSelectWeek,
    handleToday,
    isPrevWeekDisabled,
  };
}
