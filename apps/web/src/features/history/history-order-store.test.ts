import { beforeEach, describe, expect, it } from 'vitest'
import { selectHistoryEntriesFor, useHistoryOrderStore, type HistoryOrderEntry } from './history-order-store'

const entry = (id: string) => ({ id, slug: `slug-${id}`, eventName: id, schedules: [] }) as unknown as HistoryOrderEntry

describe('history order store', () => {
  beforeEach(() => useHistoryOrderStore.getState().clear())

  it('keeps the order for its user only', () => {
    useHistoryOrderStore.getState().setOrder('u1', [entry('a'), entry('b')])
    const state = useHistoryOrderStore.getState()
    expect(selectHistoryEntriesFor(state, 'u1').map((e) => e.id)).toEqual(['a', 'b'])
    expect(selectHistoryEntriesFor(state, 'u2')).toEqual([])
    expect(selectHistoryEntriesFor(state, null)).toEqual([])
    expect(selectHistoryEntriesFor(state, undefined)).toEqual([])
  })

  it('is emptied by clear (sign-out)', () => {
    useHistoryOrderStore.getState().setOrder('u1', [entry('a')])
    useHistoryOrderStore.getState().clear()
    expect(selectHistoryEntriesFor(useHistoryOrderStore.getState(), 'u1')).toEqual([])
  })
})
