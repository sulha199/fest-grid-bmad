import { test, expect, type Page } from '@playwright/test';
import { FIXTURE_JOB_IDS } from '../../../packages/database/seed';
import { mockContactApi } from './registration-contact-mock';
import { classifyPageHealth, describeOverflow, detectPageOverflow, isOverflowing, settleLayout } from '@festgrid/visual-audit/page-overflow';
import { profileMenuTrigger } from './helpers/profile-menu';
import { mockGraphqlOperations } from './helpers/link-blocks';

/**
 * Responsive validation routine: no page may be wider than its viewport.
 *
 * `scrollWidth > clientWidth` on the document is the "something stretched the screen" signal; on a
 * hit the failure names the outermost element pushing it (see `describeOverflow`). Each route is
 * loaded once and resized through every width, so a failure lists every width it breaks at.
 *
 * Signed-in routes need a session: run with `E2E_FAKE_AUTH=1` (local stack only, see
 * `test-support/fake-auth`) or point `E2E_AUTH_USER_STORAGE_STATE` / `E2E_AUTH_MODERATOR_STORAGE_STATE`
 * at saved states. Without one those groups skip rather than silently measuring a login prompt.
 */

const WIDTHS = [320, 360, 375, 390, 412, 768, 1024, 1280, 1440];
const VIEWPORT_HEIGHT = 900;
/** Fixture event from `packages/database/seed.ts`. */
const EVENT_ROUTE = '/en/events/ongoing-culture-fest-2026-2027-fixed';

// Each test loads a route once and resizes through nine widths; each width can wait several seconds for
// layout to settle, and the moderator tools test repeats that for every tab.
test.setTimeout(300_000);

const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;
const moderatorState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;

/** Resizes through every width and returns one entry per width at which the page overflows. */
async function overflowAtEveryWidth(page: Page, label: string): Promise<string[]> {
  const failures: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    // Never settling (an animating or polling page) is surfaced, not silently measured.
    if (!(await settleLayout(page))) {
      test.info().annotations.push({ type: 'unsettled-layout', description: `${label} @ ${width}px kept changing for the whole settle window` });
    }
    const result = await detectPageOverflow(page);
    if (isOverflowing(result)) failures.push(`${label} @ ${width}px: ${describeOverflow(result)}`);
  }
  return failures;
}

/** A crashed or blank page has nothing to overflow; fail it instead of reporting a false "ok". */
async function expectHealthyPage(page: Page, pageErrors: string[]): Promise<void> {
  const problem = classifyPageHealth({ pageErrors, bodyText: await page.locator('body').innerText() });
  expect(problem, 'page must render usable content before it is measured').toBeNull();
}

/**
 * A stale session, or a reused backend that does not trust the fake JWKS, renders the login prompt
 * inside the real shell, which would be measured as if it were the route. The profile menu only
 * exists for a signed-in viewer, so require it before measuring a signed-in group.
 */
async function expectSignedIn(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
  await expect(
    profileMenuTrigger(page),
    'session was not accepted: the profile menu is missing (stale storage state, or the backend does not trust the fake JWKS)'
  ).toBeVisible({ timeout: 15_000 });
}

function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function gotoRoute(page: Page, route: string): Promise<void> {
  await page.setViewportSize({ width: WIDTHS[0], height: VIEWPORT_HEIGHT });
  const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
  expect(response?.status() ?? 0, `${route} must respond successfully`).toBeLessThan(400);
  // A redirect (e.g. to login or onboarding) would mean we measured some other page.
  expect(new URL(page.url()).pathname, `${route} must not redirect`).toBe(route);
}

function describeRoutes(title: string, routes: string[], options: { signedIn: boolean } = { signedIn: false }) {
  for (const route of routes) {
    test(`${title}: ${route} has no page-level horizontal overflow`, async ({ page }) => {
      const pageErrors = trackPageErrors(page);
      await gotoRoute(page, route);
      await settleLayout(page);
      if (options.signedIn) await expectSignedIn(page);
      await expectHealthyPage(page, pageErrors);
      const failures = await overflowAtEveryWidth(page, route);
      // An error thrown while resizing (a breakpoint-specific render crash) must not read as "no overflow".
      await expectHealthyPage(page, pageErrors);
      expect(failures, 'overflowing widths').toEqual([]);
    });
  }
}

test.describe('signed out', () => {
  describeRoutes('signed out', ['/en', '/en/login', EVENT_ROUTE, '/en/events/past-jazz-night-2025-fixed', '/en/events/upcoming-family-workshop-2027-fixed', '/en/test-swipe', ...(process.env.E2E_FAKE_AUTH === '1' ? ['/en/test-bottom-bar'] : [])]);
});

// Story 12.10 part B (B7.5): the contact section with a very long fictional message and masked number must not widen the page at any width, idle or revealed.
test.describe('event page contact section (Story 12.10 part B)', () => {
  test(`${EVENT_ROUTE}: a long contact message and number have no overflow at 320 to 1440 px, idle and revealed`, async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    await mockContactApi(page, { longContent: true });
    await gotoRoute(page, EVENT_ROUTE);
    const section = page.getByRole('region', { name: 'Contact the organizer' });
    await expect(section).toBeVisible({ timeout: 15_000 });
    await settleLayout(page);
    expect(await overflowAtEveryWidth(page, `${EVENT_ROUTE} contact (idle)`), 'overflowing widths, idle').toEqual([]);
    // The rows are in a sheet since Story 12.6 Part C: open it, then check it idle and revealed.
    await section.getByRole('button', { name: /^Contacts \(\d+\)$/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Contact the organizer' });
    await expect(sheet).toBeVisible();
    await settleLayout(page);
    expect(await overflowAtEveryWidth(page, `${EVENT_ROUTE} contact sheet (idle)`), 'overflowing widths, sheet idle').toEqual([]);
    await sheet.getByRole('button', { name: 'Show number' }).last().click();
    await expect(sheet.getByRole('group', { name: 'Phone number' }).last()).toBeVisible();
    await settleLayout(page);
    expect(await overflowAtEveryWidth(page, `${EVENT_ROUTE} contact (revealed)`), 'overflowing widths, revealed').toEqual([]);
    await expectHealthyPage(page, pageErrors);
  });
});

// Story 12.10 part B (B7.7, review round 2): the first-party /go/ pages that can be rendered without server secrets must not overflow at any width.
test.describe('first-party /go/ pages (Story 12.10 part B)', () => {
  for (const route of ['/en/link-rate-limited', '/id/link-rate-limited', '/en/link-unavailable', '/en/link-call', '/en/link-warning/ro_00000000-0000-4000-8000-000000000009']) {
    test(`${route}: no overflow at 320 to 1440 px`, async ({ page }) => {
      const pageErrors = trackPageErrors(page);
      await gotoRoute(page, route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settleLayout(page);
      expect(await overflowAtEveryWidth(page, route), 'overflowing widths').toEqual([]);
      await expectHealthyPage(page, pageErrors);
    });
  }
});

// Story 11.25 (PB1 to PB8): the page body is one column. The poster row is closed on load; the "View poster" panel is opened here so the
// widest block (the embed or the image) is measured at every width too. Never passes by skipping: the button must exist on the fixtures.
test.describe('event page body (Story 11.25)', () => {
  for (const route of [EVENT_ROUTE, '/en/events/upcoming-family-workshop-2027-fixed', '/en/events/past-jazz-night-2025-fixed']) {
    test(`${route}: no overflow at 320 to 1440 px with the Sources row closed and open, and the last block is reachable`, async ({ page }) => {
      const pageErrors = trackPageErrors(page);
      await gotoRoute(page, route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settleLayout(page);
      expect(await overflowAtEveryWidth(page, `${route} (closed)`), 'overflowing widths, closed').toEqual([]);
      const opener = page.getByRole('button', { name: 'View poster' });
      await expect(opener, 'the primary source row must offer the poster').toBeVisible();
      await opener.click();
      await expect(page.getByRole('button', { name: 'Hide poster' })).toHaveAttribute('aria-expanded', 'true');
      await settleLayout(page);
      expect(await overflowAtEveryWidth(page, `${route} (open)`), 'overflowing widths, open').toEqual([]);
      await expectHealthyPage(page, pageErrors);
      // The last row of the body ends above the bottom bar (below lg) or the page end.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleLayout(page);
      const reachable = await page.evaluate(() => {
        const last = document.querySelector('main article')?.lastElementChild as HTMLElement | null;
        if (!last) return null;
        const slot = document.querySelector('[data-bottom-bar-slot]') as HTMLElement | null;
        const limit = slot && slot.getBoundingClientRect().height > 0 ? slot.getBoundingClientRect().top : window.innerHeight;
        return limit - last.getBoundingClientRect().bottom;
      });
      expect(reachable, 'the article must have a last block').not.toBeNull();
      expect(reachable as number).toBeGreaterThanOrEqual(-1);
    });
  }

  test('the event modal (opened from a card) has no overflow at 320 to 1440 px with the Sources row open', async ({ page }) => {
    await gotoRoute(page, '/en');
    const card = page.locator('article').first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    const dialog = page.getByRole('dialog');
    // The click can land before hydration and open nothing: click again until the dialog is there (the neighbouring card-opening cases do the same).
    await expect(async () => {
      if (!(await dialog.isVisible())) await card.click();
      await expect(dialog).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 40_000 });
    // The dialog opens before its event has loaded (skeleton first); wait 15 s like the card above, not the 5 s default
    // (CI 2026-12-17: first attempt timed out here, the retry passed).
    await expect(dialog.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole('button', { name: 'View poster' }).click();
    const failures = await overflowAtEveryWidth(page, 'event modal with the poster open');
    expect(failures, 'overflowing widths').toEqual([]);
    const inner = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(inner, 'the dialog content must not be wider than its box').toBeLessThanOrEqual(0);
    // The dialog and the scroll region clip horizontal overflow (`overflow-hidden`, `overflow-x-hidden`), so the dialog's own scrollWidth
    // can no longer show it: probe the region too (review round 6; frontend-ui.md "Responsive Containment").
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await settleLayout(page);
      const regionInner = await dialog.getByTestId('event-modal-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(regionInner, `the scroll region's content must not be wider than its box at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

// Story 12.5 (AC 10): the action bar never covers content. Scrolled to the end, the last element of the page must end above the slot (below
// lg the bar is in the slot, in flow after <main>), and the slot must hold the bar (not the tab bar) while the event is not ended.
test.describe('event action bar clearance', () => {
  for (const width of [320, 390, 768, 1023]) {
    test(`the last content row is reachable above the bar at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto('/en/events/upcoming-family-workshop-2027-fixed');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const bar = page.getByRole('region', { name: 'Event actions' });
      await expect(bar).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleLayout(page);
      const gap = await page.evaluate(() => {
        const slot = document.querySelector('[data-bottom-bar-slot]') as HTMLElement | null;
        const main = document.querySelector('main') as HTMLElement | null;
        if (!slot || !main) return null;
        const last = main.querySelector('article')?.lastElementChild ?? main.lastElementChild;
        if (!last) return null;
        return slot.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
      });
      expect(gap, 'the slot and the last content element must both exist').not.toBeNull();
      expect(gap as number, 'the bar must not cover the last content row').toBeGreaterThanOrEqual(-1);
      // Below md the tab bar is not in the tab order while the bar is shown.
      if (width < 768) await expect(page.locator('nav[aria-label="Main"] a:visible')).toHaveCount(0);
    });
  }
});

// Story 12.5 owner fixes (2026-12-16): the phone bar's content is 64 px (plus the inset, 0 in a desktop browser), the Directions trust line
// sits inside the 44 px primary, and the page header is a sticky h-14 row with round 40 px buttons that stays at the top while scrolling.
test.describe('event page owner fixes (phone bar 64 px, sticky header)', () => {
  for (const width of [320, 390]) {
    test(`the bar is 64 px, the header row sticks and fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto('/en/events/upcoming-family-workshop-2027-fixed');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const bar = page.getByRole('region', { name: 'Event actions' });
      await expect(bar).toBeVisible();
      const box = await bar.boundingBox();
      // 64 px of content + the 2 px ink top border (border-box, neobrutalist look 2026-12-20) + the safe-area inset (0 in a desktop browser; a device with an inset is taller).
      expect(box?.height, 'bar: 64 px content + 2 px border + inset (0 here)').toBeCloseTo(66, 0);
      const directions = bar.getByRole('link', { name: /Directions/ });
      if (await directions.count()) {
        const d = await directions.boundingBox();
        // The one-row bar (a status line is shown) draws a 40 px button with an invisible 48 px hit area and reads the trust line instead of showing it.
        expect(d!.height).toBeGreaterThanOrEqual(36);
        await expect(directions).toHaveAccessibleName(/Opens Google Maps/);
      } else {
        // This fixture is an upcoming event, so its primary is Add to Calendar: the Directions-in-the-primary layout (G2) is NOT proven
        // here. Say so in the report instead of passing silently (a fixture that starts within 24 hours with a place would prove it).
        test.info().annotations.push({ type: 'not-covered', description: 'no Directions primary in this fixture (G2 layout not exercised in a browser)' });
      }
      const back = page.getByRole('button', { name: 'Back to Events' });
      const before = await back.boundingBox();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleLayout(page);
      // The header slides up while the page scrolls (prototype 2026-12-20) and settles 180 ms after the last scroll event: measure after it.
      await expect(page.getByRole('main').getByTestId('event-page-header')).toHaveAttribute('data-nudged', 'false');
      const after = await back.boundingBox();
      expect(after!.y, 'the sticky header row stays at the top of the viewport').toBeLessThanOrEqual(before!.y + 1);
      expect(after!.y).toBeGreaterThanOrEqual(0);
      expect(after!.width).toBeCloseTo(40, 0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

// Story 12.5 layout fixes L1, L3, L4 (written, not yet run in a browser): the LIVE phone bar is one 70 px row since 2026-12-21 (status left, call to action right; border-box, plus the inset, 0 here), the modal footer is one 69 px row (border-box, plus the inset), and the
// sticky page header row spans the page column above the card. The seeded 'Ongoing Culture Fest 2026-2027' is the live fixture.
const LAYOUT_WIDTHS = [320, 390, 768, 1023];
const LIVE_ROUTE = EVENT_ROUTE;

test.describe('event page layout fixes (LIVE bar 70 px, footer 69 px, sticky header row)', () => {
  for (const width of LAYOUT_WIDTHS) {
    // Owner 2026-12-23: below 375 px the two-line status takes its own row above the buttons (110 px instead of 70 px).
    const liveBarHeight = width < 375 ? 110 : 70;

    test(`the LIVE bar is ${liveBarHeight} px with its status line and clears the last content row at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto(LIVE_ROUTE);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const bar = page.getByRole('region', { name: 'Event actions' }).and(page.locator('.lg\\:hidden'));
      await expect(bar).toBeVisible();
      // One row (14 + 42 + 14, the 2 px top border inside the 70 px box), or two rows below 375 px, + the inset (0 in a desktop browser).
      expect((await bar.boundingBox())!.height, `LIVE bar: ${liveBarHeight} px + inset (0 here)`).toBeCloseTo(liveBarHeight, 0);
      const line = bar.getByText(/Happening now/);
      await expect(line).toBeVisible();
      const lineBox = (await line.boundingBox())!;
      const directions = bar.getByRole('link', { name: /Directions/ });
      await expect(directions).toBeVisible();
      const directionsBox = (await directions.boundingBox())!;
      if (width < 375) {
        expect(lineBox.y + lineBox.height, 'the status sits above the primary (two rows)').toBeLessThanOrEqual(directionsBox.y + 1);
      } else {
        expect(lineBox.x + lineBox.width, 'the status line sits left of the primary (one row)').toBeLessThanOrEqual(directionsBox.x + 1);
      }
      // The prototype's 40 px button (an invisible ::after makes the touch target 48 px).
      expect(directionsBox.height).toBeGreaterThanOrEqual(36);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleLayout(page);
      const gap = await page.evaluate(() => {
        const slot = document.querySelector('[data-bottom-bar-slot]') as HTMLElement | null;
        const main = document.querySelector('main') as HTMLElement | null;
        if (!slot || !main) return null;
        const last = main.querySelector('article')?.lastElementChild ?? main.lastElementChild;
        if (!last) return null;
        return slot.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
      });
      expect(gap, 'the slot and the last content element must both exist').not.toBeNull();
      expect(gap as number, 'the bar must not cover the last content row').toBeGreaterThanOrEqual(-1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test(`the sticky header row spans the page column above the card and stays at the top at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto(LIVE_ROUTE);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const row = page.getByRole('main').getByTestId('event-page-header');
      // The streamed server HTML also holds the hidden loading fallback's header, so the locator is scoped to <main> (the loaded page). The loading fallback has its own heading and header row (`event-page-header-loading`): wait for the loaded row with the same
      // 15 s the neighbouring cases use, not the 5 s default (CI 2026-12-17: first attempt timed out, retry passed).
      await expect(row).toBeVisible({ timeout: 15_000 });
      const rowBox = (await row.boundingBox())!;
      expect(rowBox.height, 'h-14 row').toBeCloseTo(56, 0);
      const cardBox = (await page.locator('main article').first().boundingBox())!;
      expect(rowBox.y + rowBox.height, 'the row is above the card').toBeLessThanOrEqual(cardBox.y + 1);
      expect(rowBox.x, 'the row is at least as wide as the card').toBeLessThanOrEqual(cardBox.x + 1);
      expect(rowBox.x + rowBox.width).toBeGreaterThanOrEqual(cardBox.x + cardBox.width - 1);
      const back = page.getByRole('button', { name: 'Back to Events' });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleLayout(page);
      await expect(row).toHaveAttribute('data-nudged', 'false');
      const after = (await back.boundingBox())!;
      expect(after.y, 'the row stays at the top of the viewport').toBeGreaterThanOrEqual(0);
      expect(after.y).toBeLessThanOrEqual(rowBox.y + 1);
    });

    test(`the modal footer of a live event is the prototype's ${liveBarHeight} px bar with the trust line read inside Directions at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto('/en');
      // Event cards are <article> elements with no anchor: found by the seeded event's name; a missing fixture fails the run.
      const card = page.locator('article').filter({ hasText: 'Ongoing Culture Fest 2026-2027' }).first();
      await expect(card).toBeVisible({ timeout: 15000 });
      await expect(async () => {
        if (!(await page.getByRole('dialog').isVisible())) await card.click();
        await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 });
      }).toPass({ timeout: 40000 });
      const footer = page.getByRole('dialog').getByRole('region', { name: 'Event actions' });
      await expect(footer).toBeVisible({ timeout: 15000 });
      // The dialog opens with a 200 ms zoom-in-95 animation, and `boundingBox()` includes the transform, so a
      // read taken near its end is up to about 0.7 % short (about 0.7 % short). Wait for the fonts and for the
      // FINITE animations inside the dialog (never-ending ones, such as a spinner, are skipped: awaiting their
      // `finished` hangs), capped at 3 s so this wait can never run to the test timeout; then measure until two
      // reads agree. The 70 px (69 before the 2 px border of 2026-12-20) and its tolerance stay as they were.
      await page.getByRole('dialog').evaluate(async (dialog) => {
        const cap = new Promise<void>((resolve) => setTimeout(resolve, 3000));
        const settle = (async () => {
          await document.fonts.ready;
          const finite = dialog
            .getAnimations({ subtree: true })
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
          await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
        })();
        await Promise.race([settle, cap]);
      });
      await expect
        .poll(async () => {
          const first = (await footer.boundingBox())!.height;
          await page.waitForTimeout(100);
          const second = (await footer.boundingBox())!.height;
          return first === second ? second : -1;
        }, { message: 'footer height is stable' })
        .toBeGreaterThan(0);
      // 12 + 44 + 12 + 2 px border = 70 px (2026-12-20: the border is 2 px), plus the inset (0 here); the same for every primary.
      expect((await footer.boundingBox())!.height, `footer: ${liveBarHeight} px`).toBeCloseTo(liveBarHeight, 0);
      const directions = footer.getByRole('link', { name: /Directions/ });
      await expect(directions).toBeVisible();
      await expect(directions.getByText('Opens Google Maps')).toBeVisible();
      // The prototype's call to action is 40 px tall (its hit area is 48 px, an `after:` pseudo-element); the footer is that bar at every width
      // (owner 2026-12-23), so the 44 px of the old two-line button no longer applies. The trust line is read (sr-only), never a row of its own.
      // Rounded to 1/100 px (FIND-261224-tm2): the box of a 40 px button can measure 39.99994 px (32-bit layout arithmetic).
      expect(Math.round((await directions.boundingBox())!.height * 100) / 100).toBeGreaterThanOrEqual(40);
      await expect(footer.locator('p', { hasText: 'Opens Google Maps' }), 'no separate trust-line row in the footer').toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('event page kebab in the top header row (layout fix L8; written, not run in a session without a browser)', () => {
  test('Back, the separator, Previous, Next and the kebab fit one row at 320 px, and the kebab is the right-most control', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: VIEWPORT_HEIGHT });
    await page.goto(LIVE_ROUTE);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const row = page.getByRole('main').getByTestId('event-page-header');
    // Wait for the loaded row first (the loading fallback has its own `event-page-header-loading` row), 15 s like the neighbouring cases.
    await expect(row).toBeVisible({ timeout: 15_000 });
    const kebab = row.getByRole('button', { name: 'More actions' });
    await expect(kebab).toBeVisible();
    const rowBox = (await row.boundingBox())!;
    const kebabBox = (await kebab.boundingBox())!;
    expect(kebabBox.width).toBeCloseTo(40, 0);
    expect(kebabBox.x + kebabBox.width, 'the kebab stays inside the row').toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5);
    for (const button of await row.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.y, 'one row: every control is on the same line').toBeGreaterThanOrEqual(rowBox.y - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(kebabBox.x + kebabBox.width + 0.5);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('at 1280 px the open menu is the top element at each of its items, beside the sticky side card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(LIVE_ROUTE);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('main').getByTestId('event-page-header').getByRole('button', { name: 'More actions' }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    for (const item of await menu.getByRole('menuitem').all()) {
      const box = (await item.boundingBox())!;
      const onTop = await item.evaluate((el, point) => {
        const hit = document.elementFromPoint(point.x, point.y);
        return !!hit && (el === hit || el.contains(hit));
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      expect(onTop, 'no side card or bar paints over a menu item').toBe(true);
    }
  });
});

test.describe('signed in', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run signed-in routes.');
  if (userState) test.use({ storageState: userState });

  describeRoutes('user', [
    '/en/feed',
    '/en/archive',
    '/en/my-calendar',
    '/en/favorites',
    '/en/reports',
    '/en/votes',
    '/en/posts/select',
    '/en/settings/account',
    '/en/settings/locations',
    '/en/settings/widgets',
    '/en/settings/ai-filters',
    // Story 10.4: the Jobs page and a job's own page (an open job with the stepper, and a failed one).
    '/en/jobs',
    `/en/jobs/${FIXTURE_JOB_IDS.userRunning}`,
    `/en/jobs/${FIXTURE_JOB_IDS.userFailed}`,
  ], { signedIn: true });

  // Story 10.13 (notify when a job finishes): the profile menu open with the Jobs badge (count routed to 99: "9+" and the longest sentence).
  test('user: the profile menu with a Jobs badge has no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    await page.route('**/api/graphql', async (route) => {
      const post = route.request().postDataJSON() as { operationName?: string } | null;
      if (post?.operationName !== 'jobsFinishedSinceLastOpened') return route.fallback();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { jobsFinishedSinceLastOpened: 99 } }) });
    });
    await gotoRoute(page, '/en/feed');
    await settleLayout(page);
    await expectSignedIn(page);
    const failures: string[] = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await settleLayout(page);
      await profileMenuTrigger(page).click();
      const jobs = page.getByTestId('user-menu').filter({ visible: true }).getByRole('link', { name: /^Jobs/ });
      await expect(jobs).toHaveAccessibleName('Jobs 99 jobs finished since you last looked', { timeout: 30_000 });
      const result = await detectPageOverflow(page);
      if (isOverflowing(result)) failures.push(`profile menu @ ${width}px: ${describeOverflow(result)}`);
      await page.keyboard.press('Escape');
    }
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing widths').toEqual([]);
  });

  // Story 10.3a (show the subscription cap refusal and the upgrade call to action): the Subscribe dialog open on Account Settings with the cap
  // notice shown. The refusal is routed (a real fifth subscribe would start a scrape, a vendor call), so nothing reaches the server.
  test('user: /en/settings/account with the Subscribe dialog refused by the cap has no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    await page.route('**/api/graphql', async (route) => {
      const post = route.request().postDataJSON() as { operationName?: string } | null;
      if (post?.operationName !== 'SubscribeToAccount') return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null, errors: [{ message: 'Subscription limit reached', extensions: { code: 'SUBSCRIPTION_CAP_REACHED', activeCount: 4, reservedCount: 1, cap: 5 } }] }),
      });
    });
    await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
    await page.goto('/en/settings/account?tab=subscriptions', { waitUntil: 'domcontentloaded' });
    await settleLayout(page);
    await expectSignedIn(page);
    await page.getByRole('button', { name: 'Subscribe to an Account' }).first().click();
    const dialog = page.getByRole('dialog');
    const field = dialog.getByPlaceholder('e.g., jkt_festivals');
    await field.fill('an_account_with_a_really_long_handle_name_for_wrapping_checks');
    // Enter, not a click: the voted-account suggestion list under the field sits over the Subscribe button.
    await field.press('Enter');
    await expect(dialog.getByTestId('subscription-cap-notice')).toBeVisible();
    await expectHealthyPage(page, pageErrors);
    const failures = await overflowAtEveryWidth(page, '/en/settings/account (cap notice open)');
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing widths').toEqual([]);
  });
});

test.describe('moderator', () => {
  test.skip(!moderatorState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_MODERATOR_STORAGE_STATE) to run moderator routes.');
  if (moderatorState) test.use({ storageState: moderatorState });

  // Story 10.6a (show the Re-extract progress, the missing-images banner and Retry): the moderator event pages whose source-post row is a chip (a finished
  // preview, an over-the-cap carousel, a cooldown and a running job) and a Re-extract job's own page with "Open the preview". The Re-extract tab of Moderator Tools is measured by the every-tab test below.
  describeRoutes(
    'moderator',
    [
      '/en/moderator/items',
      EVENT_ROUTE,
      '/en/jobs',
      '/en/events/cancellation-threshold-test-fixed',
      '/en/events/upcoming-family-workshop-2027-fixed',
      '/en/events/past-jazz-night-2025-fixed',
      `/en/jobs/${FIXTURE_JOB_IDS.moderatorPreviewLimits}`,
    ],
    { signedIn: true }
  );

  test('moderator: a job detail with its technical details open has no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const route = `/en/jobs/${FIXTURE_JOB_IDS.moderatorFailedTimedOut}`;
    await gotoRoute(page, route);
    await settleLayout(page);
    await expectSignedIn(page);
    await expectHealthyPage(page, pageErrors);
    // The attempts are a Table from md: up and a stacked list below it: measure both with the block open.
    await page.getByText('Technical details (moderators)').click();
    await expect(page.getByText('The job ran past its time limit.')).toBeVisible();
    const failures = await overflowAtEveryWidth(page, `${route} [technical details open]`);
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing widths').toEqual([]);
  });

  test('moderator: every /en/moderator/tools tab has no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    // Story 12.4a (review round 1): the "Link blocks" tab is measured with a long event-link id (the widest, wrapping row) and a long host, not an
    // empty list. The answer is made up (fictional host and ids), so nothing depends on, or writes to, the seed. Other operations pass through.
    const base = { host: null, targetId: null, createdByUserId: 'made-up-user-with-a-long-identifier-0000-1111-2222-3333', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null };
    await mockGraphqlOperations(page, {
      OutboundLinkBlocks: () => ({
        outboundLinkBlocks: [
          { ...base, id: 'made-up-1', kind: 'LINK', targetId: 'el_3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b_AbCdEfGhIjKlMnOpQrSt_-', reason: 'Made-up reason that is long enough to wrap onto several lines on a narrow phone screen' },
          { ...base, id: 'made-up-2', kind: 'HOST', host: 'a-really-long-subdomain-name-for-wrapping-checks.blocked.example', reason: 'Made-up reason' },
        ],
      }),
    });
    await gotoRoute(page, '/en/moderator/tools');
    await settleLayout(page);
    await expectSignedIn(page);
    await expectHealthyPage(page, pageErrors);

    // Scoped to the page's own tab bar: a nested tablist inside a panel would shift `nth(i)`.
    const tabs = page.getByRole('tablist').first().getByRole('tab');
    const tabCount = await tabs.count();
    expect(tabCount, 'moderator tools should expose tabs').toBeGreaterThan(0);

    const failures: string[] = [];
    for (let i = 0; i < tabCount; i += 1) {
      // Tabs may be scrolled out of a narrow tab bar; measure each at the widest width first so the click lands.
      await page.setViewportSize({ width: WIDTHS[WIDTHS.length - 1], height: VIEWPORT_HEIGHT });
      const tab = tabs.nth(i);
      const name = ((await tab.innerText()) || `#${i}`).trim();
      await tab.click();
      // The long-id rows must be on screen when the tab is measured, or the check proves nothing about them (innerText follows text-transform).
      if (/link blocks/i.test(name)) await expect(page.getByTestId('link-block-entry')).toHaveCount(2);
      await settleLayout(page);
      failures.push(...(await overflowAtEveryWidth(page, `/en/moderator/tools [tab "${name}"]`)));
    }
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing tab/width combinations').toEqual([]);
  });
});

test.describe('PWA install banner', () => {
  /** Location ask outranks the install ask in the shared banner slot, so silence it to reach the PWA one. */
  async function silenceLocationAsk(page: Page): Promise<void> {
    await page.addInitScript(() => {
      localStorage.setItem('festdaily_viewer_location_dismissed', 'true');
    });
  }

  test('install banner shown via a captured beforeinstallprompt has no page-level horizontal overflow', async ({ page }) => {
    await silenceLocationAsk(page);
    const pageErrors = trackPageErrors(page);
    await gotoRoute(page, '/en');
    await settleLayout(page);

    // Headless Chromium never fires the real event; hand the app a minimal stand-in.
    await page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: 'dismissed' as const, platform: 'web' }),
      });
      window.dispatchEvent(event);
    });
    await expect(page.getByRole('button', { name: 'Install', exact: true }), 'PWA install banner should mount').toBeVisible();

    await expectHealthyPage(page, pageErrors);
    const failures = await overflowAtEveryWidth(page, '/en [PWA install banner, beforeinstallprompt]');
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing widths').toEqual([]);
  });

  test.describe('iOS Safari', () => {
    test.use({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });

    test('"How to install" banner has no page-level horizontal overflow', async ({ page }) => {
      await silenceLocationAsk(page);
      // iOS eligibility is an engagement heuristic: enough prior visits.
      await page.addInitScript(() => {
        localStorage.setItem('festdaily_pwa_visit_count', '99');
      });
      const pageErrors = trackPageErrors(page);
      await gotoRoute(page, '/en');
      await settleLayout(page);
      await expect(page.getByRole('button', { name: 'How to install' }), 'iOS install banner should mount').toBeVisible();

      await expectHealthyPage(page, pageErrors);
      const failures = await overflowAtEveryWidth(page, '/en [PWA install banner, ios]');
      await expectHealthyPage(page, pageErrors);
      expect(failures, 'overflowing widths').toEqual([]);
    });
  });
});

// Story 12.5, layout fixes L9, L10 and L11 (owner feedback round 2026-12-18). WRITTEN, NOT RUN: the session that wrote them had no browser and
// no local stack; the proof is the CI end-to-end job. A failure here is a finding, never a reason to loosen a tolerance.
async function openLiveEventModal(page: Page) {
  await page.goto('/en');
  // Event cards are <article> elements with no anchor, so the modal can only be opened by a click on the card: it is found by the seeded
  // event's name (the same fixture as `LIVE_ROUTE`), and a missing fixture fails the run with this message, not with a layout failure.
  const card = page.locator('article').filter({ hasText: 'Ongoing Culture Fest 2026-2027' }).first();
  await expect(card, 'the seeded live fixture "Ongoing Culture Fest 2026-2027" must be on the first list page').toBeVisible({ timeout: 15000 });
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    if (!(await dialog.isVisible())) await card.click();
    await expect(dialog).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 40000 });
  await expect(dialog.getByRole('region', { name: 'Event actions' })).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
  // The dialog opens with a 200 ms zoom animation: measure after it (the 3 s cap keeps this wait short).
  await dialog.evaluate(async (el) => {
    const cap = new Promise<void>((resolve) => setTimeout(resolve, 3000));
    const settle = Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)));
    await Promise.race([settle, cap]);
  });
  return dialog;
}

test.describe('event page and modal layout fixes L9, L10 and L11 (written, not run in a session without a browser)', () => {
  for (const [width, expected] of [[390, 16], [768, 16], [1280, 24]] as const) {
    test(`L9: the first block starts ${expected}px below the sticky row at ${width}px, and the side card starts at the same height`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await page.goto(LIVE_ROUTE);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const row = page.getByRole('main').getByTestId('event-page-header');
      await expect(row).toBeVisible({ timeout: 15_000 });
      await settleLayout(page);
      const rowBox = (await row.boundingBox())!;
      const bodyBox = (await page.locator('main article').first().boundingBox())!;
      expect(bodyBox.y - (rowBox.y + rowBox.height), 'distance from the row to the body (AC 19)').toBeCloseTo(expected, 0);
      if (width >= 1024) {
        const card = page.getByRole('main').getByRole('region', { name: 'Event actions' }).and(page.locator('.lg\\:block'));
        await expect(card).toBeVisible();
        expect(Math.abs((await card.boundingBox())!.y - bodyBox.y), 'the card starts where the body starts').toBeLessThanOrEqual(1);
      }
    });
  }

  test('L9: in the modal the first block starts 16px below the header row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
    const dialog = await openLiveEventModal(page);
    const rowBox = (await dialog.getByTestId('event-modal-header').boundingBox())!;
    const bodyBox = (await dialog.locator('article').first().boundingBox())!;
    expect(bodyBox.y - (rowBox.y + rowBox.height)).toBeCloseTo(16, 0);
  });

  // The dialog has a 2 px ink border (the neobrutalist theme, `border-2` in dialog.tsx). Its row and footer fill the PADDING box, inside the
  // border, so every "spans the dialog" check measures the inner box (`clientLeft`/`clientTop`/`clientWidth`/`clientHeight`), not the outer one.
  const innerBox = (dialog: import('@playwright/test').Locator) =>
    dialog.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + el.clientLeft, y: r.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
    });

  test('L10: the modal header is the prototype card (Back, Previous, Next, Favorite, Share, kebab, no Close) at 390px; Back closes the modal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: VIEWPORT_HEIGHT });
    const dialog = await openLiveEventModal(page);
    const row = dialog.getByTestId('event-modal-header');
    const back = row.getByRole('button', { name: 'Back to Events' });
    await expect(back).toBeVisible();
    await expect(row.getByRole('button', { name: 'Close modal' })).toBeHidden();
    const rowBox = (await row.boundingBox())!;
    // Owner 2026-12-23: the strip is 12 px of padding plus the floating card (h-14, as the page route's header).
    expect(rowBox.height, 'strip: 12 px + the h-14 card').toBeCloseTo(68, 0);
    expect((await row.getByTestId('event-modal-header-card').boundingBox())!.height, 'h-14 card').toBeCloseTo(56, 0);
    // The card carries Favorite and Share at every width, as the prototype's header does.
    await expect(row.getByRole('button', { name: /Favorite/ })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Share' })).toBeVisible();
    expect(Math.abs(rowBox.x - (await innerBox(dialog)).x), 'the row spans the dialog').toBeLessThanOrEqual(1);
    const kebab = row.getByRole('button', { name: 'More actions' });
    await expect(kebab).toBeVisible();
    expect((await back.boundingBox())!.x, 'Back is the left-most control').toBeLessThan((await kebab.boundingBox())!.x);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await back.click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('L10: from md the modal header is the same card: Back and no Close, with Favorite and Share', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
    const dialog = await openLiveEventModal(page);
    const row = dialog.getByTestId('event-modal-header');
    await expect(row.getByRole('button', { name: 'Close modal' })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Back to Events' })).toBeVisible();
    await expect(row.getByRole('button', { name: /Favorite/ })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Share' })).toBeVisible();
  });

  for (const width of [320, 768, 1280]) {
    test(`L11: the footer sits on the dialog's bottom edge and nothing of the content shows beneath it at ${width}px, at the top, the middle and the end of the scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      const dialog = await openLiveEventModal(page);
      const footer = dialog.getByRole('region', { name: 'Event actions' });
      const scroll = dialog.getByTestId('event-modal-scroll');
      const probe = async (label: string) => {
        const dialogBox = await innerBox(dialog);
        const footerBox = (await footer.boundingBox())!;
        expect(Math.abs(footerBox.y + footerBox.height - (dialogBox.y + dialogBox.height)), `${label}: the footer's bottom edge is the dialog's`).toBeLessThanOrEqual(1);
        expect(Math.abs(footerBox.x - dialogBox.x), `${label}: the footer spans the dialog`).toBeLessThanOrEqual(1);
        expect(Math.abs(footerBox.width - dialogBox.width), `${label}: the footer spans the dialog`).toBeLessThanOrEqual(2);
        // No content pixel inside the footer's box: the element at a few points inside it belongs to the footer. A point outside the
        // viewport makes `elementFromPoint` return null, so the footer is scrolled into view first and an off-screen footer fails loudly.
        await footer.scrollIntoViewIfNeeded();
        const belongs = await footer.evaluate((el) => {
          const r = el.getBoundingClientRect();
          if (r.bottom > window.innerHeight || r.top < 0) return [false];
          return [r.top + 4, r.top + r.height / 2, r.bottom - 4].flatMap((y) => [r.left + 8, r.left + r.width / 2, r.right - 8].map((x) => {
            const hit = document.elementFromPoint(x, y);
            return hit !== null && el.contains(hit);
          }));
        });
        expect(belongs, `${label}: every probe inside the footer hits the footer`).not.toContain(false);
      };
      await probe('top');
      // The middle and end probes only mean something when the content scrolls under the footer; say so when it does not (a very tall viewport).
      const scrolls = await scroll.evaluate((el) => el.scrollHeight > el.clientHeight);
      if (!scrolls) test.info().annotations.push({ type: 'not-covered', description: `L11 @ ${width}px: the content fits without scrolling, so the beneath-the-footer case was not exercised` });
      await scroll.evaluate((el) => { el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2); });
      await probe('middle');
      await scroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await probe('end');
      const header = dialog.getByTestId('event-modal-header');
      // The dialog has a border (`border-2` in dialog.tsx), and a sticky row sticks to the scrollport, which is inside the border: the row's
      // top is the dialog's top plus its border (`clientTop`), measured in the same layout, not the dialog's outer top.
      const dialogInnerTop = await dialog.evaluate((el) => el.getBoundingClientRect().top + el.clientTop);
      expect((await header.boundingBox())!.y, 'the sticky header stays at the dialog top, inside its border').toBeCloseTo(dialogInnerTop, 0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
