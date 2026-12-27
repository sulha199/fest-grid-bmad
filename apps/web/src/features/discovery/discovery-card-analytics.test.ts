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
    expect(discoveryCardAnalytics('b', session, true)).toEqual({ position: 2, source: 'OWN' })
  })

  it('gives nothing for an event outside it, for another viewer and for a signed-out visitor', () => {
    expect(discoveryCardAnalytics('zzz', session, true)).toEqual({})
    expect(discoveryCardAnalytics('a', { user: { id: 'u2' } }, true)).toEqual({})
    expect(discoveryCardAnalytics('a', null, true)).toEqual({})
  })
  it('gives nothing when the action did not come from Discovery, although the event is in the pinned list (filtered list, Favorites, direct link)', () => {
    expect(discoveryCardAnalytics('b', session, false)).toEqual({})
  })
})
