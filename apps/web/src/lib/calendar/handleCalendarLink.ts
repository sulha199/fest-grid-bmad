import { NextResponse, type NextRequest } from 'next/server';
import type { CalendarEntry } from '@festgrid/domain/events';
import { toCalendarLocale } from './calendarLabels';
import { loadCalendarEntries } from './loadCalendarEntries';

/** The Google and Outlook routes: one schedule in, a 302 to that service's filled-in form out. */
export async function handleCalendarLink(req: NextRequest, buildUrl: (entry: CalendarEntry) => string) {
  try {
    const params = req.nextUrl.searchParams;
    const eventId = params.get('eventId');
    const scheduleIds = params.getAll('scheduleId');
    // These forms take one entry: without one named schedule there is nothing to fill in.
    if (!eventId || scheduleIds.length !== 1) {
      return NextResponse.json({ error: 'eventId and one scheduleId are required' }, { status: 400 });
    }
    const result = await loadCalendarEntries({
      eventId,
      scheduleIds,
      locale: toCalendarLocale(params.get('locale')),
      origin: req.nextUrl.origin,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 404 });
    return NextResponse.redirect(buildUrl(result.entries[0]), 302);
  } catch (error) {
    console.error('Calendar link Route Handler Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
