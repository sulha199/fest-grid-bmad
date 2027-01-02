import { NextRequest, NextResponse } from 'next/server';
import { buildIcsCalendar } from '@/lib/calendar/buildIcsCalendar';
import { toCalendarLocale } from '@/lib/calendar/calendarLabels';
import { loadCalendarEntries } from '@/lib/calendar/loadCalendarEntries';

/**
 * The `.ics` file of one event's schedules. `open=1` sends no `Content-Disposition`, so iOS Safari shows its "add to calendar" sheet
 * instead of saving a file; the file name then comes from the path (`ics/[filename]`).
 */
export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const eventId = params.get('eventId');
    if (!eventId) {
      return NextResponse.json({ error: 'eventId is required' }, { status: 400 });
    }

    const result = await loadCalendarEntries({
      eventId,
      scheduleIds: params.getAll('scheduleId'),
      locale: toCalendarLocale(params.get('locale')),
      origin: req.nextUrl.origin,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    const headers: Record<string, string> = { 'Content-Type': 'text/calendar; charset=utf-8' };
    if (params.get('open') !== '1') {
      headers['Content-Disposition'] = `attachment; filename="${result.fileName}"`;
    }
    return new NextResponse(buildIcsCalendar(result.entries), { status: 200, headers });
  } catch (error) {
    console.error('ICS Route Handler Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
