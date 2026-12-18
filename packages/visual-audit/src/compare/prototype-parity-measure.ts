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
 * Measures each target inside the one element `rootSelector` matches on `page`.
 * `rootSelector` is a Playwright selector and must match exactly one element (strict). An anchor
 * selector is plain CSS, `:scope` meaning the root; it must match 0 or 1 element (`null` = none).
 */
export interface AnchorTarget {
  selector: string;
  /** Default `'element'`; `'text'` measures the union box of the rendered text nodes. */
  measure?: 'element' | 'text';
}

export async function measureAnchors(
  page: Page,
  rootSelector: string,
  targets: AnchorTarget[],
  properties: string[]
): Promise<Array<ParityMeasure | null>> {
  await page.addStyleTag({ content: FREEZE_MOTION_CSS });
  await page.evaluate(() => document.fonts.ready);
  return page.locator(rootSelector).evaluate(
    (root, args) => {
      const rootRect = root.getBoundingClientRect();
      return args.targets.map(({ selector, measure }) => {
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
        let rect = element.getBoundingClientRect();
        if (measure === 'text') {
          // Union of the glyph boxes of every text node under the element; `sr-only` text (1px, clipped) is not visible text.
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          let left = Infinity;
          let top = Infinity;
          let right = -Infinity;
          let bottom = -Infinity;
          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            if ((node.textContent ?? '').trim() === '') continue;
            const parent = node.parentElement;
            if (parent !== null && parent.closest('.sr-only') !== null) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of Array.from(range.getClientRects())) {
              left = Math.min(left, r.left);
              top = Math.min(top, r.top);
              right = Math.max(right, r.right);
              bottom = Math.max(bottom, r.bottom);
            }
          }
          if (left === Infinity) return null;
          rect = new DOMRect(left, top, right - left, bottom - top);
        }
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
    { targets, properties }
  );
}
