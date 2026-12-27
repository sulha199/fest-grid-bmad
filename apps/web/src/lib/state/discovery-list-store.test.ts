import { DiscoveryList, DiscoverySource } from '@/generated/graphql'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_PINNED_ENTRIES,
  batchGuard,
  hasCountedImpression,
  markImpressionCounted,
  dismissedContinuationCount,
  selectCardContext,
  selectShownIds,
  useDiscoveryListStore,
} from './discovery-list-store'

const store = () => useDiscoveryListStore.getState()
const scope = { viewer: 'u1', day: '2026-12-27' }
const ids = (n: number, prefix = 'e') => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)
const info = (list: string[], source: DiscoverySource = DiscoverySource.Own) => ({ ids: list, source, generatedAt: '2026-12-27T00:00:00Z' })

describe('discovery list store (Story 15.7 AC 2)', () => {
  beforeEach(() => store().clear())

  it('pin sets viewer and day on the first pin and stores entries with their source', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    expect(store().viewer).toBe('u1')
    expect(store().day).toBe('2026-12-27')
    expect(store().lists.ANYTIME).toEqual({
      entries: [{ id: 'a', source: DiscoverySource.Own }, { id: 'b', source: DiscoverySource.Own }],
      requestedCount: 0,
      continuation: [],
      generatedAt: '2026-12-27T00:00:00Z',
      nextBatchCalls: 0,
    })
  })

  it('keeps the personalized flag of the first call of the visit (default true)', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), { ...scope, personalized: false })
    store().pin(DiscoveryList.Today, info(['b']), { ...scope, personalized: true })
    expect(store().personalized).toBe(false)
    store().clear()
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    expect(store().personalized).toBe(true)
  })

  it('a second pin of the same visit keeps viewer and day and resets requestedCount and the continuation', () => {
    store().pin(DiscoveryList.Anytime, info(ids(5)), scope)
    store().markRequested(DiscoveryList.Anytime, 3)
    store().appendContinuation(DiscoveryList.Anytime, ['d1'])
    store().pin(DiscoveryList.Anytime, info(['x']), { viewer: 'u1', day: '2099-01-01' })
    expect(store().day).toBe('2026-12-27')
    expect(store().lists.ANYTIME).toMatchObject({ requestedCount: 0, continuation: [] })
  })

  it('cuts entries at 1,000 and drops duplicate ids', () => {
    store().pin(DiscoveryList.Anytime, info([...ids(1200), 'e1']), scope)
    expect(store().lists.ANYTIME!.entries).toHaveLength(MAX_PINNED_ENTRIES)
    store().pin(DiscoveryList.Today, info(['a', 'a', 'b']), scope)
    expect(store().lists.TODAY!.entries.map((e) => e.id)).toEqual(['a', 'b'])
  })

  it('pinning for another viewer replaces everything', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    store().pin(DiscoveryList.Today, info(['b']), { viewer: 'u2', day: '2026-12-28' })
    expect(store().viewer).toBe('u2')
    expect(store().lists.ANYTIME).toBeUndefined()
  })

  it('markRequested records how many entries became cards and never passes the entries', () => {
    store().pin(DiscoveryList.Anytime, info(ids(5)), scope)
    store().markRequested(DiscoveryList.Anytime, 3)
    expect(store().lists.ANYTIME!.requestedCount).toBe(3)
    store().markRequested(DiscoveryList.Anytime, 99)
    expect(store().lists.ANYTIME!.requestedCount).toBe(5)
    store().markRequested(DiscoveryList.Today, 2) // not pinned: no change, no throw
    expect(store().lists.TODAY).toBeUndefined()
  })

  it('appendContinuation adds date-order ids after the entries, source DATE, no id twice', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().appendContinuation(DiscoveryList.Anytime, ['b', 'c', 'c', 'd'])
    expect(store().lists.ANYTIME!.continuation).toEqual([{ id: 'c', source: DiscoverySource.Date }, { id: 'd', source: DiscoverySource.Date }])
    store().appendContinuation(DiscoveryList.Anytime, ['c']) // nothing new: same state
    expect(store().lists.ANYTIME!.continuation).toHaveLength(2)
    store().appendContinuation(DiscoveryList.Today, ['z']) // not pinned
    expect(store().lists.TODAY).toBeUndefined()
  })

  it('replaceUpcoming keeps the shown cards in place and replaces the rest without those already shown', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b', 'c', 'd']), scope)
    store().markRequested(DiscoveryList.Anytime, 2)
    store().replaceUpcoming(DiscoveryList.Anytime, { ids: ['x', 'a', 'k', 'y', 'b', 'x'], source: DiscoverySource.Merged, generatedAt: 'new' })
    const pinned = store().lists.ANYTIME!
    expect(pinned.entries).toEqual([
      { id: 'a', source: DiscoverySource.Own },
      { id: 'b', source: DiscoverySource.Own },
      { id: 'x', source: DiscoverySource.Merged },
      { id: 'k', source: DiscoverySource.Merged },
      { id: 'y', source: DiscoverySource.Merged },
    ])
    expect(pinned.requestedCount).toBe(2)
    expect(pinned.continuation).toEqual([])
    expect(pinned.generatedAt).toBe('new')
  })

  it('replaceUpcoming cuts the total at 1,000', () => {
    store().pin(DiscoveryList.Anytime, info(ids(10)), scope)
    store().markRequested(DiscoveryList.Anytime, 10)
    store().replaceUpcoming(DiscoveryList.Anytime, info(ids(1500, 'n')))
    expect(store().lists.ANYTIME!.entries).toHaveLength(MAX_PINNED_ENTRIES)
    expect(store().lists.ANYTIME!.entries.slice(0, 10).map((e) => e.id)).toEqual(ids(10))
    store().replaceUpcoming(DiscoveryList.Today, info(['q'])) // not pinned
    expect(store().lists.TODAY).toBeUndefined()
  })

  it('selectShownIds returns entries then continuation', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().appendContinuation(DiscoveryList.Anytime, ['c'])
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual(['a', 'b', 'c'])
  })

  it('selectors return nothing for another viewer, for nobody and for a list never pinned', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    store().setCurrentList(DiscoveryList.Anytime)
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u2')).toEqual([])
    expect(selectShownIds(store(), DiscoveryList.Anytime, undefined)).toEqual([])
    expect(selectShownIds(store(), DiscoveryList.Today, 'u1')).toEqual([])
    expect(selectCardContext(store(), 'a', 'u2')).toBeNull()
    expect(selectCardContext(store(), 'a', null)).toBeNull()
  })

  it('selectCardContext gives position from 1 and source in the shown order of the current list', () => {
    store().pin(DiscoveryList.Anytime, { ids: ['a', 'b'], source: DiscoverySource.Merged, generatedAt: null }, scope)
    store().appendContinuation(DiscoveryList.Anytime, ['c'])
    expect(selectCardContext(store(), 'a', 'u1')).toBeNull() // no current list yet
    store().setCurrentList(DiscoveryList.Anytime)
    expect(selectCardContext(store(), 'a', 'u1')).toEqual({ position: 1, source: DiscoverySource.Merged })
    expect(selectCardContext(store(), 'c', 'u1')).toEqual({ position: 3, source: DiscoverySource.Date })
    expect(selectCardContext(store(), 'zzz', 'u1')).toBeNull()
    store().setCurrentList(DiscoveryList.Today) // current list never pinned
    expect(selectCardContext(store(), 'a', 'u1')).toBeNull()
  })

  it('clear empties everything including viewer, day and currentList', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    store().setCurrentList(DiscoveryList.Anytime)
    store().clear()
    expect(store()).toMatchObject({ viewer: null, day: null, personalized: null, currentList: null, lists: {} })
  })

  it('pin without a scope on an empty store leaves the viewer unset', () => {
    store().pin(DiscoveryList.Anytime, info(['a']))
    expect(store().viewer).toBeNull()
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual([])
  })
  it('replaceUpcoming does nothing once the date continuation has begun (the shown order must not change)', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().markRequested(DiscoveryList.Anytime, 2)
    store().appendContinuation(DiscoveryList.Anytime, ['k1', 'k2'])
    store().setCurrentList(DiscoveryList.Anytime)
    store().replaceUpcoming(DiscoveryList.Anytime, { ids: ['x', 'y'], source: DiscoverySource.Own, generatedAt: 'new' })
    const pinned = store().lists.ANYTIME!
    expect(pinned.entries.map((e) => e.id)).toEqual(['a', 'b'])
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual(['a', 'b', 'k1', 'k2'])
    expect(pinned.generatedAt).not.toBe('new')
  })

  it('keeps the zone of the first call of the visit, for the detail page key', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), { ...scope, timezone: 'Asia/Jakarta' })
    store().pin(DiscoveryList.Today, info(['b']), { ...scope, timezone: 'Asia/Makassar' })
    expect(store().timezone).toBe('Asia/Jakarta')
    store().clear()
    expect(store().timezone).toBeNull()
  })

  it('clear forgets the counted impressions (a user switch or a reset starts a new count)', () => {
    markImpressionCounted('a')
    expect(hasCountedImpression('a')).toBe(true)
    store().clear()
    expect(hasCountedImpression('a')).toBe(false)
  })
})

describe('Not interested: dismiss and restore (Story 15.8, contracts 4.2)', () => {
  beforeEach(() => store().clear())

  it('a dismissed id stays in entries but leaves the shown ids, and Undo puts it back in place', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b', 'c']), scope)
    store().dismiss('b')
    expect(store().lists.ANYTIME!.entries.map((e) => e.id)).toEqual(['a', 'b', 'c'])
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual(['a', 'c'])
    store().restore('b')
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual(['a', 'b', 'c'])
  })

  it('one set for all lists; a repeat dismiss and a restore of an id that is not dismissed change nothing', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().pin(DiscoveryList.Today, info(['b', 'c']), scope)
    store().dismiss('b')
    const once = store().dismissedIds
    store().dismiss('b')
    expect(store().dismissedIds).toBe(once)
    expect(selectShownIds(store(), DiscoveryList.Today, 'u1')).toEqual(['c'])
    store().restore('zzz')
    expect(store().dismissedIds).toBe(once)
  })

  it('a dismissed continuation card leaves the shown ids and counts for the offset correction (Undo lowers the count again)', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    store().appendContinuation(DiscoveryList.Anytime, ['d1', 'd2', 'd3'])
    store().dismiss('d2')
    store().dismiss('a')
    expect(selectShownIds(store(), DiscoveryList.Anytime, 'u1')).toEqual(['d1', 'd3'])
    expect(dismissedContinuationCount(store(), DiscoveryList.Anytime, 'u1')).toBe(1)
    store().restore('d2')
    expect(dismissedContinuationCount(store(), DiscoveryList.Anytime, 'u1')).toBe(0)
    expect(dismissedContinuationCount(store(), DiscoveryList.Anytime, 'other')).toBe(0)
  })

  it('positions skip dismissed cards, and a dismissed card has no context', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b', 'c']), scope)
    store().setCurrentList(DiscoveryList.Anytime)
    store().dismiss('a')
    expect(selectCardContext(store(), 'a', 'u1')).toBeNull()
    expect(selectCardContext(store(), 'b', 'u1')).toMatchObject({ position: 1 })
  })

  it('a refresh or a rebuild of the same visit keeps the dismissed ids; clear and another viewer empty them', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().dismiss('a')
    store().pin(DiscoveryList.Anytime, info(['b', 'c']), scope)
    expect(store().dismissedIds).toEqual(['a'])
    store().pin(DiscoveryList.Anytime, info(['x']), { viewer: 'u2', day: '2026-12-28' })
    expect(store().dismissedIds).toEqual([])
    store().dismiss('x')
    store().clear()
    expect(store().dismissedIds).toEqual([])
  })
})

describe('discovery list store, the next batch (Story 15.9 AC 18, AC 22)', () => {
  beforeEach(() => store().clear())

  it('appendBatch adds new ids with source OWN after the entries, skips known ids and keeps the shown order', () => {
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    store().markRequested(DiscoveryList.Anytime, 1)
    store().appendBatch(DiscoveryList.Anytime, ['b', 'c', 'c', 'd'])
    const pinned = store().lists.ANYTIME!
    expect(pinned.entries.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(pinned.entries.slice(2).every((e) => e.source === DiscoverySource.Own)).toBe(true)
    expect(pinned.requestedCount).toBe(1)
  })

  it('appendBatch cuts the entries at 1,000: the first 990 keep their order, the tail is cut, the counters stay', () => {
    store().pin(DiscoveryList.Anytime, info(ids(990)), scope)
    store().markRequested(DiscoveryList.Anytime, 7)
    store().claimNextBatchCall(DiscoveryList.Anytime)
    store().appendBatch(DiscoveryList.Anytime, ids(50, 'n'))
    const pinned = store().lists.ANYTIME!
    expect(pinned.entries).toHaveLength(MAX_PINNED_ENTRIES)
    expect(pinned.entries.slice(0, 990).map((e) => e.id)).toEqual(ids(990))
    expect(pinned.entries.slice(990).map((e) => e.id)).toEqual(ids(10, 'n'))
    expect(pinned.entries.slice(990).every((e) => e.source === DiscoverySource.Own)).toBe(true)
    expect(pinned.requestedCount).toBe(7)
    expect(pinned.nextBatchCalls).toBe(1)
  })

  it('appendBatch returns the same state object when nothing is added (known ids only, or the list is already at 1,000)', () => {
    store().pin(DiscoveryList.Anytime, info(ids(MAX_PINNED_ENTRIES)), scope)
    const full = store().lists
    store().appendBatch(DiscoveryList.Anytime, ['n1', 'n2'])
    expect(store().lists).toBe(full)
    store().clear()
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    const known = store().lists
    store().appendBatch(DiscoveryList.Anytime, ['a', 'b'])
    expect(store().lists).toBe(known)
  })

  it('appendBatch does nothing once the date continuation has begun, or for a list that is not pinned', () => {
    store().appendBatch(DiscoveryList.Today, ['x'])
    expect(store().lists.TODAY).toBeUndefined()
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    store().appendContinuation(DiscoveryList.Anytime, ['d1'])
    store().appendBatch(DiscoveryList.Anytime, ['n1'])
    expect(store().lists.ANYTIME!.entries.map((e) => e.id)).toEqual(['a'])
  })

  it('nextBatchCalls counts every call and stops at 2; a new pin of the same visit keeps the count, clear() and a new viewer start over', () => {
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    expect(store().claimNextBatchCall(DiscoveryList.Anytime)).toBe(true)
    expect(store().claimNextBatchCall(DiscoveryList.Anytime)).toBe(true)
    expect(store().claimNextBatchCall(DiscoveryList.Anytime)).toBe(false)
    expect(store().lists.ANYTIME!.nextBatchCalls).toBe(2)
    expect(store().claimNextBatchCall(DiscoveryList.Today)).toBe(false)
    store().pin(DiscoveryList.Anytime, info(['a', 'b']), scope)
    expect(store().lists.ANYTIME!.nextBatchCalls).toBe(2)
    expect(store().claimNextBatchCall(DiscoveryList.Anytime)).toBe(false)
    store().pin(DiscoveryList.Anytime, info(['a', 'b'])) // a pin with no scope (a user refresh) keeps it too
    expect(store().lists.ANYTIME!.nextBatchCalls).toBe(2)
    store().pin(DiscoveryList.Anytime, info(['x']), { viewer: 'u2', day: scope.day }) // another viewer, no clear() before it
    expect(store().lists.ANYTIME!.nextBatchCalls).toBe(0)
    store().clear()
    store().pin(DiscoveryList.Anytime, info(['a']), scope)
    expect(store().lists.ANYTIME!.nextBatchCalls).toBe(0)
    expect(store().claimNextBatchCall(DiscoveryList.Anytime)).toBe(true)
  })

  it('the batch guard is per viewer and list, a new pin of that list keeps the give-up and resets the crossing, a pin of a new viewer resets both, clear() resets all', () => {
    const a = DiscoveryList.Anytime
    store().pin(a, info(['a']), scope)
    batchGuard.giveUp(scope.viewer, a)
    batchGuard.useCrossing(scope.viewer, a)
    batchGuard.giveUp(scope.viewer, DiscoveryList.Today)
    expect(batchGuard.begin(scope.viewer, a)).toBe(true)
    expect(batchGuard.begin(scope.viewer, a)).toBe(false)
    batchGuard.release(scope.viewer, a)
    expect(batchGuard.begin(scope.viewer, a)).toBe(true)
    batchGuard.release(scope.viewer, a)
    store().pin(a, info(['a', 'b']), scope)
    expect(batchGuard.hasGivenUp(scope.viewer, a)).toBe(true)
    expect(batchGuard.crossingUsed(scope.viewer, a)).toBe(false)
    expect(batchGuard.hasGivenUp(scope.viewer, DiscoveryList.Today)).toBe(true)
    store().pin(a, info(['z']), { viewer: 'u2', day: scope.day })
    store().pin(a, info(['a']), scope) // u1 comes back with no clear(): a new visit of u1, so the old give-up is gone
    expect(batchGuard.hasGivenUp(scope.viewer, a)).toBe(false)
    batchGuard.giveUp(scope.viewer, a)
    batchGuard.useCrossing(scope.viewer, a)
    batchGuard.resetCrossing(scope.viewer, a)
    expect(batchGuard.crossingUsed(scope.viewer, a)).toBe(false)
    batchGuard.begin(scope.viewer, a)
    batchGuard.useCrossing(scope.viewer, a)
    store().clear()
    expect(batchGuard.hasGivenUp(scope.viewer, DiscoveryList.Today)).toBe(false)
    expect(batchGuard.crossingUsed(scope.viewer, a)).toBe(false)
    expect(batchGuard.begin(scope.viewer, a)).toBe(true)
    batchGuard.release(scope.viewer, a)
  })
})
