/**
 * Story 16.8: where focus goes when the editor closes (WCAG 2.4.3, "never `body`"). The opener when it is still there and can
 * take focus; else the page's first heading, else `main`. A row that was just deleted is gone or disabled, so the opener alone
 * is not enough. Returns the element focused, or `null` when the page has neither (a bare test document).
 */
export function focusOpenerOrFallback(opener: HTMLElement | null | undefined): HTMLElement | null {
  if (opener && opener.isConnected && !(opener as HTMLButtonElement).disabled && opener.getAttribute('aria-disabled') !== 'true') {
    opener.focus();
    if (document.activeElement === opener) return opener;
  }
  const fallback = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1') ?? document.querySelector<HTMLElement>('main');
  if (!fallback) return null;
  if (!fallback.hasAttribute('tabindex')) fallback.setAttribute('tabindex', '-1');
  fallback.focus();
  return fallback;
}
