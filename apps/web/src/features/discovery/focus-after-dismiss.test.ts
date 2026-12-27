import { afterEach, describe, expect, it, vi } from 'vitest'
import { findDismissedCardSlot, findOpenMenuCard, focusAfterDismiss } from './focus-after-dismiss'

// Story 15.8 AC 14: focus goes to the card that takes the place of the dismissed one, and one Tab goes on to the toast action.
function build(count: number) {
  document.body.innerHTML = ''
  const cards: HTMLElement[] = []
  for (let i = 0; i < count; i++) {
    const item = document.createElement('div') // the grid wraps every card in its own item: the cards are not siblings
    const card = document.createElement('div')
    card.setAttribute('data-discovery-card', '')
    card.innerHTML = `<article><button data-event-card-link>card ${i}</button><button data-event-actions-menu aria-expanded="false">dots</button></article>`
    item.appendChild(card)
    document.body.appendChild(item)
    cards.push(card)
  }
  return cards
}
const link = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-event-card-link]')!

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('focus after a card is dismissed', () => {
  it('finds the card whose menu is open and its place in the order', () => {
    const cards = build(3)
    expect(findOpenMenuCard()).toBeNull()
    cards[1]!.querySelector('[data-event-actions-menu]')!.setAttribute('aria-expanded', 'true')
    expect(findOpenMenuCard()).toBe(cards[1])
    expect(findDismissedCardSlot(cards[1]!)).toBe(1)
    expect(findDismissedCardSlot(null)).toBeNull()
    expect(findDismissedCardSlot(document.createElement('div'))).toBeNull()
  })

  it('focuses the card now at the same place (the next one), or the last one when the last card left', () => {
    vi.useFakeTimers()
    const cards = build(3)
    cards[0]!.parentElement!.remove() // the dismissed card left
    focusAfterDismiss(0)
    vi.runAllTimers()
    expect(document.activeElement).toBe(link(cards[1]!))
    const last = build(2)
    last[1]!.parentElement!.remove()
    focusAfterDismiss(1)
    vi.runAllTimers()
    expect(document.activeElement).toBe(link(last[0]!))
  })

  it('one Tab from the focused card goes to the toast action; any other key drops the hook; Shift+Tab is left alone', () => {
    vi.useFakeTimers()
    const cards = build(2)
    const toast = document.createElement('div')
    toast.setAttribute('data-sonner-toast', '')
    toast.innerHTML = '<button data-button="true">Undo</button>'
    document.body.appendChild(toast)
    cards[0]!.parentElement!.remove()
    focusAfterDismiss(0)
    vi.runAllTimers()
    const target = link(cards[1]!)
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(target)
    // Shift+Tab dropped the hook: a later Tab is the browser's own.
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(target)

    const again = build(2)
    again[0]!.parentElement!.remove()
    document.body.appendChild(toast)
    focusAfterDismiss(0)
    vi.runAllTimers()
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    link(again[1]!).dispatchEvent(event)
    expect(document.activeElement).toBe(toast.querySelector('button'))
    expect(event.defaultPrevented).toBe(true)
  })

  it('does nothing without a slot or without a card left', () => {
    vi.useFakeTimers()
    build(1)[0]!.parentElement!.remove()
    expect(() => {
      focusAfterDismiss(null)
      focusAfterDismiss(0)
      vi.runAllTimers()
    }).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })
})
