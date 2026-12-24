import { buildCalendarEntry, buildCalendarFileName, type CalendarEntry } from '@festgrid/domain/events';
import { GetEventForIcsExportDocument, type GetEventForIcsExportQuery } from '@/generated/graphql';
import { buildEventSharePayload } from '@/features/events/share-event';
import { graphqlClient } from '@/lib/graphql-client';
import { calendarIntlLocale, getCalendarEntryLabels, type CalendarLocale } from './calendarLabels';

export type CalendarEntriesResult =
  | { ok: true; entries: CalendarEntry[]; fileName: string }
  | { ok: false; error: 'Event not found' | 'No matching schedules found' };

/** Reads the public event and turns the asked schedules (all when none is named) into calendar entries. */
export async function loadCalendarEntries({
  eventId,
  scheduleIds,
  locale,
  origin,
}: {
  eventId: string;
  scheduleIds: string[];
  locale: CalendarLocale;
  origin: string;
}): Promise<CalendarEntriesResult> {
  const { event } = await graphqlClient.request<GetEventForIcsExportQuery>(GetEventForIcsExportDocument, { id: eventId });
  if (!event) return { ok: false, error: 'Event not found' };

  const schedules = scheduleIds.length > 0 ? event.schedules.filter((s) => scheduleIds.includes(s.id)) : event.schedules;
  if (schedules.length === 0) return { ok: false, error: 'No matching schedules found' };

  const labels = getCalendarEntryLabels(locale);
  const { url } = buildEventSharePayload({ origin, locale, slug: event.slug, title: event.eventName });
  return {
    ok: true,
    entries: schedules.map((schedule) =>
      buildCalendarEntry({ event, schedule, labels, locale: calendarIntlLocale(locale), url }),
    ),
    fileName: buildCalendarFileName(event.slug, schedules, labels.stages),
  };
}
