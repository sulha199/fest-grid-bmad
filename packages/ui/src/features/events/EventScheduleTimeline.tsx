import React from 'react';
import { AlertCircle, CalendarPlus, DollarSign, MapPin, User } from 'lucide-react';
import { isOnlineOnlyPlace } from '@festgrid/domain/events';
import { buildLocationSearchQuery } from '@festgrid/domain/geolocation';
import type { EventDetailViewLabels, ScheduleDetail } from './EventDetailView.types';
import { LocationLink } from '../../core/LocationLink';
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
}: {
  name: string;
  keywords?: readonly string[] | null;
  ownKeywords?: readonly string[] | null;
}) {
  if (isOnlineOnlyPlace(name, ownKeywords)) return <span>{name}</span>;
  return <LocationLink name={name} searchQuery={buildLocationSearchQuery({ keywords, name })} />;
}

type LabelledStage = 'event' | 'registration' | 'submission' | 'announcement' | 'preparation';
const LABELLED_STAGES: readonly string[] = ['event', 'registration', 'submission', 'announcement', 'preparation'];

export interface EventScheduleTimelineProps {
  schedules: ScheduleDetail[];
  labels: EventDetailViewLabels;
  /** The event's place, shown at the right of the heading when filled. */
  place?: string | null;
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

const BADGE_CLASS: Record<ScheduleTimeState, string> = {
  NOW: 'bg-emerald-700 text-white border-transparent',
  UPCOMING: 'bg-muted text-foreground border-border',
  ENDED: 'bg-muted text-muted-foreground border-border',
};

/**
 * Story 11.25 (PB7): "Schedule and stages". A vertical rail; one card per schedule with the time badge (text, not colour alone), the
 * stored stage label, the title, the date line (the full dummy-date sentence when `displayIsDummy`), the existing location, performers,
 * price and timezone-clarification content, and the per-schedule calendar toggle (the visible word "Remind me" at 10 px by rule A-11, name "Remind me: Add to Calendar", `aria-pressed`). The running card has no tint.
 */
export const EventScheduleTimeline: React.FC<EventScheduleTimelineProps> = ({
  schedules,
  labels,
  place,
  hasEventLocation,
  location,
  locationKeywords,
  now,
  viewerTimezone,
  locale,
  formatScheduleDate,
  onAddToCalendar,
  onResolveScheduleTimezone,
}) => {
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
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">{labels.scheduleHeading}</h2>
        {place ? (
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </span>
        ) : null}
      </div>
      {schedules.length > 0 ? (
        <ul className="relative flex flex-col gap-5 ps-6 before:absolute before:bottom-2 before:start-[7px] before:top-2 before:w-0.5 before:bg-border before:content-['']">
          {schedules.map((schedule, idx) => {
            const scheduleAsHeader = !schedule.title && schedules.length === 1;
            const state = getScheduleTimeState(schedule, now, viewerTimezone);
            const stageLabel = stageLabelOf(schedule);
            const dummyDayText = isDummyRow(schedule) ? formatDisplayDay(locale, dummyDay(schedule)) : null;
            const dummySentence = dummyDayText ? (labels.dummyDateSentence?.(schedule.stage as string, dummyDayText) ?? null) : null;
            const dateText = dummySentence ?? formatScheduleDate(schedule);
            return (
              <li
                key={schedule.id ?? idx}
                className={`relative flex flex-col gap-3 rounded-xl border p-4 ${
                  state === 'NOW' ? 'border-primary/30 bg-card' : 'bg-card'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute -start-6 top-5 h-4 w-4 rounded-full border-2 ${
                    state === 'NOW' ? 'border-primary bg-primary' : 'border-border bg-background'
                  }`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded border px-2 py-0.5 text-xs font-bold uppercase ${BADGE_CLASS[state]}`}>{badgeText[state]}</span>
                  {stageLabel && (
                    <span className="rounded border border-border bg-background px-2 py-0.5 text-xs font-semibold text-foreground">{stageLabel}</span>
                  )}
                </div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 break-words text-sm font-bold text-foreground">
                    {scheduleAsHeader ? dateText : schedule.title || `${labels.defaultScheduleTitle} ${idx + 1}`}
                  </h3>
                  {onAddToCalendar && (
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
                      className="-my-2 -me-2 inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full px-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={labels.scheduleRemindLabel ? `${labels.scheduleRemindLabel}: ${labels.addToCalendarButtonLabel}` : labels.addToCalendarButtonLabel}
                      aria-pressed={!!schedule.isAddedToCalendar}
                    >
                      <CalendarPlus
                        className={`h-5 w-5 ${schedule.isAddedToCalendar ? 'fill-primary text-primary' : 'text-muted-foreground'}`}
                        aria-hidden="true"
                      />
                      {/* Rule A-11 (owner decision 2026-12-18): the one 10 px text, a control label; its words are inside the accessible name (WCAG 2.5.3). */}
                      {labels.scheduleRemindLabel && <span className="text-[10px] font-medium leading-none text-muted-foreground">{labels.scheduleRemindLabel}</span>}
                    </button>
                  )}
                </div>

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

                <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                  {!scheduleAsHeader && <p className="font-medium text-foreground">{dateText}</p>}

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
                      <LocationLine name={location} keywords={locationKeywords} ownKeywords={locationKeywords} />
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
