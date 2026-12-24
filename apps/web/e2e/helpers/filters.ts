import type { Page } from '@playwright/test';

/**
 * Opens the filter drawer of the Discovery header (neobrutalist header, owner prototype 2026-12-20): the search box,
 * the time toggle, the location button and the Category and Type accordions (and the Filter with AI button) sit behind the yellow "Show filters"
 * bar (found by test id, so it works in every locale) and are hidden until it is open. Safe to call when the drawer is already open.
 */
export async function openFilterDrawer(page: Page): Promise<void> {
  // Visible only (FIND-261224-tm2): while the server-streamed page is being swapped in, a second, hidden copy of the header is in the DOM for a
  // moment, and a locator that also matches it fails in strict mode.
  const bar = page.getByTestId('filter-drawer-toggle').filter({ visible: true });
  await bar.waitFor({ state: 'visible' });
  if ((await bar.getAttribute('aria-expanded')) !== 'true') {
    await bar.click();
  }
}
