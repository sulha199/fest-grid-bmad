/**
 * Story 15.8 AC 14 (UX "Not interested"): when a card leaves the list, focus moves to the next card (the previous one when it was the last), and
 * "Urungkan" of the toast is the next tab stop after it. The toast lives in its own region at the end of the page, so the tab stop is made by hand:
 * one Tab from the focused card goes to the toast's action. The hook is removed at once on any other key, on blur or when the toast is gone.
 * When no card is left, focus goes to the toast action, else the page heading (never to `body`).
 *
 * DOM only, no ids: the cards are found through `data-discovery-card` (the impression wrapper) and `data-event-card-link` (the card link).
 */
const CARD = "[data-discovery-card]"
const CARD_LINK = "[data-event-card-link]"
/** The action of ONE toast: the one `useNotInterested` made for this dismissal (its `data-testid`), never the first toast on the page. */
const toastActionSelector = (toastTestId: string) => `[data-sonner-toast][data-testid="${toastTestId}"] button[data-button]`
/** After this long the placement is checked once more: Radix returns focus to the menu trigger in its own `setTimeout(0)`, which can run after ours. */
const RECLAIM_MS = 60

/**
 * Runs `run` after `ms`, unless the DOM is gone by then. In a browser it never is; in a test run the environment can be torn down while a timer is
 * still pending, and the `ReferenceError` it throws fails the whole run although every test passed.
 */
function later(run: () => void, ms: number): void {
  window.setTimeout(() => {
    if (typeof document !== "undefined") run()
  }, ms)
}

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
 * leaves: the target is looked up again after the render, by its place in the order, never held as an element. `toastTestId` is the toast made for
 * this card (`useNotInterested` passes it); without it there is no Tab shim.
 */
export function focusAfterDismiss(slot: number | null, toastTestId?: string): void {
  if (slot === null) return
  const toastAction = () => (toastTestId ? document.querySelector<HTMLElement>(toastActionSelector(toastTestId)) : null)
  const findTarget = (): HTMLElement | null => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(CARD))
    const card = cards.length > 0 ? cards[Math.min(slot, cards.length - 1)] : undefined
    const link = card?.querySelector<HTMLElement>(CARD_LINK)
    if (link) return link
    // No card left (every loaded card was dismissed, or only the dismissed one was shown): the toast action, else the page heading.
    const action = toastAction()
    if (action) return action
    const heading = document.querySelector<HTMLElement>("h1")
    if (heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1")
    return heading
  }

  let current: HTMLElement | null = null
  const cleanup = () => {
    document.removeEventListener("keydown", onKeyDown, true)
    document.removeEventListener("focusout", onFocusOut, true)
    current = null
  }
  const onFocusOut = (event: FocusEvent) => {
    if (event.target === current) cleanup()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const holder = current
    cleanup()
    if (!holder || event.target !== holder) return
    if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
    const action = toastAction()
    if (!action || action === holder) return
    event.preventDefault()
    action.focus()
  }
  const place = () => {
    const target = findTarget()
    if (!target) return
    cleanup()
    target.focus()
    if (document.activeElement !== target || target.matches(`${CARD} ${CARD_LINK}`) === false) return
    current = target
    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("focusout", onFocusOut, true)
  }

  later(place, 0)
  // Radix's own focus return to the trigger (a node that may now belong to the next card) can land after the placement above: place again only
  // when focus sits on `body` or on a menu trigger, never when the user has already moved on.
  later(() => {
    const active = document.activeElement
    if (!active || active === document.body || active.closest("[data-event-actions-menu]")) place()
  }, RECLAIM_MS)
}

/** True while keyboard focus sits inside a toast (the "Urungkan" button just activated); read before the toast goes away. */
export function isFocusInToast(): boolean {
  return !!document.activeElement?.closest("[data-sonner-toast]")
}

/** Where a restored card stands among the shown cards (the shown order of the store is the DOM order of the cards), or null when it is not shown. */
export function findRestoredCardSlot(shownIds: readonly string[], eventId: string): number | null {
  const index = shownIds.indexOf(eventId)
  return index < 0 ? null : index
}

/**
 * After a stored Undo (Story 15.8 AC 14, WCAG 2.4.3): the toast's action unmounted, so focus would fall to `body`. Move it to the restored card's
 * link, or to the page heading when the card is not on the page (a refresh or rebuild dropped it). Placed after the render and once more after
 * `RECLAIM_MS`, and only while focus is still on `body` or in a toast: never when the user has moved on.
 */
export function focusRestoredCard(slot: number | null): void {
  const place = () => {
    const active = document.activeElement
    if (active && active !== document.body && !active.closest("[data-sonner-toast]")) return
    const cards = Array.from(document.querySelectorAll<HTMLElement>(CARD))
    const link = slot === null ? null : (cards[slot]?.querySelector<HTMLElement>(CARD_LINK) ?? null)
    const heading = document.querySelector<HTMLElement>("h1")
    if (!link && heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1")
    ;(link ?? heading)?.focus()
  }
  later(place, 0)
  later(place, RECLAIM_MS)
}
