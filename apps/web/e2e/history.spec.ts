import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.3 (AC 9 to 12): the critical flow. Open an event, see it in the viewed history, clear all.
test.describe('Viewed history', () => {
  test('authenticated: open an event, see it in History, clear all', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated history flow.');

    await page.goto('/en');
    const firstCard = page.locator('article').first();
    await expect(firstCard).toBeVisible({ timeout: 15000 });
    const eventName = (await firstCard.getByRole('heading').first().textContent())?.trim();
    // An empty name would make `getByText('')` match anything: stop instead of passing for the wrong reason.
    expect(eventName, 'the first card has a name').toBeTruthy();
    if (!eventName) return;

    // Opening the detail page records level 0.
    const recorded = page.waitForRequest((request) => request.url().includes('/api/graphql') && (request.postData() ?? '').includes('recordEventView'));
    await firstCard.click();
    await recorded;

    await page.goto('/en/history');
    await expect(page.getByRole('heading', { level: 1, name: 'Viewed history' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible();
    await expect(page.getByText(eventName).first()).toBeVisible();

    // No event id appears in the address of the page or of an opened entry.
    await page.getByText(eventName).first().click();
    await expect(page).toHaveURL(/\/events\/[^?]+\?fromList=history$/);

    await page.goto('/en/history');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete all' }).click();
    await expect(page.getByText('Events you open will appear here')).toBeVisible();
  });

  test('signed out: opening an event records nothing', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');

    const recordCalls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/graphql') && (request.postData() ?? '').includes('recordEventView')) recordCalls.push(request.url());
    });
    await page.goto('/en');
    const firstCard = page.locator('article').first();
    await expect(firstCard).toBeVisible({ timeout: 15000 });
    await firstCard.click();
    // The event page has loaded when its heading is there; a call would have been sent by then (level 0 goes out on open).
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    expect(recordCalls).toEqual([]);
  });
});
