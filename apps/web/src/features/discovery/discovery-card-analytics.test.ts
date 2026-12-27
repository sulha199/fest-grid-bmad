import { beforeEach, describe, expect, it } from 'vitest'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { discoveryCardAnalytics } from './discovery-card-analytics'

const session = { user: { id: 'u1' } }

describe('discoveryCardAnalytics (Story 15.7 AC 11)', () => {
  beforeEach(() => {
    const store = useDiscoveryListStore.getState()
    store.clear()
    store.pin(DiscoveryList.Anytime, { ids: ['a', 'b'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: 'd' })
    store.setCurrentList(DiscoveryList.Anytime)
  })

  it('gives position and source for an event in the pinned list of the viewer', () => {
    expect(discoveryCardAnalytics('b', session)).toEqual({ position: 2, source: 'OWN' })
  })

  it('gives nothing for an event outside it, for another viewer and for a signed-out visitor', () => {
    expect(discoveryCardAnalytics('zzz', session)).toEqual({})
    expect(discoveryCardAnalytics('a', { user: { id: 'u2' } })).toEqual({})
    expect(discoveryCardAnalytics('a', null)).toEqual({})
  })
})
