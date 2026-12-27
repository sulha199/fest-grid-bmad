import { test, expect, type Page } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.9 (AC 17, 18, 22): scrolling the default Discovery list never shows an error for the next batch, and the page asks for it
// at most twice. Skipped without the auth storage state, like the other Epic 15 specs (so it has NOT run in the pipeline: see the story's
// Completion Notes). Whether a batch is answered depends on the server switch and the budget, so the flow asserts only what holds in every
// case: the call is made (the feature is alive), it is made at most twice, and nothing the user sees is an error.
const isBatch = (body: string | null) => (body ?? '').includes('nextDiscoveryBatch');
const isGraphql = (url: string) => url.includes('/api/graphql');

/** Scrolls to the bottom until `done()` or the attempts run out; each step waits for the page to grow or the network to go quiet, no fixed sleep. */
async function scrollDown(page: Page, done: () => boolean, attempts = 15) {
  for (let i = 0; i < attempts && !done(); i += 1) {
    const before = await page.locator('article').count();
    await page.mouse.wheel(0, 4000);
    await Promise.race([
      page.waitForFunction((n) => document.querySelectorAll('article').length > n, before, { timeout: 3000 }).catch(() => undefined),
      page.waitForLoadState('networkidle').catch(() => undefined),
    ]);
  }
}

test.describe('Discovery next batch', () => {
  test('authenticated: scrolling on asks for the next batch (once or twice), keeps the list and shows no error', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    const batchRequests: string[] = [];
    page.on('request', (request) => {
      if (isGraphql(request.url()) && isBatch(request.postData())) batchRequests.push(request.postData() ?? '');
    });
    const firstBatchResponse = page.waitForResponse((response) => isGraphql(response.url()) && isBatch(response.request().postData()), { timeout: 60000 });

    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await scrollDown(page, () => batchRequests.length > 0);
    // The feature is alive: at least one call was made for the default list, and it was answered (any answer: a refusal is not an error here).
    await firstBatchResponse;
    expect(batchRequests.length).toBeGreaterThanOrEqual(1);
    await scrollDown(page, () => false, 6);
    await expect(page.locator('article').first()).toBeVisible();
    // Sonner toasts are `role=status`; the Next.js route announcer is `role=alert` with an id, so it is left out. No other alert may show.
    await expect(page.locator('[role="alert"]:not(next-route-announcer):not(#__next-route-announcer__)')).toHaveCount(0);
    await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
    expect(batchRequests.length).toBeLessThanOrEqual(2);
    expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  test('a search list never asks for a batch', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    let asked = 0;
    page.on('request', (request) => {
      if (isGraphql(request.url()) && isBatch(request.postData())) asked += 1;
    });
    await page.goto('/en?q=music');
    // Either cards or the empty state (exactly one match: `.first()` keeps strict mode quiet when the text appears twice).
    await expect(page.locator('article').first().or(page.getByText(/no events/i).first())).toBeVisible({ timeout: 15000 });
    await scrollDown(page, () => false, 3);
    await page.waitForLoadState('networkidle');
    expect(asked).toBe(0);
  });
});
