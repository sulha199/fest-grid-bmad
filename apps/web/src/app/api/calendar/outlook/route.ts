import type { NextRequest } from 'next/server';
import { buildOutlookCalendarUrl } from '@/lib/calendar/calendarLinks';
import { handleCalendarLink } from '@/lib/calendar/handleCalendarLink';

export async function GET(req: NextRequest) {
  return handleCalendarLink(req, buildOutlookCalendarUrl);
}
