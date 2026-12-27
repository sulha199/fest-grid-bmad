import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.8 (AC 13, 14, 16): the happy path of Not interested. Three dots on a card, "Not interested", the card leaves with the Undo toast,
// "Undo" puts it back in place. Skipped without the auth storage state, like the other Epic 15 specs, and when the server switch is off
// (the control is then not drawn: nothing to test, and the control must be absent, which the last test pins).
test.describe('Discovery: Not interested', () => {
  test('authenticated: dismiss a card, see the toast, Undo brings it back in place', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');

    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    const dots = page.getByRole('button', { name: 'More actions for this event' });
    test.skip((await dots.count()) === 0, 'The personalization server switch is off: the control is not drawn.');

    const titles = async () => page.locator('article h3').allTextContents();
    const before = await titles();
    expect(before.length).toBeGreaterThan(1);

    await dots.first().click();
    const saved = page.waitForRequest((request) => request.url().includes('/api/graphql') && (request.postData() ?? '').includes('setNotInterested'));
    await page.getByRole('menuitem', { name: 'Not interested' }).click();
    await saved;

    // The card leaves at once and the toast offers Undo.
    await expect.poll(titles).not.toContain(before[0]);
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();

    await undo.click();
    // Back in place: the same order as before.
    await expect.poll(async () => (await titles()).slice(0, before.length)).toEqual(before);
  });

  test('the control is not drawn off the default list', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    await page.goto('/en?q=music');
    await expect(page.locator('article').first().or(page.getByText(/no events/i))).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'More actions for this event' })).toHaveCount(0);
  });

  test('signed out: no three dots on a card', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'More actions for this event' })).toHaveCount(0);
  });
});
