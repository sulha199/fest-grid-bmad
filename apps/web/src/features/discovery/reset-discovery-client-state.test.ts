import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { hasCountedImpression, markImpressionCounted, useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { resetDiscoveryClientState } from './reset-discovery-client-state'

describe('resetDiscoveryClientState (Story 15.7 AC 10)', () => {
  it('empties the pinned store and removes the discovery queries only', () => {
    const queryClient = new QueryClient()
    useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: 'd' })
    queryClient.setQueryData(['discovery', { viewer: 'u1' }], { pages: [] })
    queryClient.setQueryData(['events', {}], { pages: [] })

    resetDiscoveryClientState(queryClient)

    expect(useDiscoveryListStore.getState()).toMatchObject({ viewer: null, lists: {} })
    expect(queryClient.getQueryData(['discovery', { viewer: 'u1' }])).toBeUndefined()
    expect(queryClient.getQueryData(['events', {}])).toEqual({ pages: [] })
  })
  it('also forgets the counted impressions', () => {
    markImpressionCounted('a')
    resetDiscoveryClientState(new QueryClient())
    expect(hasCountedImpression('a')).toBe(false)
  })
})
