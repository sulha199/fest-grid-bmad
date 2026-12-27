import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.9 (AC 17, 18, 22): scrolling the default Discovery list never shows an error for the next batch, and the page asks for it
// at most twice. Skipped without the auth storage state, like the other Epic 15 specs. Whether a batch is answered depends on the server
// switch and the budget, so the flow asserts only what holds in every case.
test.describe('Discovery next batch', () => {
  test('authenticated: scrolling on keeps the list, asks at most twice and leaves no id in the address', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    const batchRequests: string[] = [];
    page.on('request', (request) => {
      const body = request.postData() ?? '';
      if (request.url().includes('/api/graphql') && body.includes('nextDiscoveryBatch')) batchRequests.push(body);
    });

    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    for (let i = 0; i < 12; i += 1) {
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(400);
    }
    await expect(page.locator('article').first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(batchRequests.length).toBeLessThanOrEqual(2);
    expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  test('a search list never asks for a batch', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().includes('/api/graphql') && (request.postData() ?? '').includes('nextDiscoveryBatch')) asked += 1;
    });
    await page.goto('/en?q=music');
    await expect(page.locator('article').first().or(page.getByText(/no events/i))).toBeVisible({ timeout: 15000 });
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(500);
    expect(asked).toBe(0);
  });
});
