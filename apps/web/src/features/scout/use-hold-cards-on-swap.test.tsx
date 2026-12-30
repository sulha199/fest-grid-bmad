import React, { createRef } from 'react'
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SCOUT_HOLD_MS, useHoldCardsOnSwap } from './use-hold-cards-on-swap'

// Story 16.10 (AC 21): jsdom has no layout, so each card's place is a number the test moves; `scrollBy` moves every card back, as a browser
// does. That the real page holds still is checked in a browser.
const tops = new Map<string, number>()
let scrolled = 0

function draw(list: HTMLElement, ids: string[]) {
  list.replaceChildren(
    ...ids.map((id) => {
      const card = document.createElement('div')
      card.dataset.eventId = id
      card.getBoundingClientRect = () => {
        const top = (tops.get(id) ?? 0) - scrolled
        return { top, bottom: top + 400 } as DOMRect
      }
      return card
    }),
  )
}

const scrollBy = vi.fn((_x: number, y: number) => {
  scrolled += y
})
const setScrollY = (value: number) => Object.defineProperty(window, 'scrollY', { configurable: true, get: () => value })
const frame = () => vi.advanceTimersByTime(20)

function setup() {
  const ref = createRef<HTMLDivElement>() as { current: HTMLDivElement | null }
  const list = document.createElement('div')
  document.body.append(list)
  ref.current = list
  draw(list, ['gone', 'a', 'b'])
  tops.set('gone', -500).set('a', -77).set('b', 420)
  const hook = renderHook(() => useHoldCardsOnSwap(ref))
  return { list, ...hook }
}

beforeEach(() => {
  vi.useFakeTimers()
  tops.clear()
  scrolled = 0
  scrollBy.mockClear()
  window.scrollBy = scrollBy as never
  setScrollY(2100)
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('useHoldCardsOnSwap', () => {
  it('scrolls by as far as the topmost visible card moved, so it stands where it stood', () => {
    const { list, result } = setup()
    result.current()
    draw(list, ['new', 'gone', 'a', 'b'])
    tops.set('new', -500).set('a', 385)
    frame()
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 462)
    expect(list.querySelector<HTMLElement>('[data-event-id="a"]')!.getBoundingClientRect().top).toBe(-77)
  })

  it('holds the next card at its own place when the topmost one left the list', () => {
    const { list, result } = setup()
    result.current()
    draw(list, ['new', 'b'])
    tops.set('b', 620)
    frame()
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 200)
  })

  it('corrects again when the grid re-places the cards a little later, and stops after the hold time', () => {
    const { result } = setup()
    result.current()
    tops.set('a', 100)
    frame()
    tops.set('a', 130)
    frame()
    expect(scrollBy.mock.calls.map((call) => call[1])).toEqual([177, 30])
    vi.advanceTimersByTime(SCOUT_HOLD_MS)
    scrollBy.mockClear()
    tops.set('a', 900)
    frame()
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('still corrects when the first frame comes late (the tab was in the background)', () => {
    const { result } = setup()
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    result.current()
    const first = raf.mock.calls[0]![0]
    tops.set('a', 100)
    first(10 * 60_000)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 177)
    raf.mockRestore()
  })

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('gives way to the user: nothing after %s', (type) => {
    const { result } = setup()
    result.current()
    window.dispatchEvent(new Event(type))
    tops.set('a', 500)
    frame()
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('holds nothing at the very top of the page, so new events show there', () => {
    const { result } = setup()
    setScrollY(0)
    result.current()
    tops.set('a', 500)
    frame()
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('stops when the page is left', () => {
    const { result, unmount } = setup()
    result.current()
    unmount()
    tops.set('a', 500)
    frame()
    expect(scrollBy).not.toHaveBeenCalled()
  })
})
