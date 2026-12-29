import { afterEach, describe, expect, it, vi } from 'vitest'
import { findDismissedCardSlot, findOpenMenuCard, focusAfterDismiss, focusRestoredCard } from './focus-after-dismiss'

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
  vi.unstubAllGlobals()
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
    toast.setAttribute('data-testid', 'not-interested-toast-2')
    toast.innerHTML = '<button data-button="true">Undo</button>'
    document.body.appendChild(toast)
    cards[0]!.parentElement!.remove()
    focusAfterDismiss(0, 'not-interested-toast-2')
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
    focusAfterDismiss(0, 'not-interested-toast-2')
    vi.runAllTimers()
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    link(again[1]!).dispatchEvent(event)
    expect(document.activeElement).toBe(toast.querySelector('button'))
    expect(event.defaultPrevented).toBe(true)
  })

  it('with one card left and it dismissed, focus goes to this toast action, else the page heading, never to body', () => {
    vi.useFakeTimers()
    const only = build(1)
    only[0]!.parentElement!.remove()
    const toast = document.createElement('div')
    toast.setAttribute('data-sonner-toast', '')
    toast.setAttribute('data-testid', 'not-interested-toast-9')
    toast.innerHTML = '<button data-button="true">Undo</button>'
    document.body.appendChild(toast)
    focusAfterDismiss(0, 'not-interested-toast-9')
    vi.runAllTimers()
    expect(document.activeElement).toBe(toast.querySelector('button'))
    toast.remove()
    const h1 = document.createElement('h1')
    h1.textContent = 'Discover'
    document.body.appendChild(h1)
    focusAfterDismiss(0, 'not-interested-toast-9')
    vi.runAllTimers()
    expect(document.activeElement).toBe(h1)
    expect(h1.getAttribute('tabindex')).toBe('-1')
  })

  it('places focus again when Radix returns it to a menu trigger after the first placement', () => {
    vi.useFakeTimers()
    const cards = build(3)
    cards[0]!.parentElement!.remove()
    focusAfterDismiss(0)
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(link(cards[1]!))
    // Radix's own focus return runs after ours and lands on a trigger (which node belongs to which card moved with the render).
    cards[2]!.querySelector<HTMLElement>('[data-event-actions-menu]')!.focus()
    expect(document.activeElement).not.toBe(link(cards[1]!))
    vi.runAllTimers()
    expect(document.activeElement).toBe(link(cards[1]!))
  })

  it('does not steal focus the user already moved elsewhere', () => {
    vi.useFakeTimers()
    const cards = build(3)
    const input = document.createElement('input')
    document.body.appendChild(input)
    cards[0]!.parentElement!.remove()
    focusAfterDismiss(0)
    vi.advanceTimersByTime(1)
    input.focus()
    vi.runAllTimers()
    expect(document.activeElement).toBe(input)
  })

  it('Tab goes to the action of the toast made for this card, not to an older toast', () => {
    vi.useFakeTimers()
    const cards = build(3)
    const older = document.createElement('div')
    older.setAttribute('data-sonner-toast', '')
    older.setAttribute('data-testid', 'not-interested-toast-1')
    older.innerHTML = '<button data-button="true">Undo older</button>'
    const mine = document.createElement('div')
    mine.setAttribute('data-sonner-toast', '')
    mine.setAttribute('data-testid', 'not-interested-toast-2')
    mine.innerHTML = '<button data-button="true">Undo mine</button>'
    document.body.append(older, mine)
    cards[0]!.parentElement!.remove()
    focusAfterDismiss(0, 'not-interested-toast-2')
    vi.runAllTimers()
    link(cards[1]!).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(mine.querySelector('button'))
  })

  it('a timer that fires after the DOM is gone does nothing', () => {
    vi.useFakeTimers()
    build(2)
    focusAfterDismiss(0)
    focusRestoredCard(0)
    vi.stubGlobal('document', undefined) // what a torn-down test environment looks like to a pending timer
    expect(() => vi.runAllTimers()).not.toThrow()
  })

  it('does nothing without a slot', () => {
    vi.useFakeTimers()
    build(1)[0]!.parentElement!.remove()
    expect(() => {
      focusAfterDismiss(null)
      vi.runAllTimers()
    }).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })
})
