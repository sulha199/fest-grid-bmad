import { test, expect } from '@playwright/test';

/**
 * Story 12.5b -- the app shell's bottom-bar slot, on the fixture page (`/en/test-bottom-bar`, served only with `E2E_FAKE_AUTH=1`).
 * The fixture claims the slot with a bar of three native buttons and has a button that releases it.
 */
test.skip(process.env.E2E_FAKE_AUTH !== '1', 'The fixture route is served only with E2E_FAKE_AUTH=1.');

const ROUTE = '/en/test-bottom-bar';
const tabBar = '[data-tab-bar]';

test.describe('phone (below md)', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('the tab bar is absent, the bar sits at the bottom edge and Tab never reaches a tab-bar link', async ({ page }) => {
    await page.goto(ROUTE);
    const bar = page.getByTestId('fixture-bar');
    await expect(bar).toBeVisible();
    await expect(page.locator(tabBar)).toHaveCount(0);
    const box = (await bar.boundingBox())!;
    expect(Math.abs(box.y + box.height - 700)).toBeLessThanOrEqual(1);
    // Nothing inside the shell's nav is reachable by keyboard: the tab bar is not rendered and the rail is hidden below md.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const inNav = await page.evaluate(() => !!document.activeElement?.closest('nav[aria-label="Main"]'));
      expect(inNav).toBe(false);
    }
  });

  test('no Main landmark is in the accessibility tree while claimed, and the scroll padding equals the bar height (AC 6, 7)', async ({ page }) => {
    await page.goto(ROUTE);
    const bar = page.getByTestId('fixture-bar');
    await expect(bar).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    const barHeight = (await bar.boundingBox())!.height;
    const padding = await page.evaluate(() => parseFloat(document.documentElement.style.scrollPaddingBottom));
    expect(Math.abs(padding - barHeight)).toBeLessThanOrEqual(1);
    await page.getByTestId('release-slot').click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.scrollPaddingBottom)).toBe('');
  });

  test('the last content row is reachable by scrolling and a focused control is not under the bar', async ({ page }) => {
    await page.goto(ROUTE);
    const bar = page.getByTestId('fixture-bar');
    await expect(bar).toBeVisible();
    await page.getByTestId('last-row').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const row = (await page.getByTestId('last-row').boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(barBox.y + 1);
    await page.getByTestId('last-control').focus();
    const ctl = (await page.getByTestId('last-control').boundingBox())!;
    expect(ctl.y + ctl.height).toBeLessThanOrEqual(barBox.y + 1);
  });

  test('the tab bar returns after the page releases the slot, and the slot claims again', async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId('fixture-bar')).toBeVisible();
    await page.getByTestId('release-slot').click();
    await expect(page.getByTestId('fixture-bar')).toHaveCount(0);
    await expect(page.locator(tabBar)).toBeVisible();
    await page.getByTestId('claim-slot').click();
    await expect(page.getByTestId('fixture-bar')).toBeVisible();
    await expect(page.locator(tabBar)).toHaveCount(0);
  });
});

for (const width of [768, 1023]) {
  test.describe(`${width}px (rail, below lg)`, () => {
    test.use({ viewport: { width, height: 800 } });
    test('the bar is offset by the rail', async ({ page }) => {
      await page.goto(ROUTE);
      const bar = (await page.getByTestId('fixture-bar').boundingBox())!;
      const rail = (await page.locator('nav > div.fixed.inset-y-0').boundingBox())!;
      expect(bar.x).toBeGreaterThanOrEqual(rail.x + rail.width - 1);
    });
  });
}

test.describe('lg and up', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('the filler is hidden and the slot reserves no height', async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId('fixture-bar')).toBeHidden();
    const h = await page.locator('[data-bottom-bar-slot]').evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBe(0);
  });
});
