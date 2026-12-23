import { isVendorRegistrationTitle, resolveScheduleTimezone } from '@festgrid/domain/events';
import { combineDateTime, isEventEnded } from './format-event-date';

/** The part of a schedule the registration window reads (a structural subset of `ScheduleDetail`). */
export interface RegistrationWindowSchedule {
  title?: string | null;
  stage?: string | null;
  isDisplay?: boolean | null;
  /** Carried by the schedule, not read here: see `getOpenRegistrationWindow`. */
  displayIsDummy?: boolean | null;
  eventStartDate: string;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  eventEndTime?: string | null;
  timezone?: string | null;
  timezoneStatus?: string | null;
}

export interface OpenRegistrationWindow {
  /** The end date ("YYYY-MM-DD", venue time) of the running row that ends last, or null when no running row has one. */
  endDate: string | null;
}

/**
 * Story 12.5a (AC 8, Dev Notes "The registration window"): the registration window that is running now, or null. A row counts when its
 * stored `stage` is `registration`, its title is not a call for vendors, tenants, booths or
 * sponsors (an addition of this story: the web does not read the registration audience), and it has started and not ended, read in its own
 * RESOLVED zone else the viewer zone (a date with no time is 00:00 in that zone). `displayIsDummy` is NOT read (owner, 2026-12-23): the
 * database sets it on every displayed row whose stage is not `event` or `other`, so it is true for every real registration row.
 *
 * `isDisplay` means "this row's date is the card date" (`computeDisplayFlags`, AD-58), NOT "hidden": an event with an `event` row (or a
 * competition with a `submission` row) flags only those, so its registration rows are all false and still count. Only when no such row
 * carries the card date is a false registration row one the flag rule blocked (a vendor or sponsor audience), and it is skipped.
 * The chip and the bar's status text both come from here, so they never disagree. `now` is passed in (no clock here).
 */
export function getOpenRegistrationWindow(
  schedules: readonly RegistrationWindowSchedule[],
  now: Date,
  viewerTimezone: string | undefined,
): OpenRegistrationWindow | null {
  const otherRowCarriesTheDate = schedules.some((s) => (s.stage === 'event' || s.stage === 'submission') && s.isDisplay !== false);
  let running = false;
  let latest: { at: number; date: string } | null = null;
  for (const s of schedules) {
    if (s.stage !== 'registration' || (s.isDisplay === false && !otherRowCarriesTheDate)) continue;
    if (isVendorRegistrationTitle(s.title ?? null)) continue;
    const zone = resolveScheduleTimezone(s) ?? viewerTimezone;
    if (isEventEnded(now, zone, s.eventStartDate, s.eventStartTime, s.eventEndDate, s.eventEndTime)) continue;
    if (combineDateTime(s.eventStartDate, s.eventStartTime, zone).getTime() > now.getTime()) continue;
    running = true;
    if (!s.eventEndDate) continue;
    const at = combineDateTime(s.eventEndDate, s.eventEndTime, zone).getTime();
    if (latest === null || at > latest.at) latest = { at, date: s.eventEndDate };
  }
  return running ? { endDate: latest?.date ?? null } : null;
}
