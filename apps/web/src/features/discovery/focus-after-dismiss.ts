/**
 * Story 15.8 AC 14 (UX "Not interested"): when a card leaves the list, focus moves to the next card (the previous one when it was the last), and
 * "Urungkan" of the toast is the next tab stop after it. The toast lives in its own region at the end of the page, so the tab stop is made by hand:
 * one Tab from the focused card goes to the toast's action. The hook is removed at once on any other key, on blur or when the toast is gone.
 *
 * DOM only, no ids: the cards are found through `data-discovery-card` (the impression wrapper) and `data-event-card-link` (the card link).
 */
const CARD = "[data-discovery-card]"
const CARD_LINK = "[data-event-card-link]"
const TOAST_ACTION = "[data-sonner-toast] button[data-button]"

/** The card wrapper that holds the open card menu (its trigger is the one with `aria-expanded="true"`), read before the menu closes. */
export function findOpenMenuCard(root: ParentNode = document): HTMLElement | null {
  const trigger = root.querySelector<HTMLElement>(`${CARD} [data-event-actions-menu][aria-expanded="true"]`)
  return trigger?.closest<HTMLElement>(CARD) ?? null
}

/** Where the dismissed card stood in the document order of the cards (it is read before the card is removed), or null. */
export function findDismissedCardSlot(card: HTMLElement | null, root: ParentNode = document): number | null {
  if (!card) return null
  const index = Array.from(root.querySelectorAll<HTMLElement>(CARD)).indexOf(card)
  return index < 0 ? null : index
}

/**
 * Focus the card that takes the dismissed card's place (the next one; the previous one when it was the last) after the render that removes it,
 * and make the toast's action the next tab stop. The grid wraps each card in an item keyed by position, so the cards move between DOM nodes when one
 * leaves: the target is looked up again after the render, by its place in the order, never held as an element.
 */
export function focusAfterDismiss(slot: number | null, root: ParentNode = document): void {
  if (slot === null) return
  window.setTimeout(() => {
    const cards = Array.from(root.querySelectorAll<HTMLElement>(CARD))
    const target = (cards[Math.min(slot, cards.length - 1)] ?? null)?.querySelector<HTMLElement>(CARD_LINK) ?? null
    if (!target) return
    target.focus()
    const cleanup = () => {
      target.removeEventListener("keydown", onKeyDown)
      target.removeEventListener("blur", cleanup)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
        cleanup()
        return
      }
      const action = document.querySelector<HTMLElement>(TOAST_ACTION)
      cleanup()
      if (!action) return
      event.preventDefault()
      action.focus()
    }
    target.addEventListener("keydown", onKeyDown)
    target.addEventListener("blur", cleanup)
  }, 0)
}
