import { test, expect } from '@playwright/test';
import { openFilterDrawer } from './helpers/filters';

// Story 18.2 (AC 6, 7, 13): the five time choices of the list header and `?temporal=`.
const temporal = (page: { url(): string }) => new URL(page.url()).searchParams.get('temporal');

test.describe('time choices', () => {
  test('Tomorrow and Weekend write ?temporal= and Any removes it', async ({ page }) => {
    await page.goto('/en');
    await page.waitForLoadState('networkidle');
    await openFilterDrawer(page);
    await page.getByRole('radio', { name: 'Tomorrow', exact: true }).click();
    await expect.poll(() => temporal(page)).toBe('TOMORROW');
    await page.getByRole('radio', { name: 'Weekend', exact: true }).click();
    await expect.poll(() => temporal(page)).toBe('WEEKEND');
    await page.getByRole('radio', { name: 'Any', exact: true }).click();
    await expect.poll(() => temporal(page)).toBeNull();
  });

  test('Date reveals a native date input (not focused), and a picked day is written to the URL', async ({ page }) => {
    await page.goto('/en');
    await page.waitForLoadState('networkidle');
    await openFilterDrawer(page);
    await page.getByRole('radio', { name: 'Date', exact: true }).click();
    const input = page.getByLabel('Pick a date');
    await expect(input).toBeVisible();
    await expect(input).not.toBeFocused();
    await expect(input).toHaveAttribute('min', /^\d{4}-\d{2}-\d{2}$/);
    await input.fill('2099-03-05');
    await expect.poll(() => temporal(page)).toBe('2099-03-05');
    await expect(page.getByRole('radio', { name: /^Date: / })).toHaveAttribute('aria-checked', 'true');
  });

  for (const bad of ['NEXT_7_DAYS', 'UPCOMING', '2027-02-30', '2001-01-01', 'garbage']) {
    test(`?temporal=${bad} opens as Any and the key is dropped`, async ({ page }) => {
      await page.goto(`/en?temporal=${bad}`);
      await expect.poll(() => temporal(page)).toBeNull();
      await openFilterDrawer(page);
      await expect(page.getByRole('radio', { name: 'Any', exact: true })).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('radio', { name: 'Next 7 days' })).toHaveCount(0);
    });
  }

  test('a valid ?temporal= is kept and its choice is checked', async ({ page }) => {
    await page.goto('/en?temporal=WEEKEND');
    await openFilterDrawer(page);
    await expect(page.getByRole('radio', { name: 'Weekend', exact: true })).toHaveAttribute('aria-checked', 'true');
    expect(temporal(page)).toBe('WEEKEND');
  });

  test('on a 320 px screen the chips scroll inside their box and the page does not scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/en');
    await page.waitForLoadState('networkidle');
    await openFilterDrawer(page);
    await page.getByRole('radio', { name: 'Date', exact: true }).focus();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
