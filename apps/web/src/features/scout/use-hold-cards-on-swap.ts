'use client'

import { useCallback, useEffect, useRef, type RefObject } from 'react'

/** How long after the first frame the kept card is still put back: the masonry grid re-places cards after the swap renders. */
export const SCOUT_HOLD_MS = 1000

/** Any of these means the user has taken over: the hold ends at once and never fights a scroll. */
const USER_INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

const cardsOf = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-event-id]')]

/**
 * Story 16.10 (AC 21): keeps the card the user is looking at where it is while the list under it is replaced. The browser cannot do it:
 * `body` has `overflow-anchor: none` (BUG-046), so no page of this app has CSS scroll anchoring.
 *
 * Call it just BEFORE the replacement. It notes where each card from the top of the screen down stands; on the frames that follow, the first
 * of them still on the page is scrolled back to where it stood. Nothing is held at the very top of the page, so new events show there.
 */
function holdCards(list: HTMLElement | null): () => void {
  const nothing = () => undefined
  if (list === null || window.scrollY <= 0) return nothing
  const held = cardsOf(list)
    .map((card) => ({ id: card.dataset.eventId, box: card.getBoundingClientRect() }))
    .filter((card) => card.box.bottom > 0)
    .map((card) => ({ id: card.id, top: card.box.top }))
  if (held.length === 0) return nothing

  let frame = 0
  // Counted from the first frame that runs: a tab in the background draws none, and the card must still be put back when it returns.
  let startedAt: number | null = null
  const stop = () => {
    cancelAnimationFrame(frame)
    for (const type of USER_INPUT_EVENTS) window.removeEventListener(type, stop, true)
  }
  const tick = (time: number) => {
    const cards = new Map(cardsOf(list).map((card) => [card.dataset.eventId, card] as const))
    const kept = held.find((card) => cards.has(card.id))
    if (kept !== undefined) {
      const moved = cards.get(kept.id)!.getBoundingClientRect().top - kept.top
      if (Math.abs(moved) >= 1) window.scrollBy(0, moved)
    }
    startedAt ??= time
    if (time - startedAt < SCOUT_HOLD_MS) frame = requestAnimationFrame(tick)
    else stop()
  }
  for (const type of USER_INPUT_EVENTS) window.addEventListener(type, stop, { capture: true, passive: true })
  frame = requestAnimationFrame(tick)
  return stop
}

/** The `onBeforeSwap` of `useScoutList`: `listRef` holds the cards, each inside a `[data-event-id]` element. */
export function useHoldCardsOnSwap(listRef: RefObject<HTMLElement | null>): () => void {
  const release = useRef<() => void>(() => undefined)
  useEffect(() => () => release.current(), [])
  return useCallback(() => {
    release.current()
    release.current = holdCards(listRef.current)
  }, [listRef])
}
