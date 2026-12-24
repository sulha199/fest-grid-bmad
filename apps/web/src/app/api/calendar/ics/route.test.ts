import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { GET as google } from '../google/route';
import { GET as outlook } from '../outlook/route';
import { NextRequest } from 'next/server';
import { graphqlClient } from '@/lib/graphql-client';

// Mock graphql client
vi.mock('@/lib/graphql-client', () => ({
  graphqlClient: {
    request: vi.fn()
  }
}));

describe('ICS Route Handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 if eventId is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/calendar/ics');
    const res = await GET(req);

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('eventId is required');
  });

  it('returns 404 if event is not found', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({ event: null });

    const req = new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1');
    const res = await GET(req);

    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe('Event not found');
  });

  it('returns 404 if no matching schedules found', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: {
        id: 'evt-1',
        eventName: 'Test',
        slug: 'test',
        schedules: [
          { id: 'sched-1' }
        ]
      }
    });

    const req = new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1&scheduleId=sched-99');
    const res = await GET(req);

    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe('No matching schedules found');
  });

  it('returns 200 with all schedules if scheduleId is omitted', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: {
        id: 'evt-1',
        eventName: 'Test Event',
        slug: 'test-event',
        schedules: [
          {
            id: 'sched-1',
            eventStartDate: '2026-08-10',
          },
          {
            id: 'sched-2',
            eventStartDate: '2026-08-11',
          }
        ]
      }
    });

    const req = new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="test-event.ics"');

    const text = await res.text();
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('UID:sched-1@festdaily.app');
    expect(text).toContain('UID:sched-2@festdaily.app');
  });

  it('returns 200 with specific multiple schedules if requested', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: {
        id: 'evt-1',
        eventName: 'Test Event',
        slug: 'test-event',
        schedules: [
          { id: 'sched-1', eventStartDate: '2026-08-10' },
          { id: 'sched-2', eventStartDate: '2026-08-11' },
          { id: 'sched-3', eventStartDate: '2026-08-12' }
        ]
      }
    });

    const req = new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1&scheduleId=sched-1&scheduleId=sched-3');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('UID:sched-1@festdaily.app');
    expect(text).toContain('UID:sched-3@festdaily.app');
    expect(text).not.toContain('UID:sched-2@festdaily.app');
  });
  
  it('returns 500 on unexpected error', async () => {
    vi.mocked(graphqlClient.request).mockRejectedValueOnce(new Error('DB Error'));

    const req = new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1');
    const res = await GET(req);

    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('Internal Server Error');
  });

  const oneSchedule = {
    event: {
      id: 'evt-1',
      eventName: 'Test Event',
      slug: 'test-event',
      schedules: [{ id: 'sched-1', title: 'Sesi Pagi', eventStartDate: '2026-08-10' }],
    },
  };

  it('names a one-schedule file after the event and the schedule, with the localized event link first', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce(oneSchedule);

    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1&scheduleId=sched-1&locale=id'));

    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="test-event-sesi-pagi.ics"');
    const text = (await res.text()).replace(/\r\n[ \t]/g, '');
    expect(text).toContain('DESCRIPTION:Detail acara & info terbaru di FestDaily:\\nhttp://localhost:3000/id/events/test-event');
  });

  it('sends no Content-Disposition with open=1, so iOS shows its calendar sheet', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce(oneSchedule);

    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics/test-event.ics?eventId=evt-1&open=1'));

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.has('Content-Disposition')).toBe(false);
  });

  describe.each([
    ['google', google, 'https://calendar.google.com/calendar/render?'],
    ['outlook', outlook, 'https://outlook.live.com/calendar/0/deeplink/compose?'],
  ])('%s link route', (name, handler, prefix) => {
    const url = (query: string) => new NextRequest(`http://localhost:3000/api/calendar/${name}?${query}`);

    it('redirects one schedule to the filled-in form', async () => {
      vi.mocked(graphqlClient.request).mockResolvedValueOnce(oneSchedule);

      const res = await handler(url('eventId=evt-1&scheduleId=sched-1&locale=en'));

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')?.startsWith(prefix)).toBe(true);
      expect(res.headers.get('Location')).toContain(encodeURIComponent('http://localhost:3000/en/events/test-event'));
    });

    it('refuses anything but exactly one schedule', async () => {
      for (const query of ['eventId=evt-1', 'scheduleId=sched-1', 'eventId=evt-1&scheduleId=a&scheduleId=b']) {
        expect((await handler(url(query))).status).toBe(400);
      }
      expect(graphqlClient.request).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown event or schedule and 500 for a failure', async () => {
      vi.mocked(graphqlClient.request).mockResolvedValueOnce({ event: null });
      expect((await handler(url('eventId=evt-1&scheduleId=sched-1'))).status).toBe(404);
      vi.mocked(graphqlClient.request).mockResolvedValueOnce(oneSchedule);
      expect((await handler(url('eventId=evt-1&scheduleId=nope'))).status).toBe(404);
      vi.mocked(graphqlClient.request).mockRejectedValueOnce(new Error('down'));
      expect((await handler(url('eventId=evt-1&scheduleId=sched-1'))).status).toBe(500);
    });
  });

  it('leaves a month row out of the calendar file (Story 11.33 part B)', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: {
        id: 'evt-1',
        eventName: 'Test Event',
        slug: 'test-event',
        schedules: [
          { id: 'sched-day', eventStartDate: '2027-05-10', datePrecision: 'day' },
          { id: 'sched-month', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' }
        ]
      }
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1'));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('UID:sched-day@festdaily.app');
    expect(text).not.toContain('sched-month');
  });

  it('answers 404 when the only schedule asked for is a month row (Story 11.33 part B)', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: { id: 'evt-1', eventName: 'Test', slug: 'test', schedules: [{ id: 'sched-month', eventStartDate: '2027-05-01', datePrecision: 'month' }] }
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1&scheduleId=sched-month'));
    expect(res.status).toBe(404);
  });

  it('answers 404, not an empty 200 file, when no scheduleId is given and every row is a month row (Story 11.33 part B review)', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: { id: 'evt-1', eventName: 'Test', slug: 'test', schedules: [{ id: 'sched-month', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' }] }
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1'));
    expect(res.status).toBe(404);
  });

  it('answers 404, not an empty 200 file, for an event with no schedule at all and no scheduleId (Story 11.33 part B, round 2)', async () => {
    vi.mocked(graphqlClient.request).mockResolvedValueOnce({
      event: { id: 'evt-1', eventName: 'Test', slug: 'test', schedules: [] }
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/calendar/ics?eventId=evt-1'));
    expect(res.status).toBe(404);
  });
});
