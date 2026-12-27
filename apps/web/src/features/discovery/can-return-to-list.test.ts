import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { canReturnToList } from './can-return-to-list'

// Story 15.8 AC 15, review 2026-12-27: `fromList=discovery` in the URL is not proof of an in-app list to go back to; the pinned list in memory is.
describe('canReturnToList', () => {
  beforeEach(() => useDiscoveryListStore.getState().clear())
  afterEach(() => vi.restoreAllMocks())

  it('is true while the pinned list of the visit is in memory', () => {
    const store = useDiscoveryListStore.getState()
    store.pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: '2026-12-27' })
    store.setCurrentList(DiscoveryList.Anytime)
    expect(canReturnToList()).toBe(true)
  })

  it('is false after a reload or a pasted link, whatever the referrer and the history length say', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/en`)
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(5)
    expect(canReturnToList()).toBe(false)
  })

  it('is false when a list is current but nothing is pinned for it', () => {
    useDiscoveryListStore.getState().setCurrentList(DiscoveryList.Anytime)
    expect(canReturnToList()).toBe(false)
  })
})
