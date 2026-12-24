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
    // Nothing inside the shell's nav is reachable by keyboard: the tab bar is not rendered and the sidebar is hidden below lg.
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
  test.describe(`${width}px (tablet: no sidebar below lg)`, () => {
    test.use({ viewport: { width, height: 800 } });
    test('the bar spans the whole width, because the sidebar starts at lg (owner 2026-12-23)', async ({ page }) => {
      await page.goto(ROUTE);
      await expect(page.locator('nav > div.fixed.inset-y-0')).toBeHidden();
      const bar = (await page.getByTestId('fixture-bar').boundingBox())!;
      expect(bar.x).toBeLessThanOrEqual(1);
      expect(bar.x + bar.width).toBeGreaterThanOrEqual(width - 1);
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

// Story 12.5 layout fix L3 (written, not yet run in a browser): the slot holds the LIVE bar (one 70 px row since 2026-12-21: status left, call to action right; border-box, 2 px border included) on the
// seeded live event, below lg, at the phone and tablet widths. The file-level skip above applies to these too.
const LIVE_ROUTE = '/en/events/ongoing-culture-fest-2026-2027-fixed';
/**
 * Scrolls to the end and repeats until the document height has stopped changing. The event page's related-events section is lazy: it
 * is an empty sentinel until the first scroll brings it near the viewport, then a skeleton (two compact cards, about 132 px) and then
 * the cards. A single `scrollTo` therefore ends 132 px short of the real end and the last row reads as covered by the bar (CI
 * 2026-12-17: gap -132 at 390 px); the page itself is fine, because the slot is in flow after `<main>` and the visitor scrolls on.
 */
async function scrollToSettledEnd(page: import('@playwright/test').Page): Promise<void> {
  let previous = -1;
  let stable = 0;
  for (let i = 0; i < 50 && stable < 3; i++) {
    const height = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return document.documentElement.scrollHeight;
    });
    stable = height === previous ? stable + 1 : 0;
    previous = height;
    await page.waitForTimeout(300);
  }
  expect(stable, 'the page height must settle (related events loaded)').toBeGreaterThanOrEqual(3);
}

const liveBar = (page: import('@playwright/test').Page) => page.locator('[data-bottom-bar-slot]').getByRole('region', { name: 'Event actions' });

// Owner 2026-12-23: below 375 px the status is two lines on its own row above the buttons (110 px), otherwise one 70 px row.
for (const width of [320, 390]) {
  const barHeight = width < 375 ? 110 : 70;
  test.describe(`LIVE bar in the slot at ${width}px (phone)`, () => {
    test.use({ viewport: { width, height: 700 } });

    test(`the slot is as tall as the ${barHeight} px bar, the scroll padding equals it, the tab bar is absent, and the last row clears it`, async ({ page }) => {
      await page.goto(LIVE_ROUTE);
      const bar = liveBar(page);
      await expect(bar).toBeVisible();
      await expect(bar.getByText(/Happening now/)).toBeVisible();
      const barBox = (await bar.boundingBox())!;
      expect(barBox.height, `LIVE bar: ${barHeight} px (border-box) + inset (0 here)`).toBeCloseTo(barHeight, 0);
      expect(Math.abs(barBox.y + barBox.height - 700)).toBeLessThanOrEqual(1);
      await expect(page.locator(tabBar)).toHaveCount(0);
      const padding = await page.evaluate(() => parseFloat(document.documentElement.style.scrollPaddingBottom));
      expect(Math.abs(padding - barBox.height)).toBeLessThanOrEqual(1);
      await scrollToSettledEnd(page);
      const gap = await page.evaluate(() => {
        const slot = document.querySelector('[data-bottom-bar-slot]') as HTMLElement;
        const main = document.querySelector('main') as HTMLElement;
        const last = main.querySelector('article')?.lastElementChild ?? main.lastElementChild;
        return slot.getBoundingClientRect().top - last!.getBoundingClientRect().bottom;
      });
      expect(gap, 'the bar must not cover the last content row').toBeGreaterThanOrEqual(-1);
    });
  });
}

for (const width of [768, 1023]) {
  test.describe(`LIVE bar in the slot at ${width}px (tablet: no sidebar below lg)`, () => {
    test.use({ viewport: { width, height: 800 } });
    test('the 70 px bar spans the whole width and clears the last content row', async ({ page }) => {
      await page.goto(LIVE_ROUTE);
      const bar = liveBar(page);
      await expect(bar).toBeVisible();
      const barBox = (await bar.boundingBox())!;
      expect(barBox.height).toBeCloseTo(70, 0);
      await expect(page.locator('nav > div.fixed.inset-y-0')).toBeHidden();
      expect(barBox.x).toBeLessThanOrEqual(1);
      await scrollToSettledEnd(page);
      const gap = await page.evaluate(() => {
        const slot = document.querySelector('[data-bottom-bar-slot]') as HTMLElement;
        const main = document.querySelector('main') as HTMLElement;
        const last = main.querySelector('article')?.lastElementChild ?? main.lastElementChild;
        return slot.getBoundingClientRect().top - last!.getBoundingClientRect().bottom;
      });
      expect(gap, 'the bar must not cover the last content row').toBeGreaterThanOrEqual(-1);
    });
  });
}
