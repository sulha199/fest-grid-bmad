import type { Page } from '@playwright/test';

/**
 * The signed-in profile button of the navigation: the bottom tab bar's on a phone, the sidebar's on a desktop. It exists only once the
 * session has loaded, so acting on it waits for that. The sidebar's fold button also has `aria-expanded` and is there from the server
 * render, so it has to be excluded: without that a test clicks it instead while the session is still loading.
 */
export const profileMenuTrigger = (page: Page) =>
  page.locator('nav[aria-label="Main"] button[aria-expanded]:not([data-testid="sidebar-toggle"]):visible');
