import { test, expect } from '@playwright/test';
import { mockChangingScoutList, mockScoutPageApi } from './helpers/scout-page';

/**
 * Story 16.10 (AC 21): the critical flow of the Scout page, signed in as the plain user (`E2E_FAKE_AUTH=1` or
 * `E2E_AUTH_USER_STORAGE_STATE`, as `scout-editor.spec.ts`): create a filter, see its event, open it, go back. The Scout operations are
 * answered here with made-up data (fictional names; nothing reaches the server for them), as `scout-editor.spec.ts` does.
 */
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;

test.describe('Scout page', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in flow.');
  if (userState) test.use({ storageState: userState });

  test('create a filter, see its event, open it, go back', async ({ page }) => {
    await mockScoutPageApi(page);
    await page.goto('/en/scout');
    await expect(page.getByRole('heading', { level: 1, name: 'Scout' })).toBeVisible({ timeout: 15000 });

    // No filter yet: the empty state, one button.
    await page.getByRole('button', { name: 'Add your first filter' }).click();
    const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Keyword').fill('Fictional Parade');
    await sheet.getByRole('button', { name: 'Save filter' }).click();
    await expect(sheet).toBeHidden();

    // The filter row and its event, under a day heading.
    await expect(page.getByRole('button', { name: /^Edit filter 1/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: /2099/ })).toBeVisible();
    const eventCard = page.getByText('Fictional Parade', { exact: true }).first();
    await expect(eventCard).toBeVisible();

    // Opening it: the address ends in `?fromList=scout` and holds no id, filter or place.
    await eventCard.click();
    await expect(page).toHaveURL(/\/events\/fictional-parade\?fromList=scout$/);

    // Back: the Scout page, and the list is there.
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/scout$/);
    await expect(page.getByText('Fictional Parade', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Edit filter 1/ })).toBeVisible();
  });

  // AC 21: the list is replaced behind the page. Only a real layout shows whether the card stays: jsdom gives every box a made-up position.
  for (const viewport of [
    { name: 'desktop', width: 1280, height: 720 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    test(`the card on screen stays put when the list changes while away (${viewport.name})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const list = await mockChangingScoutList(page);
      await page.goto('/en/scout');
      const cards = page.getByTestId('scout-list').locator('[data-event-id]');
      await expect(cards).toHaveCount(12, { timeout: 15000 });

      await page.locator('[data-event-id="made-up-list-6"]').evaluate((element) => element.scrollIntoView());
      await page.waitForTimeout(1000); // the masonry grid places its cards
      const kept = await cards.evaluateAll((all) => {
        const first = all.find((element) => element.getBoundingClientRect().bottom > 0) as HTMLElement;
        return { id: first.dataset.eventId, top: first.getBoundingClientRect().top };
      });
      const topNow = () => page.locator(`[data-event-id="${kept.id}"]`).evaluate((element) => element.getBoundingClientRect().top);
      const scrolledBefore = await page.evaluate(() => window.scrollY);
      expect(scrolledBefore).toBeGreaterThan(0);

      /** Back after more than a minute: the page's clock moves on, then the tab says it is visible. */
      const comeBack = () =>
        page.evaluate(() => {
          const now = Date.now.bind(Date);
          Date.now = () => now() + 61_000;
          document.dispatchEvent(new Event('visibilitychange'));
        });
      /** Past the hold, so a late move by the grid would be seen. */
      const settle = () => page.waitForTimeout(1500);

      list.addEventOnTop();
      await comeBack();
      await expect(cards).toHaveCount(13);
      await settle();
      expect(Math.abs((await topNow()) - kept.top)).toBeLessThan(2);
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolledBefore);

      list.removeItAgain();
      await comeBack();
      await expect(cards).toHaveCount(12);
      await settle();
      expect(Math.abs((await topNow()) - kept.top)).toBeLessThan(2);
    });
  }
});
