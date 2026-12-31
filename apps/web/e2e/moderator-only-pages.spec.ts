import { test, expect } from '@playwright/test';
import { profileMenuTrigger } from './helpers/profile-menu';

/**
 * Account Settings, manual post selection, the onboarding wizard and the Feed (Story 16.12) are for moderators only (owner, 2026-12-25). The API side is
 * covered by `apps/backend/src/schema/moderator-only-follow-and-keys.test.ts`; this proves the pages and the menu in a real browser.
 * Signed-in specs need `E2E_FAKE_AUTH=1` on a local stack (or saved storage states) and skip without one.
 */
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;
const moderatorState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;

const GATED_PATHS = ['/en/settings/account', '/en/posts/select', '/en/wizard/onboarding/api-key', '/en/feed'];

test.describe('moderator-only pages, ordinary user', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in redirect flows.');
  if (userState) test.use({ storageState: userState });

  for (const path of GATED_PATHS) {
    test(`${path} sends a signed-in user home`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/en\/?$/, { timeout: 30_000 });
    });
  }

  test('the profile menu has neither Account Settings nor manual post selection', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/en');
    await profileMenuTrigger(page).click();
    const menu = page.getByTestId('user-menu');
    await expect(menu.getByRole('link', { name: /^Jobs/ })).toBeVisible();
    await expect(menu.locator('a[href$="/settings/account"]')).toHaveCount(0);
    await expect(menu.locator('a[href$="/posts/select"]')).toHaveCount(0);
    // Story 16.12: the Feed is a moderator entry of this menu.
    await expect(menu.locator('a[href$="/feed"]')).toHaveCount(0);
  });
});

test.describe('moderator-only pages, moderator', () => {
  test.skip(!moderatorState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_MODERATOR_STORAGE_STATE) to run moderator flows.');
  if (moderatorState) test.use({ storageState: moderatorState });

  for (const path of GATED_PATHS) {
    test(`${path} opens for a moderator`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    });
  }

  test('the profile menu has both entries', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/en');
    await profileMenuTrigger(page).click();
    const menu = page.getByTestId('user-menu');
    await expect(menu.locator('a[href$="/settings/account"]')).toBeVisible();
    await expect(menu.locator('a[href$="/posts/select"]')).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Feed Moderator' })).toHaveAttribute('href', /\/feed$/);
  });
});
