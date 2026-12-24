import React from 'react';
import { AlertCircle, Calendar, CalendarCheck, CalendarPlus, DollarSign, Star, User } from 'lucide-react';
import { isOnlineOnlyPlace, getMonthDateParts, getMonthRowStatus, resolveScheduleTimezone } from '@festgrid/domain/events';
import { buildLocationSearchQuery } from '@festgrid/domain/geolocation';
import type { EventDetailViewLabels, ScheduleDetail } from './EventDetailView.types';
import { EventPlaceChip } from './EventPlaceChip';
import { formatPlaceDistance, type PlaceCoordinate } from './place-distance';
import { useViewerCoordinate } from '../../hooks/useViewerCoordinate';
import { LocationLink } from '../../core/LocationLink';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { getScheduleTimeState, type ScheduleTimeState } from './schedule-time-state';

/**
 * Story 11.9 -- one location line: the map link for a place, plain text for an online-only location ("Zoom", "Online"). An online-only
 * location has no place to open on a map, so it renders no link and no icon, and keeps the inherited text colour. The decision reads the
 * text and its keywords (not a stored resolution), so it also holds for old rows and follows a moderator's edit.
 *
 * `ownKeywords` are the keywords that belong to `name`, the same ones the backend decides with; `keywords` are the ones the map search
 * uses, which may be borrowed from the event. `searchQuery` is built here so an online-only line never pays for it.
 */
function LocationLine({
  name,
  keywords,
  ownKeywords,
  distance,
  distanceFromYouLabel,
}: {
  name: string;
  keywords?: readonly string[] | null;
  ownKeywords?: readonly string[] | null;
  /** The formatted distance ("2,4 km") of this place; shown after the name, never cut. */
  distance?: string | null;
  distanceFromYouLabel?: string;
}) {
  if (isOnlineOnlyPlace(name, ownKeywords)) return <span>{name}</span>;
  return (
    <>
      <LocationLink name={name} searchQuery={buildLocationSearchQuery({ keywords, name })} />
      {distance ? (
        <>
          <span aria-hidden="true" className="shrink-0">
            •
          </span>
          <span data-place-distance className="shrink-0 whitespace-nowrap">
            {distance}
            {distanceFromYouLabel ? <span className="sr-only"> {distanceFromYouLabel}</span> : null}
          </span>
        </>
      ) : null}
    </>
  );
}

type LabelledStage = 'event' | 'registration' | 'submission' | 'announcement' | 'preparation';
const LABELLED_STAGES: readonly string[] = ['event', 'registration', 'submission', 'announcement', 'preparation'];

export interface EventScheduleTimelineProps {
  schedules: ScheduleDetail[];
  labels: EventDetailViewLabels;
  /** The event's place, shown at the right of the heading when filled. */
  place?: string | null;
  /** The event's own place coordinate (distance on the heading chip). */
  placeCoordinate?: PlaceCoordinate | null;
  /** True when the event-level `location` is filled; a schedule without its own location falls back to it. */
  hasEventLocation: boolean;
  location: string;
  locationKeywords?: readonly string[] | null;
  now: Date;
  viewerTimezone?: string;
  locale: string;
  /** The real date line of a schedule (venue wall clock). */
  formatScheduleDate: (schedule: ScheduleDetail) => string;
  onAddToCalendar?: (selectedScheduleIds: string[]) => void | Promise<void>;
  onResolveScheduleTimezone?: (scheduleId: string, timezone: string) => void;
}

/** A dummy date: a flagged row whose stage is neither `event` nor `other` (PRD FR136). */
function isDummyRow(schedule: ScheduleDetail): boolean {
  return !!schedule.displayIsDummy && !!schedule.stage && schedule.stage !== 'event' && schedule.stage !== 'other';
}

/** Story 11.33 part B: "May 2027" / "Mei 2027" from the first day of a month; `null` when the value is not a date. */
function formatMonthYear(locale: string, month: string): string | null {
  const date = new Date(`${month}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return null;
  }
}

/** The long day, or `null` when the value is missing or not a date (the dummy sentence then falls back to the plain date row). */
function formatDisplayDay(locale: string, day: string | null | undefined): string | null {
  if (!day) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T00:00:00Z` : day);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return null;
  }
}

/** The day a dummy sentence names: the end of a window (registration, submission), else the day itself. May be missing. */
function dummyDay(schedule: ScheduleDetail): string | null | undefined {
  const windowStage = schedule.stage === 'registration' || schedule.stage === 'submission';
  const start = schedule.displayStartDate ?? schedule.eventStartDate;
  const end = schedule.displayEndDate ?? schedule.eventEndDate ?? start;
  return windowStage ? end : start;
}

// The status badge of the owner prototype (`neobrutalism/event-detail-timeline.html`, 2026-12-20): mono capitals with a 2 px ink border; the
// running one is a yellow pill tilted -1deg, an upcoming one is a dashed outline, an ended one is muted. Always words, never colour alone.
const BADGE_CLASS: Record<ScheduleTimeState, string> = {
  NOW: 'bg-brand text-brand-foreground border-ink -rotate-1',
  UPCOMING: 'bg-background text-foreground border-dashed border-ink',
  ENDED: 'bg-muted text-muted-foreground border-border',
};

/**
 * Story 11.25 (PB7): "Schedule and stages". A vertical rail; one card per schedule with the time badge (text, not colour alone), the
 * stored stage label, the title, the date line (the full dummy-date sentence when `displayIsDummy`), the existing location, performers,
 * price and timezone-clarification content, and the per-schedule calendar toggle (the visible word "Remind me", name "Remind me: Add to Calendar", `aria-pressed`).
 *
 * Look (owner prototype `neobrutalism/event-detail-timeline.html`, 2026-12-20, detail page stage 3): a 2 px ink rail with square nodes (the running
 * one yellow with a pulsing dot, the climax a star on the highlight orange), outlined cards with the hard shadow, the running card tinted yellow
 * (this replaces the "no tint" of PB7 / Z3), mono date lines, a boxed place chip, and a pressed-in "Remind me" button.
 */
export const EventScheduleTimeline: React.FC<EventScheduleTimelineProps> = ({
  schedules,
  labels,
  place,
  placeCoordinate,
  location,
  locationKeywords,
  now,
  viewerTimezone,
  locale,
  formatScheduleDate,
  onAddToCalendar,
  onResolveScheduleTimezone,
}) => {
  const viewer = useViewerCoordinate();
  const [timezoneStates, setTimezoneStates] = React.useState<Record<string, { value: string }>>({});
  const badgeText: Record<ScheduleTimeState, string> = {
    NOW: labels.scheduleStatusNow,
    UPCOMING: labels.scheduleStatusUpcoming,
    ENDED: labels.scheduleStatusEnded,
  };
  // `event` is a distinguishing label only when the event also has a registration, submission, announcement or preparation row; while
  // every stored row is still `event` a "Main event" label on each card would say nothing.
  const hasOtherStages = schedules.some((s) => !!s.stage && s.stage !== 'event' && s.stage !== 'other');
  const stageLabelOf = (schedule: ScheduleDetail): string | null => {
    const stage = schedule.stage;
    if (!stage || !LABELLED_STAGES.includes(stage)) return null;
    if (stage === 'event' && !hasOtherStages) return null;
    return labels.stageLabels?.[stage as LabelledStage] ?? null;
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {/* Outside the heading: its text stays exactly the heading label (a heading's name is its text, and tests and tools read it). */}
          {labels.schedulePillLabel && (
            <span aria-hidden="true" className="shrink-0 -rotate-2 rounded-md border-2 border-ink bg-secondary px-2 py-0.5 font-mono text-[11px] font-bold text-secondary-foreground shadow-sm">
              {labels.schedulePillLabel}
            </span>
          )}
          <h2 className="min-w-0 text-sm font-bold uppercase tracking-wider text-foreground">{labels.scheduleHeading}</h2>
        </div>
        <EventPlaceChip
          place={place}
          keywords={locationKeywords}
          labels={{ mapTrustLabel: labels.directionsTrustLine, newTabLabel: labels.linkOpensNewTabLabel, distanceFromYouLabel: labels.distanceFromYouLabel }}
          coordinate={placeCoordinate}
          className="flex min-w-0 items-center gap-1.5 rounded-md border-2 border-ink bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground shadow-sm"
        />
      </div>
      {schedules.length > 0 ? (
        <ul className="relative flex flex-col gap-4 ps-7 before:absolute before:bottom-3 before:start-2.5 before:top-3 before:w-0.5 before:bg-ink before:content-['']">
          {schedules.map((schedule, idx) => {
            const scheduleAsHeader = !schedule.title && schedules.length === 1;
            // Story 11.33 part B: a `month` row has no day to run against. Its badge says upcoming before the month, "this month" during it
            // (first to last day) and ended after; it is never NOW (no live highlight), its sentence says the date is not announced and
            // it has no calendar toggle. A `day` row, or a malformed `month` row, takes the normal path below.
            const monthParts = getMonthDateParts(schedule);
            const monthStatus = monthParts ? getMonthRowStatus(monthParts, now, resolveScheduleTimezone(schedule) ?? viewerTimezone) : null;
            const monthLong = monthParts ? formatMonthYear(locale, monthParts.month) : null;
            const monthSentence = monthLong ? (labels.monthDateSentence?.(monthLong) ?? null) : null;
            const isMonthRow = monthStatus !== null && monthSentence !== null;
            const monthBadgeText = isMonthRow
              ? {
                  UPCOMING: labels.scheduleStatusMonthUpcoming ?? labels.scheduleStatusUpcoming,
                  THIS_MONTH: labels.scheduleStatusThisMonth ?? labels.scheduleStatusUpcoming,
                  ENDED: labels.scheduleStatusMonthEnded ?? labels.scheduleStatusEnded,
                }[monthStatus]
              : null;
            const state: ScheduleTimeState = isMonthRow
              ? monthStatus === 'ENDED'
                ? 'ENDED'
                : 'UPCOMING'
              : getScheduleTimeState(schedule, now, viewerTimezone);
            const stageLabel = stageLabelOf(schedule);
            const dummyDayText = isDummyRow(schedule) ? formatDisplayDay(locale, dummyDay(schedule)) : null;
            const dummySentence = dummyDayText ? (labels.dummyDateSentence?.(schedule.stage as string, dummyDayText) ?? null) : null;
            const dateText = monthSentence && isMonthRow ? monthSentence : (dummySentence ?? formatScheduleDate(schedule));
            // The climax: the main event of an event that has other stages (registration, submission...), the prototype's star row.
            const isClimax = schedule.stage === 'event' && hasOtherStages;
            const emphasis = state === 'NOW' || isClimax;
            return (
              <li
                key={schedule.id ?? idx}
                className={`relative flex flex-col gap-2.5 rounded-lg border-2 border-ink p-4 text-card-foreground shadow ${
                  state === 'NOW' ? 'bg-brand/35 dark:bg-brand/20' : 'bg-card'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute -start-7 top-3.5 flex h-5 w-5 items-center justify-center rounded-md border-2 border-ink ${
                    isClimax ? 'bg-highlight shadow-sm' : state === 'NOW' ? 'bg-brand shadow-sm' : 'bg-card'
                  }`}
                >
                  {isClimax ? (
                    <Star className="h-2.5 w-2.5 fill-current text-highlight-foreground" />
                  ) : state === 'NOW' ? (
                    <span className="h-2 w-2 rounded-full bg-secondary motion-safe:animate-pulse" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-ink" />
                  )}
                </span>
                {/* Compact like the owner's markup: the state and stage pills sit on one line beside the remind button and only wrap onto a second line when they do not fit; the title, the date line and the place chip then use the full card width below. */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 flex-wrap items-start gap-1.5">
                    {/* The climax row of a not yet started stage shows only its "Main event" pill (the prototype's star row); a running or ended one keeps its state. */}
                    {(isMonthRow || !(isClimax && stageLabel && state === 'UPCOMING')) && (
                      <span className={`rounded-md border-2 px-1.5 py-px font-mono text-[11px] font-bold uppercase leading-4 ${BADGE_CLASS[state]}`}>{monthBadgeText ?? badgeText[state]}</span>
                    )}
                    {stageLabel && (
                      <span
                        className={`rounded-md border-2 border-ink px-1.5 py-px font-mono text-[11px] font-bold uppercase leading-4 ${
                          isClimax ? 'rotate-1 bg-highlight text-highlight-foreground' : 'bg-background text-foreground'
                        }`}
                      >
                        {stageLabel}
                      </span>
                    )}
                  </div>
                  {/* A `month` row has no day to remind about; the API refuses its id (Story 11.33 part A), so the control is not shown even for a malformed one. */}
                  {onAddToCalendar && schedule.datePrecision !== 'month' && (
                    <button
                      type="button"
                      onClick={() => {
                        // onAddToCalendar takes the FULL intended selection (same contract as the dialog's confirm): flip only this
                        // schedule against what is already added, never "just this one", which would un-add every other added schedule.
                        const addedIds = schedules.filter((s) => s.isAddedToCalendar).map((s) => s.id);
                        onAddToCalendar(
                          schedule.isAddedToCalendar ? addedIds.filter((id) => id !== schedule.id) : [...addedIds, schedule.id],
                        );
                      }}
                      className={`${BUTTON_PRESS_CLASS} -my-1 inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-card px-3 text-xs font-bold text-card-foreground transition-[transform,box-shadow,background-color] hover:bg-brand hover:text-brand-foreground aria-pressed:bg-brand aria-pressed:text-brand-foreground motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
                      aria-label={`${labels.scheduleRemindLabel}: ${labels.addToCalendarButtonLabel}`}
                      aria-pressed={!!schedule.isAddedToCalendar}
                    >
                      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                      {/* The visible word stays at every width (owner decision 2026-12-18; the prototype hides it on phones); it is the start of the accessible name (WCAG 2.5.3). 12 px now, so rule A-11's 10 px exception is not used here any more. */}
                      <span className="leading-none">{labels.scheduleRemindLabel}</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="min-w-0 break-words text-base font-bold leading-6 text-foreground">
                    {scheduleAsHeader ? dateText : schedule.title || `${labels.defaultScheduleTitle} ${idx + 1}`}
                  </h3>
                  {!scheduleAsHeader && (
                    <p className={`flex items-center gap-1.5 font-mono text-xs text-foreground ${emphasis ? 'font-semibold' : 'font-normal'}`}>
                      {emphasis ? (
                        <CalendarCheck className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                      ) : (
                        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{dateText}</span>
                    </p>
                  )}
                </div>
                {(schedule.location && schedule.location !== location) || schedule.performers || schedule.ticketPrice ? (
                  <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                    {/* A place chip only when the stage is somewhere else: the event's own place is already in the heading row (prototype), repeating it on every card says nothing. On its own row, as wide as its text and never wider than the card. */}
                    {schedule.location && schedule.location !== location ? (
                      <address className="not-italic flex w-fit max-w-full items-start gap-1.5 rounded-md border border-ink bg-background px-2 py-0.5 text-[11px] font-semibold leading-normal text-foreground">
                        <span className="sr-only">{labels.locationLabel}:</span>
                        <LocationLine
                          name={schedule.location}
                          keywords={schedule.locationKeywords?.length ? schedule.locationKeywords : locationKeywords}
                          ownKeywords={schedule.locationKeywords}
                          distance={formatPlaceDistance(locale, viewer, schedule.locationDetails?.coordinates)}
                          distanceFromYouLabel={labels.distanceFromYouLabel}
                        />
                      </address>
                    ) : null}

                    {schedule.performers && (
                      <div className="flex items-start gap-2">
                        <User className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <div>
                          <span className="sr-only">{labels.performersLabel}:</span>
                          <span>{schedule.performers}</span>
                        </div>
                      </div>
                    )}

                    {schedule.ticketPrice && (
                      <div className="flex items-start gap-2">
                        <DollarSign className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <div>
                          <span className="sr-only">{labels.ticketPriceLabel}:</span>
                          <span>{schedule.ticketPrice}</span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
                {schedule.timezoneStatus === 'NEEDS_CLARIFICATION' && onResolveScheduleTimezone && (
                  <div className="flex items-start gap-2 rounded border border-yellow-200 bg-yellow-50 p-3 dark:border-yellow-800 dark:bg-yellow-900/20">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-600 dark:text-yellow-500" />
                    <div className="flex flex-1 flex-col gap-2">
                      <p className="text-sm text-yellow-800 dark:text-yellow-200">{labels.timezoneClarificationLabel}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={timezoneStates[schedule.id]?.value || ''}
                          onChange={(e) => setTimezoneStates((prev) => ({ ...prev, [schedule.id]: { value: e.target.value } }))}
                          placeholder={labels.timezoneSelectPlaceholder}
                          className="rounded border border-yellow-300 bg-white px-2 py-1 text-sm text-gray-900 dark:border-yellow-700 dark:bg-gray-900 dark:text-gray-100"
                          aria-label={labels.timezoneSelectLabel}
                        />
                        <button
                          onClick={() => {
                            const value = timezoneStates[schedule.id]?.value;
                            if (value) {
                              onResolveScheduleTimezone(schedule.id, value);
                              setTimezoneStates((prev) => ({ ...prev, [schedule.id]: { value: '' } }));
                            }
                          }}
                          disabled={!timezoneStates[schedule.id]?.value}
                          className="rounded bg-primary px-3 py-1 text-sm text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {labels.timezoneSubmitLabel}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              </li>
            );
          })}
        </ul>
      ) : (
        <p className="italic text-muted-foreground">{labels.noSchedulesLabel}</p>
      )}
    </section>
  );
};
