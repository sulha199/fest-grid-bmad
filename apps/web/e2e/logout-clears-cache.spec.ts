import { test, expect, type Page } from '@playwright/test';
import { profileMenuTrigger } from './helpers/profile-menu';

/**
 * Sign-out empties the browser's in-memory query cache (auth-session-provider.tsx). Fake-auth stack (`E2E_FAKE_AUTH=1`): user A is the
 * ordinary user, user B the moderator account of the same stack; fixture events only, no real data. The tab is never reloaded between
 * sign-out and the assertions (a reload would empty the cache by itself and prove nothing): the Favorites page is reached through the
 * app's own router.
 */

const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;
const otherState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;
const EVENT_CARD_TEXT = 'Ongoing Culture Fest';

const card = (page: Page) => page.locator('article', { hasText: EVENT_CARD_TEXT }).first();
const heart = (page: Page) => card(page).getByRole('button', { name: 'Toggle favorite' });

async function goClientSide(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => (window as unknown as { next: { router: { push: (p: string) => void } } }).next.router.push(to), path);
}

async function signOut(page: Page): Promise<void> {
  await profileMenuTrigger(page).click();
  await page.getByTestId('user-menu').getByRole('button', { name: 'Log Out' }).click();
}

test.describe('sign-out clears the previous user from the tab', () => {
  test.skip(!userState || !otherState, 'Set E2E_FAKE_AUTH=1 (or both storage-state variables) to run the sign-out flow.');
  if (userState) test.use({ storageState: userState });
  test.use({ viewport: { width: 1280, height: 900 } });

  test('user A favorites an event and signs out: no heart, no Favorites data, no "Session expired"; user B then sees B\'s own state', async ({
    page,
    browser,
  }) => {
    await page.goto('/en');
    await expect(card(page)).toBeVisible({ timeout: 30_000 });
    await expect(profileMenuTrigger(page)).toBeVisible({ timeout: 30_000 });

    // Start from "not favorited", then favorite it as A.
    if ((await heart(page).getAttribute('aria-pressed')) === 'true') await heart(page).click();
    await expect(heart(page)).toHaveAttribute('aria-pressed', 'false');
    await heart(page).click();
    await expect(heart(page)).toHaveAttribute('aria-pressed', 'true');

    try {
      await signOut(page);

      // The heart of the previous user is gone from the same tab, and nothing says the session "expired".
      await expect(page.getByRole('button', { name: 'Log Out' })).toHaveCount(0);
      await expect(heart(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
      await expect(page.getByText('Session expired')).toHaveCount(0);

      // Favorites, reached without a reload: the sign-in popup, and none of A's cards or heading.
      await goClientSide(page, '/en/favorites');
      await expect(page.getByTestId('login-prompt')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('heading', { level: 1, name: 'My Favorites' })).toHaveCount(0);
      await expect(page.locator('article', { hasText: EVENT_CARD_TEXT })).toHaveCount(0);
      await expect(page.getByText('Session expired')).toHaveCount(0);

      // User B, a fresh tab on the same stack: B has not favorited it, so B's heart is off while A's server-side state is untouched.
      const other = await browser.newContext({ storageState: otherState, viewport: { width: 1280, height: 900 } });
      try {
        const pageB = await other.newPage();
        await pageB.goto('/en');
        await expect(card(pageB)).toBeVisible({ timeout: 30_000 });
        await expect(profileMenuTrigger(pageB)).toBeVisible({ timeout: 30_000 });
        await expect(heart(pageB)).toHaveAttribute('aria-pressed', 'false');
      } finally {
        await other.close();
      }
    } finally {
      // Leave the fixture as found: sign A back in (stored session) and unfavorite.
      const again = await browser.newContext({ storageState: userState, viewport: { width: 1280, height: 900 } });
      try {
        const pageA = await again.newPage();
        await pageA.goto('/en');
        await expect(card(pageA)).toBeVisible({ timeout: 30_000 });
        await expect(profileMenuTrigger(pageA)).toBeVisible({ timeout: 30_000 });
        if ((await heart(pageA).getAttribute('aria-pressed')) === 'true') await heart(pageA).click();
        await expect(heart(pageA)).toHaveAttribute('aria-pressed', 'false');
      } finally {
        await again.close();
      }
    }
  });
});
