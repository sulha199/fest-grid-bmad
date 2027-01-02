import { describe, expect, it } from 'vitest';
import { computeDisplayFlags } from '@festgrid/domain/events';
import type { ScheduleStage } from '@festgrid/shared-types';
import { getOpenRegistrationWindow, getRegistrationWindowStatus, type RegistrationWindowSchedule } from './registration-window-state';

const NOW = new Date('2026-06-10T12:00:00Z');
const HOUR = 3600 * 1000;

function wall(offsetMs: number, tz: string) {
  const d = new Date(NOW.getTime() + offsetMs);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}:${get('second')}` };
}

/** A row that started `startMs` from NOW and ends `endMs` from NOW (wall clock in `tz`). */
function row(startMs: number, endMs: number | null, tz: string | null, extra: Partial<RegistrationWindowSchedule> = {}, viewerZone = 'UTC'): RegistrationWindowSchedule {
  const s = wall(startMs, tz ?? viewerZone);
  const e = endMs === null ? null : wall(endMs, tz ?? viewerZone);
  return {
    title: 'Registration',
    stage: 'registration',
    eventStartDate: s.date,
    eventStartTime: s.time,
    eventEndDate: e?.date ?? null,
    eventEndTime: e?.time ?? null,
    timezone: tz,
    timezoneStatus: tz ? 'RESOLVED' : null,
    ...extra,
  };
}

describe('getOpenRegistrationWindow', () => {
  it('no schedule: no window', () => {
    expect(getOpenRegistrationWindow([], NOW, 'UTC')).toBeNull();
  });

  it('a running registration row: the window with its end date', () => {
    const r = row(-HOUR, 30 * HOUR, null);
    expect(getOpenRegistrationWindow([r], NOW, 'UTC')).toEqual({ endDate: r.eventEndDate });
  });

  it('not started and ended rows give no window', () => {
    expect(getOpenRegistrationWindow([row(HOUR, 30 * HOUR, null)], NOW, 'UTC')).toBeNull();
    expect(getOpenRegistrationWindow([row(-30 * HOUR, -HOUR, null)], NOW, 'UTC')).toBeNull();
  });

  it('a non-registration stage never counts', () => {
    for (const stage of ['event', 'submission', 'announcement', 'preparation', 'other', null, undefined]) {
      expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, { stage })], NOW, 'UTC')).toBeNull();
    }
  });

  it('a row as the database serves it (displayIsDummy true on every displayed registration row) still gives the window', () => {
    expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, { isDisplay: true, displayIsDummy: true })], NOW, 'UTC')).not.toBeNull();
  });

  // `isDisplay` is "this row's date is the card date" (`computeDisplayFlags`), so these rows are shaped by that function, not by hand.
  it.each([
    ['an event with an event date', [], 'event', true],
    ['a competition with a submission window', ['COMPETITION'], 'submission', true],
  ] as const)('%s: the registration row is flagged false and still opens the window', (_name, types, stage, open) => {
    const registration = row(-HOUR, 30 * HOUR, null);
    const other = row(40 * HOUR, 50 * HOUR, null, { stage, title: 'Main' });
    const flags = computeDisplayFlags({
      types,
      rows: [registration, other].map((s, i) => ({ id: String(i), stage: s.stage as ScheduleStage, title: s.title ?? null, startDate: s.eventStartDate, endDate: s.eventEndDate ?? null })),
    });
    const served = [registration, other].map((s, i) => ({ ...s, isDisplay: flags[i]!.isDisplay }));
    expect(served[0]!.isDisplay).toBe(false);
    expect(getOpenRegistrationWindow(served, NOW, 'UTC') !== null).toBe(open);
  });

  it('a registration row the flag rule blocked (vendor or sponsor audience, no other row carries the date) gives no window', () => {
    const registration = row(-HOUR, 30 * HOUR, null);
    const [flag] = computeDisplayFlags({ registrationAudience: 'VENDOR', rows: [{ id: '0', stage: 'registration', title: 'Registration', startDate: registration.eventStartDate, endDate: null }] });
    expect(flag!.isDisplay).toBe(false);
    expect(getOpenRegistrationWindow([{ ...registration, isDisplay: false }], NOW, 'UTC')).toBeNull();
    for (const isDisplay of [null, true]) expect(getOpenRegistrationWindow([{ ...registration, isDisplay }], NOW, 'UTC')).not.toBeNull();
  });

  it('a vendor, tenant, booth or sponsor call gives no window; a missing title is fine', () => {
    expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, { title: 'Pendaftaran Tenant' })], NOW, 'UTC')).toBeNull();
    expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, { title: null })], NOW, 'UTC')).not.toBeNull();
    expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, { title: undefined })], NOW, 'UTC')).not.toBeNull();
  });

  it('two running rows: the end date of the one that ends last', () => {
    const early = row(-HOUR, 24 * HOUR, null);
    const late = row(-2 * HOUR, 72 * HOUR, null);
    expect(getOpenRegistrationWindow([early, late], NOW, 'UTC')?.endDate).toBe(late.eventEndDate);
    expect(getOpenRegistrationWindow([late, early], NOW, 'UTC')?.endDate).toBe(late.eventEndDate);
  });

  it('a running row without an end date: open with no end date', () => {
    expect(getOpenRegistrationWindow([row(-HOUR, null, null, { eventEndDate: null })], NOW, 'UTC')).toEqual({ endDate: null });
  });

  it('a running row with no end keeps the end date of another running row', () => {
    const dated = row(-HOUR, 48 * HOUR, null);
    const open = row(-HOUR, null, null, { eventEndDate: null });
    expect(getOpenRegistrationWindow([open, dated], NOW, 'UTC')?.endDate).toBe(dated.eventEndDate);
  });

  for (const tz of ['Pacific/Pago_Pago', 'Asia/Jakarta', 'America/New_York', 'Pacific/Kiritimati']) {
    it(`reads the row in its own resolved zone ${tz}`, () => {
      expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, tz)], NOW, 'Asia/Tokyo')).not.toBeNull();
      expect(getOpenRegistrationWindow([row(HOUR, 30 * HOUR, tz)], NOW, 'Asia/Tokyo')).toBeNull();
      expect(getOpenRegistrationWindow([row(-30 * HOUR, -HOUR, tz)], NOW, 'Asia/Tokyo')).toBeNull();
    });
  }

  it('a row without a resolved zone is read in the viewer zone', () => {
    expect(getOpenRegistrationWindow([row(-HOUR, 30 * HOUR, null, {}, 'Pacific/Kiritimati')], NOW, 'Pacific/Kiritimati')).not.toBeNull();
    expect(getOpenRegistrationWindow([row(HOUR, 30 * HOUR, null, {}, 'Pacific/Pago_Pago')], NOW, 'Pacific/Pago_Pago')).toBeNull();
  });
});

describe('getRegistrationWindowStatus', () => {
  it('no registration row: UNKNOWN', () => {
    expect(getRegistrationWindowStatus([], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
    expect(getRegistrationWindowStatus([row(-HOUR, HOUR, null, { stage: 'event' })], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
  });

  it('a running row: OPEN with its end date, or null without one', () => {
    const r = row(-HOUR, 30 * HOUR, null);
    expect(getRegistrationWindowStatus([r], NOW, 'UTC')).toEqual({ status: 'OPEN', endDate: r.eventEndDate });
    expect(getRegistrationWindowStatus([row(-HOUR, null, null, { eventEndDate: null })], NOW, 'UTC')).toEqual({ status: 'OPEN', endDate: null });
  });

  it('a row that has not started only: UNKNOWN (never closed)', () => {
    expect(getRegistrationWindowStatus([row(HOUR, 30 * HOUR, null)], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
  });

  it('an ended row only: CLOSED', () => {
    expect(getRegistrationWindowStatus([row(-30 * HOUR, -HOUR, null)], NOW, 'UTC')).toEqual({ status: 'CLOSED' });
  });

  it('one ended and one running: OPEN; both ended: CLOSED; one ended and one still to start: UNKNOWN', () => {
    const ended = row(-30 * HOUR, -HOUR, null);
    const running = row(-HOUR, 30 * HOUR, null);
    expect(getRegistrationWindowStatus([ended, running], NOW, 'UTC').status).toBe('OPEN');
    expect(getRegistrationWindowStatus([ended, row(-48 * HOUR, -24 * HOUR, null)], NOW, 'UTC')).toEqual({ status: 'CLOSED' });
    expect(getRegistrationWindowStatus([ended, row(HOUR, 30 * HOUR, null)], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
  });

  it('a vendor-title row never counts', () => {
    const vendor = row(-30 * HOUR, -HOUR, null, { title: 'Vendor registration' });
    expect(getRegistrationWindowStatus([vendor], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
    expect(getRegistrationWindowStatus([vendor, row(-HOUR, 30 * HOUR, null)], NOW, 'UTC').status).toBe('OPEN');
  });

  it('the isDisplay rule is the one of getOpenRegistrationWindow', () => {
    const blocked = row(-30 * HOUR, -HOUR, null, { isDisplay: false });
    expect(getRegistrationWindowStatus([blocked], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
    const eventRow = row(HOUR, 2 * HOUR, null, { stage: 'event', isDisplay: true });
    expect(getRegistrationWindowStatus([blocked, eventRow], NOW, 'UTC')).toEqual({ status: 'CLOSED' });
  });

  it('a row with no time: 00:00 in the zone', () => {
    const today = '2026-06-10';
    const yesterday = '2026-06-09';
    const base = { title: 'Registration', stage: 'registration', eventStartTime: null, eventEndTime: null };
    expect(getRegistrationWindowStatus([{ ...base, eventStartDate: yesterday, eventEndDate: yesterday }], NOW, 'UTC')).toEqual({ status: 'CLOSED' });
    expect(getRegistrationWindowStatus([{ ...base, eventStartDate: today, eventEndDate: today }], NOW, 'UTC').status).toBe('OPEN');
  });

  for (const tz of ['Pacific/Pago_Pago', 'Asia/Jakarta', 'America/New_York', 'Pacific/Kiritimati']) {
    it(`reads the row in its own resolved zone ${tz}`, () => {
      expect(getRegistrationWindowStatus([row(-HOUR, 30 * HOUR, tz)], NOW, 'Asia/Tokyo').status).toBe('OPEN');
      expect(getRegistrationWindowStatus([row(HOUR, 30 * HOUR, tz)], NOW, 'Asia/Tokyo').status).toBe('UNKNOWN');
      expect(getRegistrationWindowStatus([row(-30 * HOUR, -HOUR, tz)], NOW, 'Asia/Tokyo').status).toBe('CLOSED');
    });
  }

  describe('a `month` row (Story 11.33, round 2)', () => {
    const month = { title: 'Registration', stage: 'registration', datePrecision: 'month' as const, eventStartTime: null, eventEndTime: null };
    const june = { ...month, eventStartDate: '2026-06-01', eventEndDate: '2026-06-30' };

    it('is never OPEN inside its month, and gives no end date or chip', () => {
      expect(getRegistrationWindowStatus([june], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
      expect(getOpenRegistrationWindow([june], NOW, 'UTC')).toBeNull();
    });

    it('stays UNKNOWN before its month and is CLOSED after its last day', () => {
      expect(getRegistrationWindowStatus([{ ...june, eventStartDate: '2026-07-01', eventEndDate: '2026-07-31' }], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
      expect(getRegistrationWindowStatus([{ ...june, eventStartDate: '2026-05-01', eventEndDate: '2026-05-31' }], NOW, 'UTC')).toEqual({ status: 'CLOSED' });
    });

    it('does not open the window beside a day row that has ended, and does not change a running day row', () => {
      const endedDay = row(-30 * HOUR, -HOUR, null);
      expect(getRegistrationWindowStatus([endedDay, june], NOW, 'UTC')).toEqual({ status: 'UNKNOWN' });
      const runningDay = row(-HOUR, 30 * HOUR, null);
      expect(getRegistrationWindowStatus([june, runningDay], NOW, 'UTC')).toEqual({ status: 'OPEN', endDate: runningDay.eventEndDate });
    });

    it('a `day` precision row reads as before', () => {
      expect(getRegistrationWindowStatus([{ ...june, datePrecision: 'day' }], NOW, 'UTC').status).toBe('OPEN');
    });
  });
});
