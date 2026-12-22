import { test, expect } from '@playwright/test';

import { openFilterDrawer } from './helpers/filters';
test.describe('Filter Hub', () => {
  test('should allow selecting type and category, update URL, and clear filters', async ({ page }) => {
    // Navigate to the main page
    await page.goto('/en');

    // Wait for the page to load
    await expect(page.getByRole('heading', { level: 1, name: 'Discover Events' })).toBeVisible();

    await openFilterDrawer(page);
    // Open the Type accordion and choose Festival.
    await page.getByRole('button', { name: 'Type', exact: true }).click();
    const festivalButton = page.getByRole('button', { name: 'Festival', exact: true });
    await expect(festivalButton).toBeVisible();
    await festivalButton.click();

    // Verify URL updated with types=FESTIVAL
    await expect(page).toHaveURL(/types=FESTIVAL/);

    // Open the Category accordion (it closes the Type one) and choose Music.
    await page.getByRole('button', { name: 'Category', exact: true }).click();
    const musicButton = page.getByRole('button', { name: 'Music', exact: true });
    await expect(musicButton).toBeVisible();
    await musicButton.click();

    // Verify URL updated with categories=MUSIC
    await expect(page).toHaveURL(/categories=MUSIC/);

    // Verify grid is updated (we might not have data matching exactly, but we verify it's interactive)
    // Wait for network idle to ensure query finished
    await page.waitForLoadState('networkidle');

    const clearButton = page.getByRole('main').getByRole('button', { name: 'Reset', exact: true });
    await expect(clearButton).toBeVisible();
    await clearButton.click();

    // Verify URL is cleared
    await expect(page).not.toHaveURL(/types=/);
    await expect(page).not.toHaveURL(/categories=/);
  });

  test('switching the column toggle pops a toast with the new mode, and it goes away on its own', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1, name: 'Discover Events' })).toBeVisible();
    await page.getByRole('button', { name: 'Switch to wide columns', exact: true }).click();
    const toast = page.getByTestId('grid-columns-toast');
    await expect(toast).toHaveText('Wide columns');
    await expect(toast).toBeHidden({ timeout: 6000 });
  });

  test('the location button is there for a signed-out visitor: it opens the sign-in prompt, not the location popup, and Escape gives focus back', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1, name: 'Discover Events' })).toBeVisible();
    await openFilterDrawer(page);
    const trigger = page.getByTestId('location-filter-trigger');
    await expect(trigger).toBeVisible();
    await trigger.click();
    const prompt = page.getByTestId('login-prompt');
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByTestId('location-filter-dialog')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(prompt).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page.getByTestId('location-filter-dialog')).toHaveCount(0);
  });
});
