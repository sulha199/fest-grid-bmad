import type { Locator, Page } from '@playwright/test';

/**
 * Numbers measured on the owner's prototypes by `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/check-motion.mjs`
 * (hover and scroll, which a screenshot cannot show). The real app has to move the same way.
 */
export const PROTOTYPE_MOTION = {
  cardHover: { translate: [-2, -2], shadowOffset: 6, imageScale: 1.05 },
  cardIdleShadowOffset: 4,
  headerShiftWhileScrollingDown: -28,
} as const;

/**
 * Answers every external image request with a local 1x1 PNG. The seed points card images at real CDN URLs that expire, and a
 * card drops its `<img>` when the request fails, so without this the image can vanish while a test is measuring it.
 */
export async function stubExternalImages(page: Page): Promise<void> {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => (route.request().resourceType() === 'image' ? route.fulfill({ contentType: 'image/png', body: png }) : route.fallback()),
  );
}

const matrix = (transform: string): number[] =>
  transform === 'none' ? [1, 0, 0, 1, 0, 0] : transform.replace(/matrix\((.*)\)/, '$1').split(',').map(Number);

/** The element's computed translateY in px (0 when it has no transform). */
export async function shiftY(locator: Locator): Promise<number> {
  return Math.round(matrix(await locator.evaluate((el) => getComputedStyle(el).transform))[5]);
}

/** Computed translate, horizontal scale and first shadow offset (px) of an element. */
export async function motionState(locator: Locator): Promise<{ translate: number[]; scale: number; shadowOffset: number }> {
  const { transform, shadow } = await locator.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { transform: cs.transform, shadow: cs.boxShadow };
  });
  const m = matrix(transform);
  // Tailwind composes `box-shadow` from several layers (empty ring layers first): the hard shadow is the largest x offset.
  const offsets = Array.from(shadow.replace(/rgba?\([^)]*\)/g, '').matchAll(/(\d+)px (\d+)px/g), (x) => Number(x[1]));
  return { translate: [Math.round(m[4]), Math.round(m[5])], scale: Number(m[0].toFixed(2)), shadowOffset: Math.max(0, ...offsets) };
}

/**
 * Real wheel scrolling for about `steps * gapMs` ms (scroll events keep arriving, as for a person). Returns the deepest
 * translateY of `watch` seen while scrolling, so a smooth-scroll event without movement cannot hide the shift.
 */
export async function scrollWhileWatching(page: Page, watch: Locator, dy: number, steps = 24, gapMs = 25): Promise<number> {
  let deepest = 0;
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(gapMs);
    deepest = Math.min(deepest, await shiftY(watch));
  }
  return deepest;
}
