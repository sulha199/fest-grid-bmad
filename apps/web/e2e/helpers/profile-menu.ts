import type { Page } from '@playwright/test';

/**
 * The signed-in profile button of the navigation: the bottom tab bar's on a phone, the sidebar's on a desktop. It exists only once the
 * session has loaded, so acting on it waits for that. It is found by its own test id: the sidebar's fold button and the signed-out
 * "Menu" button also have `aria-expanded` and are there from the server render.
 */
export const profileMenuTrigger = (page: Page) =>
  page.locator('nav[aria-label="Main"] [data-testid="account-menu-trigger"]:visible');
