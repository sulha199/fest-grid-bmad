import type { NextRequest } from 'next/server';
import { buildGoogleCalendarUrl } from '@/lib/calendar/calendarLinks';
import { handleCalendarLink } from '@/lib/calendar/handleCalendarLink';

export async function GET(req: NextRequest) {
  return handleCalendarLink(req, buildGoogleCalendarUrl);
}
