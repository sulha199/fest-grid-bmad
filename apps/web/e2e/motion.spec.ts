import { test, expect, type Page } from '@playwright/test';
import { PROTOTYPE_MOTION, motionState, scrollWhileWatching, shiftY, stubExternalImages } from './helpers/motion';

// Hover and scroll motion of the neobrutalist grid and header (owner prototype 2026-12-20), measured with a real pointer and wheel,
// because a screenshot cannot show it. The reference numbers come from the prototype itself (helpers/motion.ts).
test.describe('Discovery motion (phone)', () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test.beforeEach(({ page }) => stubExternalImages(page));
  // Not simply the first card: a seeded event can have no image at all, and which one leads the grid depends on the earlier specs.
  const cardWithImage = (page: Page) => page.locator('article').filter({ has: page.locator('img') }).first();

  test('a card lifts, its shadow grows and its image zooms on hover', async ({ page }) => {
    await page.goto('/en');
    const card = cardWithImage(page);
    await expect(card).toBeVisible({ timeout: 15000 });
    const image = card.locator('img').first();
    await expect(image).toBeVisible();

    const idle = await motionState(card);
    expect(idle.translate).toEqual([0, 0]);
    expect(idle.shadowOffset).toBe(PROTOTYPE_MOTION.cardIdleShadowOffset);

    await card.hover();
    await page.waitForTimeout(450); // transitions are 150-300 ms
    const hovered = await motionState(card);
    expect(hovered.translate).toEqual(PROTOTYPE_MOTION.cardHover.translate);
    expect(hovered.shadowOffset).toBe(PROTOTYPE_MOTION.cardHover.shadowOffset);
    expect((await motionState(image)).scale).toBe(PROTOTYPE_MOTION.cardHover.imageScale);
  });

  test('the header shifts up while scrolling down and settles when scrolling stops or turns upward', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    const header = page.getByTestId('discovery-header');
    expect(await shiftY(header)).toBe(0);
    await page.mouse.move(200, 500);

    expect(await scrollWhileWatching(page, header, 25)).toBe(PROTOTYPE_MOTION.headerShiftWhileScrollingDown);
    await page.waitForTimeout(700); // 180 ms stop timer + 300 ms transition
    expect(await shiftY(header)).toBe(0);

    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(700);
    expect(await scrollWhileWatching(page, header, -30, 10)).toBe(0);
  });

  test('the header does not shift while the filter drawer is open', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await page.getByTestId('filter-drawer-toggle').click();
    await page.mouse.move(200, 700);
    const header = page.getByTestId('discovery-header');
    expect(await scrollWhileWatching(page, header, 25, 12)).toBe(0);
  });

  test('prefers-reduced-motion: no card lift, no image zoom, no header shift', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en');
    const card = cardWithImage(page);
    await expect(card).toBeVisible({ timeout: 15000 });
    await card.hover();
    await page.waitForTimeout(450);
    expect((await motionState(card)).translate).toEqual([0, 0]);
    expect((await motionState(card.locator('img').first())).scale).toBe(1);

    await page.mouse.move(200, 500);
    expect(await scrollWhileWatching(page, page.getByTestId('discovery-header'), 25)).toBe(0);
  });
});
