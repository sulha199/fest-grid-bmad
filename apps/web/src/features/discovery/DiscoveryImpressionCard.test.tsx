import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { DiscoveryImpressionCard, resetDiscoveryImpressionsForTests } from './DiscoveryImpressionCard'

const capture = vi.hoisted(() => vi.fn())
vi.mock('@festgrid/analytics', () => ({ capturePostHogEvent: capture }))
let mockSession: { user: { id: string } } | null = { user: { id: 'u1' } }
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession }) }))

let observer: ((entries: Array<{ intersectionRatio: number }>) => void) | undefined
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: typeof observer) { observer = cb }
    observe() {}
    disconnect() {}
  })
  capture.mockClear()
  resetDiscoveryImpressionsForTests()
  mockSession = { user: { id: 'u1' } }
  const store = useDiscoveryListStore.getState()
  store.clear()
  store.pin(DiscoveryList.Anytime, { ids: ['a', 'b'], source: DiscoverySource.Merged, generatedAt: null }, { viewer: 'u1', day: 'd' })
  store.setCurrentList(DiscoveryList.Anytime)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const dwell = () => {
  act(() => observer!([{ intersectionRatio: 0.8 }]))
  act(() => vi.advanceTimersByTime(1000))
}

describe('DiscoveryImpressionCard (Story 15.7 AC 11)', () => {
  it('captures discovery_card_impression with position and source and nothing else', () => {
    render(<DiscoveryImpressionCard eventId="b"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('discovery_card_impression', { position: 2, source: 'MERGED' })
  })

  it('counts a card once per visit, also when it is mounted again', () => {
    const { unmount } = render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    unmount()
    render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('captures nothing for a card that is not in the pinned list of the viewer', () => {
    render(<DiscoveryImpressionCard eventId="zzz"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).not.toHaveBeenCalled()
  })

  it('a card without a pinned context is not lost for the visit: it is counted at the next dwell once the context exists (review round 2)', () => {
    render(<DiscoveryImpressionCard eventId="late"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).not.toHaveBeenCalled()
    act(() => {
      useDiscoveryListStore.getState().appendContinuation(DiscoveryList.Anytime, ['late'])
    })
    act(() => vi.advanceTimersByTime(1000))
    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('discovery_card_impression', { position: 3, source: 'DATE' })
  })

  it('works for a signed-out visitor (source ANONYMOUS)', () => {
    mockSession = null
    const store = useDiscoveryListStore.getState()
    store.clear()
    store.pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Anonymous, generatedAt: null }, { viewer: 'anonymous', day: 'd' })
    store.setCurrentList(DiscoveryList.Anytime)
    render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).toHaveBeenCalledWith('discovery_card_impression', { position: 1, source: 'ANONYMOUS' })
  })
  it('counts the card again after the Discovery state is reset (a user switch starts a new count)', () => {
    const repin = () => {
      const store = useDiscoveryListStore.getState()
      store.pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'u1', day: 'd' })
      store.setCurrentList(DiscoveryList.Anytime)
    }
    const first = render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    first.unmount()
    useDiscoveryListStore.getState().clear()
    repin()
    render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    dwell()
    expect(capture).toHaveBeenCalledTimes(2)
  })

  it('the wrapper keeps the grid item sizing (h-full min-w-0)', () => {
    const { container } = render(<DiscoveryImpressionCard eventId="a"><p>card</p></DiscoveryImpressionCard>)
    expect(container.firstElementChild).toHaveClass('h-full', 'min-w-0')
  })
})
