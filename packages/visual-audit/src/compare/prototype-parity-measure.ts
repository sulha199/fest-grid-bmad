/**
 * Browser-side measurement for the `prototype-parity` rule: one `page.evaluate` per page returns,
 * for every anchor selector, the element's box RELATIVE to the root element (frame chrome and page
 * offsets drop out) and its computed style. The comparison itself is pure (`rules/prototype-parity.ts`).
 */

import type { Page } from '@playwright/test';
import type { ParityMeasure } from '../rules/prototype-parity.js';

/** Freezes animations and transitions (a prototype's `animate-pulse` dot would otherwise measure a moving opacity). */
const FREEZE_MOTION_CSS = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

/**
 * Measures each selector inside the one element `rootSelector` matches on `page`.
 * `rootSelector` is a Playwright selector and must match exactly one element (strict). An anchor
 * selector is plain CSS, `:scope` meaning the root; it must match 0 or 1 element (`null` = none).
 */
export async function measureAnchors(
  page: Page,
  rootSelector: string,
  selectors: string[],
  properties: string[]
): Promise<Array<ParityMeasure | null>> {
  await page.addStyleTag({ content: FREEZE_MOTION_CSS });
  await page.evaluate(() => document.fonts.ready);
  return page.locator(rootSelector).evaluate(
    (root, args) => {
      const rootRect = root.getBoundingClientRect();
      return args.selectors.map((selector) => {
        let element: Element | null;
        if (selector === ':scope') {
          element = root;
        } else {
          const matches = root.querySelectorAll(selector);
          if (matches.length > 1) {
            throw new Error(`Anchor selector "${selector}" matched ${matches.length} elements inside the root; an anchor must match 0 or 1`);
          }
          element = matches[0] ?? null;
        }
        if (element === null) {
          return null;
        }
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const computed: Record<string, string> = {};
        for (const property of args.properties) {
          computed[property] = style.getPropertyValue(property);
        }
        return {
          box: { x: rect.x - rootRect.x, y: rect.y - rootRect.y, width: rect.width, height: rect.height },
          computed,
        };
      });
    },
    { selectors, properties }
  );
}
