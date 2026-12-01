import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';

let session: unknown = null;
let meData: { me?: { timezone?: string | null } } | undefined;
const useMeQuery = vi.fn((..._args: unknown[]) => ({ data: meData }));

vi.mock('@/generated/graphql', () => ({ useMeQuery: (...args: unknown[]) => useMeQuery(...args) }));
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: {} }));
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session }) }));

import { useViewerTimezone } from './use-viewer-timezone';

beforeEach(() => {
  session = null;
  meData = undefined;
  useMeQuery.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('useViewerTimezone (Story 11.22)', () => {
  it('uses the stored zone of a signed-in user over the browser zone', () => {
    session = { user: {} };
    meData = { me: { timezone: 'Asia/Makassar' } };
    // isValidIanaTimezone also builds an Intl.DateTimeFormat: let real ones through for a stored zone.
    const real = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (this: unknown, locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      const instance = new real(locale, options);
      return options?.timeZone ? instance : ({ resolvedOptions: () => ({ timeZone: 'America/New_York' }) } as unknown as Intl.DateTimeFormat);
    } as unknown as typeof Intl.DateTimeFormat);
    const { result } = renderHook(() => useViewerTimezone());
    expect(result.current).toBe('Asia/Makassar');
    expect(useMeQuery.mock.calls[0][2]).toEqual({ enabled: true });
  });

  it('falls back to the browser zone for a visitor (no me) and does not enable the me query', () => {
    const real = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      return options?.timeZone ? new real(locale, options) : ({ resolvedOptions: () => ({ timeZone: 'Europe/Paris' }) } as unknown as Intl.DateTimeFormat);
    } as unknown as typeof Intl.DateTimeFormat);
    const { result } = renderHook(() => useViewerTimezone());
    expect(result.current).toBe('Europe/Paris');
    expect(useMeQuery.mock.calls[0][2]).toEqual({ enabled: false });
  });

  it('skips an invalid stored zone and an invalid or missing browser zone, ending at Asia/Jakarta', () => {
    session = { user: {} };
    meData = { me: { timezone: 'Not/AZone' } };
    const real = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      return options?.timeZone ? new real(locale, options) : ({ resolvedOptions: () => ({ timeZone: undefined }) } as unknown as Intl.DateTimeFormat);
    } as unknown as typeof Intl.DateTimeFormat);
    const { result } = renderHook(() => useViewerTimezone());
    expect(result.current).toBe('Asia/Jakarta');
  });
});
