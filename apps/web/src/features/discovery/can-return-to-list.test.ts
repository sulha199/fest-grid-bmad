import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { canReturnToList } from './can-return-to-list'

// Story 15.8 AC 15, review 2026-12-27: `fromList=discovery` in the URL is not proof of an in-app list to go back to.
describe('canReturnToList', () => {
  beforeEach(() => useDiscoveryListStore.getState().clear())
  afterEach(() => vi.restoreAllMocks())

  it('is true while the pinned list of the visit is in memory', () => {
    const store = useDiscoveryListStore.getState()
    store.pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: '2026-12-27' })
    store.setCurrentList(DiscoveryList.Anytime)
    expect(canReturnToList()).toBe(true)
  })

  it('is false after a reload or a pasted link (nothing pinned, no same-origin referrer)', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('')
    expect(canReturnToList()).toBe(false)
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://elsewhere.example/page')
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3)
    expect(canReturnToList()).toBe(false)
  })

  it('falls back to a same-origin referrer with an earlier history entry', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/en`)
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2)
    expect(canReturnToList()).toBe(true)
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(1)
    expect(canReturnToList()).toBe(false)
  })

  it('is false for an unparsable referrer', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('not a url')
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3)
    expect(canReturnToList()).toBe(false)
  })
})
