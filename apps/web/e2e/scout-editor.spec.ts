import { test, expect } from '@playwright/test';
import { mockScoutApi, SCOUT_EDITOR_ROUTE } from './helpers/scout-editor';

/**
 * Story 16.8 (AC 22): the Scout filter editor on its fixture page (`/en/test-scout-editor`, served only with `E2E_FAKE_AUTH=1`), with the GraphQL
 * operations answered by `mockScoutApi` as `moderator-link-blocks.spec.ts` does. Signed in as the plain user (the lists need a session).
 * Fictional data only; no write reaches the server.
 */
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;

test.describe('Scout filter editor (fixture page)', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in flows.');
  if (userState) test.use({ storageState: userState });

  test('creates a filter', async ({ page }) => {
    const calls = await mockScoutApi(page);
    await page.goto(SCOUT_EDITOR_ROUTE);
    await page.getByTestId('open-new-filter').click();
    const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Keyword').fill('Fictional Parade');
    await sheet.getByRole('button', { name: 'Save filter' }).click();
    await expect(sheet).toBeHidden();
    expect(calls.writes.map((w) => w.operation)).toEqual(['createScoutFilter']);
    expect((calls.writes[0].variables.input as { keyword: string }).keyword).toBe('Fictional Parade');
  });

  test('the footer stays visible after the body is scrolled to its end (AC 22)', async ({ page }) => {
    await mockScoutApi(page);
    await page.goto(SCOUT_EDITOR_ROUTE);
    await page.getByTestId('open-new-filter').click();
    const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
    await expect(sheet).toBeVisible();
    const save = sheet.getByRole('button', { name: 'Save filter' });
    await expect(save).toBeInViewport();
    const scrolled = await sheet.evaluate((node) => {
      const body = node.querySelector<HTMLElement>('[data-sheet-footer]')?.previousElementSibling as HTMLElement | null; // the scrolling body is the footer's sibling
      if (!body) return false;
      const scrollable = body.scrollHeight > body.clientHeight + 1;
      body.scrollTop = body.scrollHeight;
      return scrollable;
    });
    expect(scrolled).toBe(true);
    await expect(save).toBeInViewport();
    await expect(sheet.getByRole('group', { name: 'Category' }).getByRole('button').last()).toBeInViewport(); // the last chip is reachable by scrolling
  });

  test('edits a filter', async ({ page }) => {
    const calls = await mockScoutApi(page);
    await page.goto(SCOUT_EDITOR_ROUTE);
    await expect(page.getByTestId('open-filter-1')).toBeEnabled();
    await page.getByTestId('open-filter-1').click();
    const sheet = page.getByRole('dialog', { name: 'Filter 1' });
    const keyword = sheet.getByLabel('Keyword');
    await expect(keyword).toHaveValue('Fictional Jazz');
    await keyword.fill('Fictional Jazz Night');
    await sheet.getByRole('button', { name: 'Save filter' }).click();
    await expect(sheet).toBeHidden();
    expect(calls.writes.map((w) => w.operation)).toEqual(['updateScoutFilter']);
    await expect(page.getByTestId('open-filter-1')).toBeFocused();
  });

  test('deletes a filter and brings it back with Undo', async ({ page }) => {
    const calls = await mockScoutApi(page);
    await page.goto(SCOUT_EDITOR_ROUTE);
    await expect(page.getByTestId('open-filter-2')).toBeEnabled();
    await page.getByTestId('open-filter-2').click();
    const sheet = page.getByRole('dialog', { name: 'Filter 2' });
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Filter 2 deleted')).toBeVisible();
    // The row the sheet was opened from is disabled with its filter: focus must not fall to body.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => calls.writes.map((w) => w.variables.action)).toEqual(['DELETE', 'RESTORE']);
  });

  test('the cap popup opens and focus goes back to the opener when it closes', async ({ page }) => {
    const calls = await mockScoutApi(page, { capOnCreate: true });
    await page.goto(SCOUT_EDITOR_ROUTE);
    const opener = page.getByTestId('open-new-filter');
    await opener.click();
    const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
    await sheet.getByLabel('Keyword').fill('Fictional Fair');
    await sheet.getByRole('button', { name: 'Save filter' }).click();
    await expect(sheet).toBeHidden();
    const popup = page.getByRole('dialog', { name: 'More saved filters are coming soon' });
    await expect(popup).toBeVisible();
    // Focus is inside the popup once it is open: the sheet's close timeout must not pull it back to the opener.
    await expect.poll(() => popup.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.waitForTimeout(300);
    expect(await popup.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    expect(calls.writes.map((w) => w.operation)).toEqual(['createScoutFilter']);
    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });
});
