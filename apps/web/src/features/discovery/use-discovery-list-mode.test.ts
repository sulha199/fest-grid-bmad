import { DiscoveryList } from '@/generated/graphql'
import { describe, expect, it } from 'vitest'
import { discoveryListForTemporalFilter, resolveDiscoveryListMode, type DiscoveryModeInputs } from './use-discovery-list-mode'

const none: DiscoveryModeInputs = { q: '', types: [], categories: [], locationFilterActive: false, aiFilter: null, aiExpression: null, temporal: null, todayISO: '2027-01-02', settled: true }

describe('resolveDiscoveryListMode (Story 15.7 AC 4)', () => {
  it.each([
    ['no filter', {}, true, DiscoveryList.Anytime],
    ['whitespace-only search', { q: '   ' }, true, DiscoveryList.Anytime],
    ['time filter TODAY', { temporal: DiscoveryList.Today }, true, DiscoveryList.Today],
    // Story 18.2 (AC 10): only Any and Today read a bucket; Tomorrow, Weekend and a date show the date-ordered (filtered) list.
    ['time filter NEXT_7_DAYS opens as Any (no bucket of its own)', { temporal: 'NEXT_7_DAYS' }, true, DiscoveryList.Anytime],
    ['time filter TOMORROW', { temporal: 'TOMORROW' }, false, DiscoveryList.Anytime],
    ['time filter WEEKEND', { temporal: 'WEEKEND' }, false, DiscoveryList.Anytime],
    ['a date today or later', { temporal: '2027-03-05' }, false, DiscoveryList.Anytime],
    ['a past date opens as Any', { temporal: '2026-12-31' }, true, DiscoveryList.Anytime],
    ['an impossible date opens as Any', { temporal: '2027-02-30' }, true, DiscoveryList.Anytime],
    ['a past-looking date while the zone is unsettled is kept as a date', { temporal: '2026-12-31', settled: false }, false, DiscoveryList.Anytime],
    ['legacy or unknown time value', { temporal: 'UPCOMING' }, true, DiscoveryList.Anytime],
    ['search text', { q: 'jazz' }, false, DiscoveryList.Anytime],
    ['a type', { types: ['FESTIVAL'] }, false, DiscoveryList.Anytime],
    ['a category', { categories: ['MUSIC'] }, false, DiscoveryList.Anytime],
    ['an active location filter', { locationFilterActive: true }, false, DiscoveryList.Anytime],
    ['an AI filter', { aiFilter: '{}' }, false, DiscoveryList.Anytime],
    ['an AI expression', { aiExpression: '{}' }, false, DiscoveryList.Anytime],
    ['a filter and a time filter', { q: 'x', temporal: DiscoveryList.Today }, false, DiscoveryList.Today],
  ] as const)('%s', (_name, patch, isDiscoveryList, list) => {
    expect(resolveDiscoveryListMode({ ...none, ...patch })).toEqual({ isDiscoveryList, list })
  })
})

describe('discoveryListForTemporalFilter', () => {
  it('maps null and TODAY to their buckets; no other choice reads a bucket', () => {
    expect(discoveryListForTemporalFilter(null)).toBe(DiscoveryList.Anytime)
    expect(discoveryListForTemporalFilter('TODAY')).toBe(DiscoveryList.Today)
    for (const value of ['TOMORROW', 'WEEKEND', '2027-03-05'] as const) {
      expect(discoveryListForTemporalFilter(value)).toBe(DiscoveryList.Anytime)
    }
  })
})

// The hook feeds `locationFilterActive` from `isNearbyFilterActive`, the predicate `resolvedFilter` uses too (its own table is in
// `features/events/nearby-filter-active.test.ts`): `?nearby=off`, a signed-out visitor and `?nearby=current` with no coordinate are no filter,
// a bare `?nearby=` and a saved id are one.
