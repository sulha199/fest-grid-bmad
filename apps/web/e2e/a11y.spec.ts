import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONTACT_EVENT_PATH, CONTACT_NUMBER, mockContactApi } from './registration-contact-mock';
import { SHEET_EVENT_PATH, mockRegistrationSheetApi } from './registration-sheet-mock';

import { settleLayout } from '@festgrid/visual-audit/page-overflow';
import { openFilterDrawer } from './helpers/filters';
import { removeLeftoverBlock } from './helpers/link-blocks';
import { madeUpFilter, mockScoutApi, SCOUT_EDITOR_ROUTE } from './helpers/scout-editor';
import { mockScoutPageApi } from './helpers/scout-page';
import { profileMenuTrigger } from './helpers/profile-menu';

/**
 * Accessibility ratchet in a real browser (project-context.md "Accessibility", rule 8): axe-core with the WCAG 2.0,
 * 2.1 and 2.2 A and AA rules, run on the pages the commitment covers (the event list, the event detail, the navbar and
 * the filter popups), at desktop and phone width, in the light and the dark theme. Unlike the jsdom suites in
 * `packages/ui/src/a11y`, a browser has layout, so this is where colour contrast and target size (WCAG 2.2, 2.5.8) are
 * judged on the painted page.
 *
 * It is a ratchet with two parts. (1) Every rule that is not in `a11y-baseline.json` must report zero elements in every
 * scenario: names, roles, ARIA validity, label in name, nested controls and the like cannot regress. (2) A rule listed in `a11y-baseline.json` is a known, open finding and may flag at most
 * that many elements in one scenario (the file is empty since the contrast proposal of 27 Nov 2026 was adopted). The cap is an upper bound because the count moves with the clock (the "happening
 * now" badge) and with the viewer-location banner, so a
 * per-scenario count would be flaky. Lower a cap when the finding is fixed. It does not prove WCAG conformance: axe
 * finds only part of the failures, and focus order and screen-reader output still need a person.
 */

const BASELINE_PATH = resolve(__dirname, 'a11y-baseline.json');
/** rule id -> the most elements one scenario may still flag for it (absent means zero). */
const baseline: Record<string, number> = existsSync(BASELINE_PATH) ? JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) : {};

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 375, height: 812 },
} as const;
const THEMES = ['light', 'dark'] as const;

/**
 * Opens the event popup of the seeded fictional event the way `responsive-popups.spec.ts` opens its modal scenarios: wait for hydration, ONE click on
 * the card title, wait for the intercepted route. (A click repeated inside `toPass` can toggle or navigate twice; Story 12.6 review round 2.)
 */
async function openSeededEventModal(page: Page) {
  await page.goto('/en');
  await page.locator('main').waitFor();
  await settleLayout(page);
  await page.locator('article h3', { hasText: 'Ongoing Culture Fest 2026-2027' }).first().click();
  await page.waitForURL(/\/en\/events\//);
  const popup = page.getByRole('dialog').first();
  await expect(popup).toBeVisible({ timeout: 15000 });
  return popup;
}

/**
 * next-themes reads the `theme` key from localStorage before the first paint and rewrites the <html> class on hydration,
 * so a class added after load is lost. Set the key before any navigation instead.
 */
async function useTheme(page: Page, theme: (typeof THEMES)[number]) {
  await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);
}

async function audit(page: Page, scenario: string, include?: string) {
  await settleTransitions(page);
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  const problems: string[] = [];
  for (const v of violations) {
    const max = baseline[v.id] ?? 0;
    if (v.nodes.length > max) {
      problems.push(
        `${v.id} (${v.impact}): ${v.nodes.length} element(s), ${max} allowed. ${v.help}\n` +
          v.nodes.slice(0, 6).map((n) => `    - ${n.target.join(' ')}: ${n.html.slice(0, 140)}`).join('\n'),
      );
    }
  }
  expect(problems, `\n${scenario}\n${problems.join('\n')}`).toEqual([]);
}

/**
 * Bring the page to its resting colours before axe reads it (every `audit`, FIND-261224-tm2). A control that appears under the pointer (an
 * accordion's chips, the sheet's "Show number", the preview's Cancel) gets `:hover` a moment after it appears, and its colours then move for
 * 150 ms (`transition-[...background-color,color]`): axe reading the page mid-way sees light card text on a half-yellow fill (1.6:1), a state
 * nobody rests in. Both resting states pass. So: park the pointer on an empty page corner (the hover goes away at once, in the event), force the
 * style recalculation (a computed-style read), and wait for the transitions and finite animations themselves to finish (`Animation.finished`),
 * not for a time. Infinite animations (spinner, pulse) never end and are not waited for.
 */
async function settleTransitions(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    const running = () => {
      void getComputedStyle(document.body).color; // forces the style update that starts the transitions the pointer move caused
      return document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
    };
    for (let list = running(); list.length > 0; list = running()) await Promise.all(list.map((a) => a.finished.catch(() => undefined)));
  });
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`${vpName}, ${theme} theme`, () => {
      test.use({ viewport });

      test('event list (discovery page, navbar included)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await audit(page, `list ${vpName} ${theme}`);
      });

      // Story 12.5b: the app shell with a page claiming the bottom-bar slot (fixture route, served only with E2E_FAKE_AUTH=1).
      test('bottom-bar slot claimed (fixture page)', async ({ page }) => {
        test.skip(process.env.E2E_FAKE_AUTH !== '1', 'The fixture route is served only with E2E_FAKE_AUTH=1.');
        await useTheme(page, theme);
        await page.goto('/en/test-bottom-bar');
        await expect(page.getByTestId('fixture-bar')).toBeAttached({ timeout: 15000 });
        await audit(page, `bottom-bar slot ${vpName} ${theme}`);
      });

      test('event detail (modal)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        const firstCard = page.locator('article').first();
        await expect(firstCard).toBeVisible({ timeout: 15000 });
        // The first visit to the modal route can be slow on a cold server: retry the click until the dialog is there.
        await expect(async () => {
          if (!(await page.getByRole('dialog').isVisible())) await firstCard.click();
          await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 40000 });
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        // Story 12.5: the panel is part of the audited page (the sticky footer, or the favorite and share row for an ended event).
        await expect(page.getByRole('dialog').getByRole('region', { name: 'Event actions' })).toBeVisible({ timeout: 15000 });
        await audit(page, `detail modal ${vpName} ${theme}`);
      });

      // Story 12.5 review: the sticky modal footer of a live event (Directions, trust line, three icon controls), opened by its card.
      test('event detail (modal, live event footer)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        // L5 (owner answer Q3): event cards are <article> elements with no anchor, so the card is found by the seeded event's name, and a
        // missing fixture FAILS the run instead of skipping it silently.
        const card = page.locator('article').filter({ hasText: 'Ongoing Culture Fest 2026-2027' }).first();
        await expect(card).toBeVisible({ timeout: 15000 });
        await expect(async () => {
          if (!(await page.getByRole('dialog').isVisible())) await card.click();
          await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 40000 });
        const footer = page.getByRole('dialog').getByRole('region', { name: 'Event actions' });
        await expect(footer).toBeVisible({ timeout: 15000 });
        await expect(footer.getByRole('link', { name: /Directions/ })).toBeVisible();
        await expect(footer.getByText('Opens Google Maps')).toBeVisible();
        await audit(page, `detail modal footer ${vpName} ${theme}`);
      });

      test('event detail (full page)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en/events/ongoing-culture-fest-2026-2027-fixed');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await audit(page, `detail page ${vpName} ${theme}`);
      });

      // Story 12.5: an ended event (notice, favorite and share row, the ended side card) and an upcoming one (bar or side card).
      for (const [label, slug] of [['ended', 'past-jazz-night-2025-fixed'], ['upcoming', 'upcoming-family-workshop-2027-fixed']] as const) {
        test(`event detail (full page, ${label} event)`, async ({ page }) => {
          await useTheme(page, theme);
          await page.goto(`/en/events/${slug}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await expect(page.getByRole('region', { name: 'Event actions' })).toBeVisible({ timeout: 15000 });
          await audit(page, `detail page ${label} ${vpName} ${theme}`);
        });
      }

      // Story 11.25 (PB10): the page body with the primary source row OPEN (the poster or the Instagram embed shown), for the live, upcoming and
      // ended fixtures. The button must exist: a missing row FAILS the run, it never skips.
      for (const [label, slug] of [['live', 'ongoing-culture-fest-2026-2027-fixed'], ['upcoming', 'upcoming-family-workshop-2027-fixed'], ['ended', 'past-jazz-night-2025-fixed']] as const) {
        test(`event detail body (full page, ${label} event, Sources row open)`, async ({ page }) => {
          await useTheme(page, theme);
          await page.goto(`/en/events/${slug}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.getByRole('button', { name: 'View poster' }).click();
          await expect(page.getByRole('button', { name: 'Hide poster' })).toHaveAttribute('aria-expanded', 'true');
          // Opening the row scrolls a short page to its end, where the sticky page header (a fixed overlay) covers whatever control sits at the top of
          // the viewport, and axe reports a covered target as undersized. Audit from the top, where the header covers nothing of the body.
          await page.evaluate(() => window.scrollTo(0, 0));
          await audit(page, `detail page body ${label} sources open ${vpName} ${theme}`);
        });
      }

      test('event detail body (modal, Sources row open)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        const card = page.locator('article').filter({ hasText: 'Ongoing Culture Fest 2026-2027' }).first();
        await expect(card).toBeVisible({ timeout: 15000 });
        await expect(async () => {
          if (!(await page.getByRole('dialog').isVisible())) await card.click();
          await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 40000 });
        await page.getByRole('dialog').getByRole('button', { name: 'View poster' }).click();
        await expect(page.getByRole('dialog').getByRole('button', { name: 'Hide poster' })).toBeVisible();
        await audit(page, `detail modal body sources open ${vpName} ${theme}`);
      });

      // Story 12.10 part B (B7.5): the contact tile idle, revealed and with the preview dialog open, on the page and in the modal (API mocked at
      // the network layer, fictional number). Written for CI; never run by the agent that wrote it.
      test('event detail page (contact section: idle, revealed, preview dialog)', async ({ page }) => {
        await useTheme(page, theme);
        await mockContactApi(page);
        await page.goto(CONTACT_EVENT_PATH);
        const section = page.getByRole('region', { name: 'Contact the organizer' });
        await expect(section).toBeVisible({ timeout: 15000 });
        await audit(page, `contact section idle page ${vpName} ${theme}`);
        await section.getByRole('button', { name: /^Contacts \(\d+\)$/ }).click();
        const sheet = page.getByRole('dialog', { name: 'Contact the organizer' });
        await expect(sheet).toBeVisible();
        await audit(page, `contact sheet idle page ${vpName} ${theme}`);
        await sheet.getByRole('button', { name: 'Show number' }).last().click();
        await expect(sheet.getByText(CONTACT_NUMBER)).toBeVisible();
        await audit(page, `contact section revealed page ${vpName} ${theme}`);
        await sheet.getByRole('button', { name: 'Message on WhatsApp' }).click();
        await expect(page.getByRole('dialog', { name: 'Preview your message' })).toBeVisible();
        await audit(page, `contact preview dialog page ${vpName} ${theme}`);
      });

      test('event detail modal (contact section: idle, revealed, preview dialog)', async ({ page }) => {
        await useTheme(page, theme);
        await mockContactApi(page);
        await page.goto('/en');
        const card = page.locator('article').filter({ hasText: 'Ongoing Culture Fest 2026-2027' }).first();
        await expect(card).toBeVisible({ timeout: 15000 });
        await expect(async () => {
          if (!(await page.getByRole('dialog').isVisible())) await card.click();
          await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 40000 });
        const section = page.getByRole('dialog').getByRole('region', { name: 'Contact the organizer' });
        await expect(section).toBeVisible({ timeout: 15000 });
        await audit(page, `contact section idle modal ${vpName} ${theme}`);
        await section.getByRole('button', { name: /^Contacts \(\d+\)$/ }).click();
        const sheet = page.getByRole('dialog', { name: 'Contact the organizer' });
        await expect(sheet).toBeVisible();
        await audit(page, `contact sheet idle modal ${vpName} ${theme}`);
        await sheet.getByRole('button', { name: 'Show number' }).last().click();
        await expect(sheet.getByText(CONTACT_NUMBER)).toBeVisible();
        await audit(page, `contact section revealed modal ${vpName} ${theme}`);
        await sheet.getByRole('button', { name: 'Message on WhatsApp' }).click();
        await expect(page.getByRole('dialog', { name: 'Preview your message' })).toBeVisible();
        await audit(page, `contact preview dialog modal ${vpName} ${theme}`);
      });

      // Story 12.6 Part A: the "Choose registration (N)" button and the open sheet (rows: plain, shortener caution, low-confidence mark), on the page and
      // in the modal (API mocked at the network layer, fictional hosts). Written for CI; never run by the agent that wrote it. A violation is a
      // finding in the new code, never a baseline entry.
      test('event detail page (registration sheet: button, open sheet)', async ({ page }) => {
        await useTheme(page, theme);
        await mockRegistrationSheetApi(page, { lowConfidence: true });
        await page.goto(SHEET_EVENT_PATH);
        const button = page.getByRole('button', { name: /^Choose registration \(3\)/ }).filter({ visible: true }).first();
        await expect(button).toBeVisible({ timeout: 15000 });
        await audit(page, `registration sheet button page ${vpName} ${theme}`);
        await button.click();
        await expect(page.getByRole('dialog', { name: 'Choose registration' })).toBeVisible();
        await audit(page, `registration sheet open page ${vpName} ${theme}`);
      });

      // Story 12.6 Part B: the "Price" section of the seeded fictional event (five tiers: collapsed to two rows by default). The collapsed page is
      // audited by the plain event-detail scenarios; here the toggle is pressed so the vendor and ended rows are audited too. Written for CI.
      test('event detail page (price section expanded)', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto(SHEET_EVENT_PATH);
        const toggle = page.getByRole('button', { name: 'Show all prices (5)' });
        await expect(toggle).toBeVisible({ timeout: 15000 });
        await toggle.scrollIntoViewIfNeeded();
        await toggle.click();
        await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible();
        await expect(page.getByText('Pre-sale')).toBeVisible();
        await audit(page, `price section expanded page ${vpName} ${theme}`);
      });

      // Story 12.6 Part B (review): the same section inside the popup (the seeded, unmocked event), collapsed and then expanded. Written for CI.
      test('event detail modal (price section: collapsed, expanded)', async ({ page }) => {
        await useTheme(page, theme);
        const popup = await openSeededEventModal(page);
        const toggle = popup.getByRole('button', { name: 'Show all prices (5)' });
        await expect(toggle).toBeVisible({ timeout: 15000 });
        await toggle.scrollIntoViewIfNeeded();
        await audit(page, `price section collapsed modal ${vpName} ${theme}`);
        await toggle.click();
        await expect(popup.getByRole('button', { name: 'Show less' })).toBeVisible();
        await expect(popup.getByText('Pre-sale')).toBeVisible();
        await audit(page, `price section expanded modal ${vpName} ${theme}`);
      });

      test('event detail modal (registration sheet: button, open sheet)', async ({ page }) => {
        await useTheme(page, theme);
        await mockRegistrationSheetApi(page, { lowConfidence: true });
        const popup = await openSeededEventModal(page);
        const button = popup.getByRole('button', { name: /^Choose registration \(3\)/ }).filter({ visible: true }).first();
        await expect(button).toBeVisible({ timeout: 15000 });
        await audit(page, `registration sheet button modal ${vpName} ${theme}`);
        await button.click();
        await expect(page.getByRole('dialog', { name: 'Choose registration' })).toBeVisible();
        await audit(page, `registration sheet open modal ${vpName} ${theme}`);
      });

      // The three first-party `/go/` pages. The rate-limited page takes its wait from the internal header the `/go/` route sets; the call and
      // warning pages need a signed token or a real id, so only their content for a missing token / an unknown id (the unavailable content that
      // every refused request gets) is reachable without server secrets.
      test('/go/ pages: rate-limited (with and without a wait), call and warning (unavailable content)', async ({ page }) => {
        await useTheme(page, theme);
        await page.setExtraHTTPHeaders({ 'x-festgrid-go-retry-after': '120' });
        await page.goto('/en/link-rate-limited');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('timer')).toBeVisible();
        await audit(page, `rate-limited page with countdown ${vpName} ${theme}`);
        await page.setExtraHTTPHeaders({});
        await page.goto('/en/link-rate-limited');
        await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
        await audit(page, `rate-limited page unknown wait ${vpName} ${theme}`);
        await page.goto('/en/link-call');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await audit(page, `call page without token ${vpName} ${theme}`);
        await page.goto('/en/link-warning/ro_00000000-0000-4000-8000-000000000009');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await audit(page, `warning page unknown id ${vpName} ${theme}`);
      });
    });
  }
}

// Owner prototype v3 (2026-12-22): the drawer's time toggle, the category and type accordions (open) and the location popup, in both themes at desktop and phone width.
// (The time filter was the dropdown of Story 11.22 before.)
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`filter drawer (${vpName}, ${theme})`, () => {
      test.use({ viewport });

      test('time toggle: has no axe violations with the five choices visible', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
        await openFilterDrawer(page);
        await expect(page.getByRole('radiogroup', { name: 'Filter events by time' })).toBeVisible();
        for (const name of ['Any', 'Today', 'Tomorrow', 'Weekend', 'Date']) await expect(page.getByRole('radio', { name, exact: true })).toBeVisible();
        await page.getByRole('radio', { name: 'Date', exact: true }).click();
        await expect(page.getByLabel('Pick a date')).toBeVisible();
        await audit(page, `time toggle ${vpName} ${theme}`);
      });

      test('category and type accordions: no axe violations while open, with a chosen chip', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
        await openFilterDrawer(page);
        await page.getByRole('button', { name: 'Category', exact: true }).click();
        await page.getByRole('button', { name: 'Music', exact: true }).click();
        await audit(page, `category accordion open ${vpName} ${theme}`);
        await page.getByRole('button', { name: 'Type', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Festival', exact: true })).toBeVisible();
        await audit(page, `type accordion open ${vpName} ${theme}`);
      });

      test('sign-in prompt from the location button (signed out): no axe violations', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en');
        await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
        await openFilterDrawer(page);
        await page.getByTestId('location-filter-trigger').click();
        await expect(page.getByTestId('login-prompt')).toBeVisible();
        await audit(page, `sign-in prompt ${vpName} ${theme}`);
      });
    });
  }
}

// Story 12.5, layout fix L8: the event kebab's menu (a popover in a portal) on the page, opened, at phone and desktop width in both themes.
// Written in the code review of 2026-12-17; NOT run in a session without a browser (the CI end-to-end job is the proof).
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`More actions menu, opened (${vpName}, ${theme})`, () => {
      test.use({ viewport });

      test('has no axe violations with the menu open', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en/events/ongoing-culture-fest-2026-2027-fixed');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.getByRole('button', { name: 'More actions' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        // The menu fades in: a scan in the middle of it measures blended colours.
        await expect(page.getByRole('menu')).toHaveCSS('opacity', '1');
        await audit(page, `more actions menu open ${vpName} ${theme}`);
      });
    });
  }
}

test.describe('popups (desktop, light)', () => {
  test.use({ viewport: VIEWPORTS.desktop });

  test('a filter dropdown, opened', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await openFilterDrawer(page);
    await page.getByRole('button', { name: 'Type', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Festival', exact: true })).toBeVisible();
    await audit(page, 'filter dropdown open desktop light');
  });

  test('the More actions menu on the event detail, opened', async ({ page }) => {
    await page.goto('/en/events/ongoing-culture-fest-2026-2027-fixed');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const more = page.getByRole('button', { name: 'More actions' });
    test.skip((await more.count()) === 0, 'no actions are offered to this viewer');
    await more.click();
    await expect(page.getByRole('menu')).toBeVisible();
    // The menu fades in: a scan in the middle of it measures blended colours.
    await expect(page.getByRole('menu')).toHaveCSS('opacity', '1');
    await audit(page, 'more actions menu open desktop light');
  });
});

for (const theme of THEMES) {
  test.describe(`signed in (desktop, ${theme})`, () => {
    const storageState = process.env.E2E_AUTH_USER_STORAGE_STATE ?? process.env.E2E_AUTH_STORAGE_STATE;
    test.skip(!storageState, 'Set E2E_FAKE_AUTH=1 to run the signed-in scenarios.');
    test.use({ viewport: VIEWPORTS.desktop, storageState: storageState as string });

    test('navbar with the profile menu open', async ({ page }) => {
      await useTheme(page, theme);
      await page.goto('/en');
      await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
      // The signed-in profile trigger (the mobile bar is hidden at this width); it appears once the session has loaded.
      await profileMenuTrigger(page).first().click();
      await expect(page.getByTestId('user-menu').filter({ visible: true })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
      // Story 15.3: the History entry is spoken by name and links to the page.
      await expect(page.getByTestId('user-menu').filter({ visible: true }).getByRole('link', { name: /^(Viewed history|Riwayat dilihat)/ })).toHaveAttribute('href', /\/history$/);
      await audit(page, `profile menu open desktop ${theme}`);
    });

    // Story 11.28: the AI entry is closed. The settings page shows the coming-soon note, and the drawer's AI button opens a small popover.
    test('settings: AI filters page with the coming-soon note', async ({ page }) => {
      await useTheme(page, theme);
      await page.goto('/en/settings/ai-filters');
      await expect(page.getByTestId('ai-filters-coming-soon')).toBeVisible({ timeout: 15000 });
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
      await audit(page, `ai filters settings desktop ${theme}`);
    });

    test('filter drawer with the AI coming-soon popover open', async ({ page }) => {
      await useTheme(page, theme);
      await page.goto('/en');
      await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
      await openFilterDrawer(page);
      await page.getByRole('button', { name: 'Filter with AI' }).click();
      await expect(page.getByText('AI filters are coming soon.')).toBeVisible();
      // The popover fades in (~150 ms): a scan in the middle of it measures blended colours. `audit` then settles the hover transitions.
      await expect(page.getByTestId('ai-coming-soon-popover')).toHaveCSS('opacity', '1');
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
      await audit(page, `filter drawer ai coming soon desktop ${theme}`);
    });

    test('favorites page', async ({ page }) => {
      await useTheme(page, theme);
      await page.goto('/en/favorites');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
      await audit(page, `favorites desktop ${theme}`);
    });
  });
}

// Story 12.4a: the "Link blocks" tab of Moderator Tools as a moderator, at phone and desktop width in both themes: the idle form, the form with
// inline errors, the list with an entry (a made-up host added through the page and removed again) and the open confirm dialog.
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`moderator link blocks (${vpName}, ${theme})`, () => {
      const storageState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;
      test.skip(!storageState, 'Set E2E_FAKE_AUTH=1 to run the moderator scenarios.');
      test.use({ viewport, storageState: storageState as string });

      test('idle, with inline errors, with an entry and with the confirm dialog open', async ({ page }) => {
        await useTheme(page, theme);
        await page.goto('/en/moderator/tools?tab=link-blocks');
        await expect(page.getByRole('heading', { level: 2, name: 'Add a block' })).toBeVisible();
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await audit(page, `link blocks idle ${vpName} ${theme}`);

        await page.getByRole('button', { name: 'Add block' }).click();
        await expect(page.getByText('Enter a host.')).toBeVisible();
        await audit(page, `link blocks inline error ${vpName} ${theme}`);

        await page.getByRole('radio', { name: 'One link' }).click();
        await audit(page, `link blocks single-link form ${vpName} ${theme}`);
        await page.getByRole('radio', { name: 'A whole host' }).click();

        const host = `axe-${vpName}-${theme}-${Date.now()}.blocked.example`;
        // Whatever fails below, the entry made here is removed again in `finally` (the seed must not keep a block after a red run).
        let removed = false;
        try {
          await page.getByLabel('Host or web address').fill(host);
          await page.getByLabel('Reason').fill('Made-up reason for the accessibility run');
          await page.getByRole('button', { name: 'Add block' }).click();
          await expect(page.getByTestId('link-block-entry').filter({ hasText: host })).toBeVisible();
          await audit(page, `link blocks with an entry ${vpName} ${theme}`);

          await page.getByRole('button', { name: `Remove block ${host}` }).click();
          await expect(page.getByRole('alertdialog')).toBeVisible();
          await audit(page, `link blocks confirm dialog ${vpName} ${theme}`);
          await page.getByRole('alertdialog').getByRole('button', { name: 'Remove block' }).click();
          await expect(page.getByTestId('link-block-entry').filter({ hasText: host })).toHaveCount(0);
          removed = true;
        } finally {
          if (!removed) await removeLeftoverBlock(page, host);
        }
      });
    });
  }
}

// Story 16.8 (AC 22): the Scout filter editor on its fixture page (served only with E2E_FAKE_AUTH=1; GraphQL answers made up): the sheet, the discard
// dialog, the location dialog over the sheet and the cap popup, at phone and desktop width in both themes. Run once with E2E_FAKE_AUTH=1 in the round-2 fix session.
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`scout filter editor (${vpName}, ${theme})`, () => {
      const storageState = process.env.E2E_AUTH_USER_STORAGE_STATE;
      test.skip(!storageState, 'Set E2E_FAKE_AUTH=1 to run the signed-in scenarios.');
      test.use({ viewport, storageState: storageState as string });

      test('sheet, discard dialog and location dialog over the sheet', async ({ page }) => {
        await mockScoutApi(page);
        await useTheme(page, theme);
        await page.goto(SCOUT_EDITOR_ROUTE);
        await expect(page.getByTestId('open-filter-1')).toBeEnabled({ timeout: 15000 });
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await page.getByTestId('open-filter-1').click();
        const sheet = page.getByRole('dialog', { name: 'Filter 1' });
        await expect(sheet.getByRole('button', { name: 'Save filter' })).toBeVisible();
        await audit(page, `scout editor sheet ${vpName} ${theme}`);

        await sheet.getByRole('button', { name: /^Location/ }).click();
        await expect(page.getByRole('dialog', { name: 'Choose event location' })).toBeVisible();
        await audit(page, `scout editor location dialog over the sheet ${vpName} ${theme}`);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog', { name: 'Choose event location' })).toBeHidden();

        await sheet.getByLabel('Keyword').fill('Fictional Jazz Night');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeVisible();
        await audit(page, `scout editor discard dialog ${vpName} ${theme}`);
      });

      test('cap popup', async ({ page }) => {
        await mockScoutApi(page, { capOnCreate: true });
        await useTheme(page, theme);
        await page.goto(SCOUT_EDITOR_ROUTE);
        await page.getByTestId('open-new-filter').click();
        const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
        await sheet.getByLabel('Keyword').fill('Fictional Fair');
        await sheet.getByRole('button', { name: 'Save filter' }).click();
        await expect(page.getByRole('dialog', { name: 'More saved filters are coming soon' })).toBeVisible();
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await audit(page, `scout editor cap popup ${vpName} ${theme}`);
      });
    });
  }
}

// Story 16.10 (review round 2, frontend-ui.md Accessibility rule 8): the Scout page itself, signed in with made-up GraphQL answers (E2E_FAKE_AUTH=1):
// the empty state, then the filter rows with their event list under a day heading, at phone and desktop width in both themes. Not run in the
// session that wrote it (no browser stack there): the owner or CI runs it.
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    test.describe(`scout page (${vpName}, ${theme})`, () => {
      const storageState = process.env.E2E_AUTH_USER_STORAGE_STATE;
      test.skip(!storageState, 'Set E2E_FAKE_AUTH=1 to run the signed-in scenarios.');
      test.use({ viewport, storageState: storageState as string });

      test('empty state, then the rows and the event list', async ({ page }) => {
        await mockScoutPageApi(page);
        await useTheme(page, theme);
        await page.goto('/en/scout');
        await expect(page.getByRole('button', { name: 'Add your first filter' })).toBeVisible({ timeout: 15000 });
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
        await audit(page, `scout page empty ${vpName} ${theme}`);

        await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade')]);
        await page.goto('/en/scout');
        await expect(page.getByRole('heading', { level: 2 }).nth(1)).toBeVisible({ timeout: 15000 });
        await audit(page, `scout page with a filter and events ${vpName} ${theme}`);
      });

      // Story 16.11 (B7): rows with an off and an on bell (the PRO mark, the waiting line), the editor header with a bell, and forced colours for the on state.
      test('rows with an off and an on bell, the editor header, and forced colours', async ({ page }) => {
        await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade'), madeUpFilter('made-up-filter-2', 2, 'Fictional Market', true)]);
        await useTheme(page, theme);
        await page.goto('/en/scout');
        await expect(page.getByRole('button', { name: 'Notifications for filter 2, PRO' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });
        await audit(page, `scout page with an off and an on bell ${vpName} ${theme}`);

        await page.getByRole('button', { name: /^Edit filter 2/ }).click();
        await expect(page.getByRole('dialog', { name: 'Filter 2' }).getByRole('button', { name: 'Notifications for filter 2, PRO' })).toBeVisible();
        await audit(page, `scout editor header with a bell ${vpName} ${theme}`);
        await page.keyboard.press('Escape');
        // Wait for the sheet to be gone (its exit animation) before the media changes under it: no race with the closing dialog.
        await expect(page.getByRole('dialog', { name: 'Filter 2' })).toBeHidden();

        // The system palette follows the theme: a light forced palette under the dark theme is not a state a user can have.
        await page.emulateMedia({ forcedColors: 'active', colorScheme: theme });
        await expect(page.getByRole('button', { name: 'Notifications for filter 2, PRO' })).toBeVisible();
        // Only the filter rows (the bells, the PRO mark, the waiting line): under forced-colour emulation axe also flags the app shell's menu
        // labels, the location banner and the Add button, which this story does not touch (not verified on a real forced-colour system).
        await audit(page, `scout page bell on, forced colours ${vpName} ${theme}`, '[data-scout-filter-row="filter"]');
      });
    });
  }
}
