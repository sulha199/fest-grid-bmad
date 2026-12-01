import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const setRaw = vi.fn();
let rawValue: string | null = null;
const capture = vi.fn();

vi.mock('nuqs', () => ({
  useQueryState: () => [rawValue, setRaw],
  parseAsString: {},
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture }) }));

import { useTemporalFilter } from './use-temporal-filter';

beforeEach(() => {
  setRaw.mockClear();
  capture.mockClear();
  rawValue = null;
});

describe('useTemporalFilter (Story 11.22)', () => {
  it.each(['TODAY', 'NEXT_7_DAYS'])('accepts ?temporal=%s and leaves the URL alone', (value) => {
    rawValue = value;
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.temporalFilter).toBe(value);
    expect(setRaw).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it('is Anytime (null) with no ?temporal= and does not touch the URL', () => {
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.temporalFilter).toBeNull();
    expect(setRaw).not.toHaveBeenCalled();
  });

  it.each(['UPCOMING', 'SOMEDAY', ''])(
    'opens ?temporal=%j as Anytime and rewrites the URL without the key, replacing the history entry, with no analytics event',
    (value) => {
      rawValue = value;
      const { result } = renderHook(() => useTemporalFilter());
      expect(result.current.temporalFilter).toBeNull();
      expect(setRaw).toHaveBeenCalledTimes(1);
      expect(setRaw).toHaveBeenCalledWith(null, { history: 'replace' });
      expect(capture).not.toHaveBeenCalled();
    }
  );

  it('a user change writes the value and fires temporal_filter_changed (null as ALL)', () => {
    const { result } = renderHook(() => useTemporalFilter());
    act(() => result.current.panelProps.onTemporalFilterChange('NEXT_7_DAYS'));
    expect(setRaw).toHaveBeenLastCalledWith('NEXT_7_DAYS', { history: 'replace' });
    expect(capture).toHaveBeenLastCalledWith('temporal_filter_changed', { value: 'NEXT_7_DAYS' });
    act(() => result.current.panelProps.onTemporalFilterChange(null));
    expect(setRaw).toHaveBeenLastCalledWith(null, { history: 'replace' });
    expect(capture).toHaveBeenLastCalledWith('temporal_filter_changed', { value: 'ALL' });
  });

  it('builds the dropdown labels from the DiscoveryPage keys', () => {
    const { result } = renderHook(() => useTemporalFilter());
    expect(result.current.panelProps.temporalFilterLabels).toEqual({
      anytime: 'temporalFilterAnytimeLabel',
      next7Days: 'temporalFilterNext7DaysLabel',
      today: 'temporalFilterTodayLabel',
      groupLabel: 'temporalFilterGroupLabel',
    });
  });
});
