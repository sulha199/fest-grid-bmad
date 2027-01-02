import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const setRaw = vi.fn();
let rawValue: string | null = null;
let zone = { timezone: 'UTC', settled: true };
const capture = vi.fn();

vi.mock('nuqs', () => ({
  useQueryState: () => [rawValue, setRaw],
  parseAsString: {},
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }));
vi.mock('./use-viewer-timezone', () => ({ useViewerTimezoneState: () => zone }));

import { resolveTemporalUrlValue, useTemporalFilter, useViewerToday } from './use-temporal-filter';

// The fixed clock: Saturday 2027-01-02, 11:00 UTC (18:00 in Jakarta; already Sunday in UTC+14).
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-02T11:00:00Z'));
  setRaw.mockClear();
  capture.mockClear();
  rawValue = null;
  zone = { timezone: 'UTC', settled: true };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useTemporalFilter (Story 18.2)', () => {
  it.each(['TODAY', 'TOMORROW', 'WEEKEND', '2027-01-02', '2027-03-05'])('accepts ?temporal=%s and leaves the URL alone', (value) => {
    rawValue = value;
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.temporalFilter).toBe(value);
    expect(setRaw).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it('is Any (null) with no ?temporal= and does not touch the URL', () => {
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.temporalFilter).toBeNull();
    expect(setRaw).not.toHaveBeenCalled();
  });

  it.each(['NEXT_7_DAYS', 'UPCOMING', 'SOMEDAY', '', '2027-02-30', '2027-1-5', '2027-01-01', '2020-05-05'])(
    'opens ?temporal=%j as Any and rewrites the URL without the key, replacing the history entry, with no analytics event',
    (value) => {
      rawValue = value;
      const { result } = renderHook(() => useTemporalFilter());
      expect(result.current.temporalFilter).toBeNull();
      expect(setRaw).toHaveBeenCalledTimes(1);
      expect(setRaw).toHaveBeenCalledWith(null, { history: 'replace' });
      expect(capture).not.toHaveBeenCalled();
    }
  );

  it('counts today in the viewer zone: the same date is past in a zone that is already a day ahead, and valid in UTC', () => {
    rawValue = '2027-01-02';
    zone = { timezone: 'Pacific/Kiritimati', settled: true }; // UTC+14: already 2027-01-03
    const ahead = renderHook(() => useTemporalFilter());
    expect(ahead.result.current.temporalFilter).toBeNull();
    expect(setRaw).toHaveBeenCalledWith(null, { history: 'replace' });
    setRaw.mockClear();
    zone = { timezone: 'UTC', settled: true };
    const utc = renderHook(() => useTemporalFilter());
    expect(utc.result.current.temporalFilter).toBe('2027-01-02');
    expect(setRaw).not.toHaveBeenCalled();
  });

  it('does not drop a past-looking date while the viewer zone is unsettled, and drops it once settled', () => {
    rawValue = '2027-01-01';
    zone = { timezone: 'UTC', settled: false };
    const view = renderHook(() => useTemporalFilter());
    expect(view.result.current.temporalFilter).toBe('2027-01-01');
    expect(setRaw).not.toHaveBeenCalled();
    zone = { timezone: 'UTC', settled: true };
    view.rerender();
    expect(view.result.current.temporalFilter).toBeNull();
    expect(setRaw).toHaveBeenCalledWith(null, { history: 'replace' });
  });

  it('drops an unknown string at once even while the zone is unsettled', () => {
    rawValue = 'NEXT_7_DAYS';
    zone = { timezone: 'UTC', settled: false };
    renderHook(() => useTemporalFilter());
    expect(setRaw).toHaveBeenCalledWith(null, { history: 'replace' });
  });

  it('a user change writes the value and captures TODAY, TOMORROW, WEEKEND, DATE and ALL, never the date', () => {
    const { result } = renderHook(() => useTemporalFilter());
    const cases: Array<[Parameters<typeof result.current.panelProps.onTemporalFilterChange>[0], string]> = [
      ['TODAY', 'TODAY'],
      ['TOMORROW', 'TOMORROW'],
      ['WEEKEND', 'WEEKEND'],
      ['2027-03-05', 'DATE'],
      [null, 'ALL'],
    ];
    for (const [value, analytics] of cases) {
      act(() => result.current.panelProps.onTemporalFilterChange(value));
      expect(setRaw).toHaveBeenLastCalledWith(value);
      expect(capture).toHaveBeenLastCalledWith('temporal_filter_changed', { value: analytics });
    }
    expect(JSON.stringify(capture.mock.calls)).not.toContain('2027-03-05');
  });

  it('builds the toggle labels from the DiscoveryPage keys and hands the viewer today to the panel', () => {
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.panelProps.temporalFilterLabels).toEqual({
      anytime: 'temporalFilterAnytimeLabel',
      today: 'temporalFilterTodayLabel',
      tomorrow: 'temporalFilterTomorrowLabel',
      weekend: 'temporalFilterWeekendLabel',
      date: 'temporalFilterDateLabel',
      dateInputLabel: 'temporalFilterDateInputLabel',
      pastDateNotice: 'temporalFilterPastDateNotice',
      groupLabel: 'temporalFilterGroupLabel',
      caption: 'temporalFilterCaption',
    });
    expect(result.current.panelProps.temporalTodayISO).toBe('2027-01-02');
  });
});

describe('resolveTemporalUrlValue and useViewerToday', () => {
  it('is a pure reading of the raw value', () => {
    expect(resolveTemporalUrlValue(null, '2027-01-02', true)).toEqual({ value: null, drop: false });
    expect(resolveTemporalUrlValue('WEEKEND', '2027-01-02', true)).toEqual({ value: 'WEEKEND', drop: false });
    expect(resolveTemporalUrlValue('2027-01-01', '2027-01-02', true)).toEqual({ value: null, drop: true });
    expect(resolveTemporalUrlValue('2027-01-01', '2027-01-02', false)).toEqual({ value: '2027-01-01', drop: false });
    expect(resolveTemporalUrlValue('2027-02-30', '2027-01-02', false)).toEqual({ value: null, drop: true });
  });

  it('counts today in the viewer zone', () => {
    zone = { timezone: 'Asia/Jakarta', settled: false };
    const { result } = renderHook(() => useViewerToday());
    expect(result.current).toEqual({ todayISO: '2027-01-02', settled: false });
    zone = { timezone: 'Pacific/Kiritimati', settled: true };
    expect(renderHook(() => useViewerToday()).result.current.todayISO).toBe('2027-01-03');
  });
});
