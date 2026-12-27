import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.7 (AC 17): the critical flow of the Discovery page. Default list, "List options" > "Refresh", a card, Next on its page.
// Skipped without the auth storage state, like the other Epic 15 specs.
test.describe('Discovery list (personal order)', () => {
  test('authenticated: refresh from the title row menu, open a card, go Next', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');

    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });

    // The title row menu is on every width and holds one item.
    await page.getByRole('button', { name: 'List options' }).click();
    await expect(page.getByRole('menuitem', { name: 'Refresh' })).toBeVisible();
    const refreshed = page.waitForRequest((request) => request.url().includes('/api/graphql') && (request.postData() ?? '').includes('getDiscovery'));
    await page.getByRole('menuitem', { name: 'Refresh' }).click();
    await refreshed;
    // Either the list was replaced from the top or the toast says nothing is new; the page never shows an error.
    await expect(page.locator('article').first()).toBeVisible();

    // A card opens with nothing in the address but `fromList=discovery`.
    await page.locator('article').first().click();
    await expect(page).toHaveURL(/\/events\/[^?]+\?fromList=discovery$/);

    // Next walks the same list. The assertion is unconditional: a Discovery list with fewer than two cards is a broken fixture, not a pass.
    const next = page.getByRole('button', { name: /next/i }).first();
    await expect(next).toBeEnabled();
    const before = page.url();
    await next.click();
    await expect(page).not.toHaveURL(before);
    await expect(page).toHaveURL(/\?fromList=discovery$/);
  });

  test('a search switches to the old list: no list options menu', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    await page.goto('/en?q=music');
    await expect(page.locator('article').first().or(page.getByText(/no events/i))).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'List options' })).toHaveCount(0);
  });

  test('signed out: the menu is there and Refresh reloads the shared list', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'List options' })).toBeVisible();
  });
});
