/**
 * Shared boundary-case fixture for the "!ended" mirror requirement (Story 0.i5d, AD-20 Rule 4).
 * Imported by BOTH:
 *  - `packages/ui/src/features/events/format-event-date.test.ts` (asserts `isEventEnded`
 *    produces `expectedEnded` for each case, with `timezone: undefined` -- deliberately, see
 *    that story's Dev Notes "Timezone scope of the `!ended` mirror"), and
 *  - `apps/backend/src/schema/resolvers.test.ts` (seeds a real `schedules` row per case and
 *    asserts the new `scheduleEndedBoundary`/`notEnded` SQL condition agrees).
 *
 * Every case is deliberately self-contained (its own `now`). A case WITHOUT `timezone` is
 * interpreted with no timezone conversion on either side (the schedule's wall-clock end is
 * compared with the UTC `now`). A case WITH `timezone` (Story 11.22, BUG-097) is the viewer's:
 * `now` is an instant, the schedule's wall-clock end is read on the viewer's clock
 * (`resolveZonedNowISO(now, timezone)` on the SQL side, `isEventEnded(now, timezone, ...)` on the
 * card side) and "today" is the viewer's day.
 *
 * Known, documented residual (AC 16): a schedule whose own resolved zone differs from the viewer's
 * is compared on the viewer's clock by the SQL filter, while the card's `isEventEnded` uses the
 * schedule's own zone, so the two can disagree for a few hours for such a schedule (backlog child
 * row of BUG-097, per-schedule zone).
 */
export interface EndedCaseFixture {
  description: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  now: string;
  expectedEnded: boolean;
  /** Story 11.22: the viewer's IANA zone. Absent = the UTC-pinned behaviour of every earlier case. */
  timezone?: string;
}

export const ENDED_CASE_FIXTURES: EndedCaseFixture[] = [
  {
    description: 'no endTime, endDate present = today -> not ended (no time boundary to cross)',
    startDate: '2026-06-10',
    startTime: null,
    endDate: '2026-06-15',
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: false,
  },
  {
    description: 'no endTime, endDate present = yesterday -> ended',
    startDate: '2026-06-10',
    startTime: null,
    endDate: '2026-06-14',
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: true,
  },
  {
    description: 'no endTime, endDate present = tomorrow -> not ended',
    startDate: '2026-06-10',
    startTime: null,
    endDate: '2026-06-16',
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: false,
  },
  {
    description: 'no endTime, endDate absent (falls back to startDate) = today -> not ended',
    startDate: '2026-06-15',
    startTime: null,
    endDate: null,
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: false,
  },
  {
    description: 'no endTime, endDate absent (falls back to startDate) = yesterday -> ended',
    startDate: '2026-06-14',
    startTime: null,
    endDate: null,
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: true,
  },
  {
    description: 'endTime present, endDate today, now BEFORE the combined end instant -> not ended',
    startDate: '2026-06-15',
    startTime: '09:00:00',
    endDate: '2026-06-15',
    endTime: '18:00:00',
    now: '2026-06-15T12:00:00Z',
    expectedEnded: false,
  },
  {
    description: 'endTime present, endDate today, now EXACTLY AT the combined end instant -> ended',
    startDate: '2026-06-15',
    startTime: '09:00:00',
    endDate: '2026-06-15',
    endTime: '18:00:00',
    now: '2026-06-15T18:00:00Z',
    expectedEnded: true,
  },
  {
    description: 'endTime present, endDate today, now AFTER the combined end instant -> ended',
    startDate: '2026-06-15',
    startTime: '09:00:00',
    endDate: '2026-06-15',
    endTime: '18:00:00',
    now: '2026-06-15T19:00:00Z',
    expectedEnded: true,
  },
  {
    description: 'effective end date more than one day in the past -> ended',
    startDate: '2026-06-08',
    startTime: null,
    endDate: '2026-06-10',
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: true,
  },
  {
    description: 'effective end date more than one day in the future -> not ended',
    startDate: '2026-06-18',
    startTime: null,
    endDate: '2026-06-20',
    endTime: null,
    now: '2026-06-15T12:00:00Z',
    expectedEnded: false,
  },
  // Story 11.22 (BUG-097): the early-morning cases for a Jakarta viewer (UTC+7, no DST).
  {
    description: 'Asia/Jakarta, end 06:00 on D, now D 00:30 WIB (D-1 17:30Z) -> not ended',
    startDate: '2026-06-15',
    startTime: '04:00:00',
    endDate: '2026-06-15',
    endTime: '06:00:00',
    now: '2026-06-14T17:30:00Z',
    expectedEnded: false,
    timezone: 'Asia/Jakarta',
  },
  {
    description: 'Asia/Jakarta, end 06:00 on D, now D 06:30 WIB (D-1 23:30Z, still the UTC day D-1) -> ended',
    startDate: '2026-06-15',
    startTime: '04:00:00',
    endDate: '2026-06-15',
    endTime: '06:00:00',
    now: '2026-06-14T23:30:00Z',
    expectedEnded: true,
    timezone: 'Asia/Jakarta',
  },
  {
    description: 'Asia/Jakarta, end 06:00 on D, now D 07:30 WIB (D 00:30Z) -> ended',
    startDate: '2026-06-15',
    startTime: '04:00:00',
    endDate: '2026-06-15',
    endTime: '06:00:00',
    now: '2026-06-15T00:30:00Z',
    expectedEnded: true,
    timezone: 'Asia/Jakarta',
  },
  {
    description: 'America/Los_Angeles evening (UTC already the next day), schedule ends 22:00 local, now 21:00 local -> not ended',
    startDate: '2026-06-15',
    startTime: '19:00:00',
    endDate: '2026-06-15',
    endTime: '22:00:00',
    now: '2026-06-16T04:00:00Z',
    expectedEnded: false,
    timezone: 'America/Los_Angeles',
  },
];
