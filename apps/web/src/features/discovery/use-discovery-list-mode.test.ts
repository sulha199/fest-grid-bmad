import { DiscoveryList } from '@/generated/graphql'
import { describe, expect, it } from 'vitest'
import { discoveryListForTemporalFilter, resolveDiscoveryListMode, type DiscoveryModeInputs } from './use-discovery-list-mode'

const none: DiscoveryModeInputs = { q: '', types: [], categories: [], locationFilterActive: false, aiFilter: null, aiExpression: null, temporal: null }

describe('resolveDiscoveryListMode (Story 15.7 AC 4)', () => {
  it.each([
    ['no filter', {}, true, DiscoveryList.Anytime],
    ['whitespace-only search', { q: '   ' }, true, DiscoveryList.Anytime],
    ['time filter TODAY', { temporal: DiscoveryList.Today }, true, DiscoveryList.Today],
    ['time filter NEXT_7_DAYS', { temporal: DiscoveryList.Next_7Days }, true, DiscoveryList.Next_7Days],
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
  it('maps null, TODAY and NEXT_7_DAYS', () => {
    expect(discoveryListForTemporalFilter(null)).toBe(DiscoveryList.Anytime)
    expect(discoveryListForTemporalFilter(DiscoveryList.Today)).toBe(DiscoveryList.Today)
    expect(discoveryListForTemporalFilter(DiscoveryList.Next_7Days)).toBe(DiscoveryList.Next_7Days)
  })
})

// The hook feeds `locationFilterActive` from `isNearbyFilterActive`, the predicate `resolvedFilter` uses too (its own table is in
// `features/events/nearby-filter-active.test.ts`): `?nearby=off`, a signed-out visitor and `?nearby=current` with no coordinate are no filter,
// a bare `?nearby=` and a saved id are one.
