import { test, expect } from '@playwright/test';
import { mockChangingScoutList, mockScoutPageApi } from './helpers/scout-page';
import { madeUpFilter } from './helpers/scout-editor';
import { profileMenuTrigger } from './helpers/profile-menu';

/**
 * Story 16.10 (AC 21): the critical flow of the Scout page, signed in as the plain user (`E2E_FAKE_AUTH=1` or
 * `E2E_AUTH_USER_STORAGE_STATE`, as `scout-editor.spec.ts`): create a filter, see its event, open it, go back. The Scout operations are
 * answered here with made-up data (fictional names; nothing reaches the server for them), as `scout-editor.spec.ts` does.
 */
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;

test.describe('Scout page', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in flow.');
  if (userState) test.use({ storageState: userState });

  // Story 16.12 (AC 1): Scout is in the main navigation, Feed is not.
  test('the navigation takes the user to Scout, marks it current and has no Feed', async ({ page }) => {
    await mockScoutPageApi(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/en');
    await expect(page.getByRole('link', { name: 'Feed', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Scout', exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/en\/scout$/);
    await expect(page.getByRole('link', { name: 'Scout', exact: true }).filter({ visible: true }).first()).toHaveAttribute('aria-current', 'page');
  });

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

  // Story 16.11 (B7, Task 16): the bell. Nothing is sent to anyone (PRO, not built): the popup records the request and the row shows it.
  test('the bell: on from a row through the popup, the row shows it, and delete then undo keep it', async ({ page }) => {
    await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade')]);
    await page.goto('/en/scout');
    const bell = page.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    await expect(bell).toBeVisible({ timeout: 15000 });
    await expect(bell).toHaveAttribute('aria-pressed', 'false');
    await expect(bell).toHaveCSS('min-height', '44px');

    // The bell is its own control: pressing it opens the popup, not the editor.
    await bell.click();
    const popup = page.getByRole('dialog', { name: 'Filter notifications are coming soon' });
    await expect(popup).toBeVisible();
    await expect(page.getByRole('dialog', { name: /^Filter \d/ })).toBeHidden();
    await popup.getByRole('switch').click();
    await expect(popup.getByRole('switch')).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();
    await expect(bell).toBeFocused();
    await expect(bell).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Notifications are waiting for the feature')).toBeVisible();

    // Delete from the editor, then Undo: the bell value comes back with the filter.
    await page.getByRole('button', { name: /^Edit filter 1/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filter 1' });
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    const back = page.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    await expect(back).toHaveAttribute('aria-pressed', 'true');

    // Sign out (Task 16): the filters, their bells and the waiting line leave the page with the session.
    await profileMenuTrigger(page).click();
    await page.getByTestId('user-menu').getByRole('button', { name: 'Log Out' }).click();
    await expect(page.getByRole('button', { name: /^Notifications for filter/ })).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByText('Notifications are waiting for the feature')).toHaveCount(0);
  });

  // Review of part B: the PRO mark sits outside the 44 px tile; it must not be clipped by the row or the page at the narrowest phones.
  for (const width of [320, 360]) {
    test(`the PRO mark of the bell is not clipped at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade with a very long made-up keyword to wrap'), madeUpFilter('made-up-filter-2', 2, 'Fictional Market', true)]);
      await page.goto('/en/scout');
      const bells = page.getByRole('button', { name: /^Notifications for filter/ });
      await expect(bells).toHaveCount(2, { timeout: 15000 });
      for (const index of [0, 1]) {
        const clipped = await bells.nth(index).evaluate((bell) => {
          const mark = bell.querySelector('[aria-hidden="true"]:not(svg)') as HTMLElement;
          const box = mark.getBoundingClientRect();
          const problems: string[] = [];
          if (box.left < 0 || box.top < 0 || box.right > window.innerWidth) problems.push('outside the viewport');
          for (let el = mark.parentElement; el && el !== document.body; el = el.parentElement) {
            const style = getComputedStyle(el);
            if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
            const outer = el.getBoundingClientRect();
            if (box.left < outer.left - 0.5 || box.right > outer.right + 0.5 || box.top < outer.top - 0.5 || box.bottom > outer.bottom + 0.5) problems.push(`cut by <${el.tagName.toLowerCase()}>`);
          }
          return problems;
        });
        expect(clipped, `PRO mark of bell ${index + 1}`).toEqual([]);
      }
      // B3: the bell and the PRO mark must not shrink the summary or the edit target: the edit button keeps a 44 px target, most of the
      // row's width, and its text does not spill out of it.
      const edits = page.getByRole('button', { name: /^Edit filter/ });
      await expect(edits).toHaveCount(2);
      for (const index of [0, 1]) {
        const measured = await edits.nth(index).evaluate((edit) => {
          const box = edit.getBoundingClientRect();
          return { width: box.width, height: box.height, spills: edit.scrollWidth > edit.clientWidth + 1 };
        });
        expect(measured.height, `edit target ${index + 1} height`).toBeGreaterThanOrEqual(44);
        // Pinned minimum: page padding plus a 44 px bell and its gap leave no more than 120 px; a wide bell wrapper fails this.
        expect(measured.width, `edit target ${index + 1} width`).toBeGreaterThanOrEqual(width - 120);
        expect(measured.spills, `summary ${index + 1} spills out of its button`).toBe(false);
      }
    });

    // The editor header holds the bell next to Close: both stay inside the header and the viewport, and do not overlap.
    test(`the editor header with the bell is not clipped at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade with a very long made-up keyword to wrap')]);
      await page.goto('/en/scout');
      await page.getByRole('button', { name: /^Edit filter 1/ }).click({ timeout: 15000 });
      const sheet = page.getByRole('dialog', { name: 'Filter 1' });
      await expect(sheet).toBeVisible();
      const bell = sheet.getByRole('button', { name: 'Notifications for filter 1, PRO' });
      const close = sheet.getByRole('button', { name: 'Close' });
      await expect(bell).toBeVisible();
      const problems = await sheet.evaluate((root) => {
        const header = root.querySelector('[data-sheet-header]') as HTMLElement;
        const out: string[] = [];
        const h = header.getBoundingClientRect();
        const boxes: Array<[string, DOMRect]> = [];
        header.querySelectorAll('button').forEach((b, i) => boxes.push([`button ${i + 1}`, b.getBoundingClientRect()]));
        const mark = header.querySelector('[data-scout-bell-id] [aria-hidden="true"]:not(svg)') as HTMLElement | null;
        if (mark) boxes.push(['PRO mark', mark.getBoundingClientRect()]);
        for (const [name, b] of boxes) {
          if (b.left < 0 || b.right > window.innerWidth) out.push(`${name} outside the viewport`);
          if (b.left < h.left - 0.5 || b.right > h.right + 0.5 || b.top < h.top - 0.5 || b.bottom > h.bottom + 0.5) out.push(`${name} outside the header`);
        }
        const [first, second] = header.querySelectorAll('button');
        if (first && second) {
          const a = first.getBoundingClientRect();
          const b = second.getBoundingClientRect();
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push('bell and Close overlap');
        }
        return out;
      });
      expect(problems).toEqual([]);
      await expect(close).toBeVisible();
    });
  }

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
