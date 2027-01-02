import { test, expect, type Locator, type Page } from '@playwright/test';
import { checkPopupContainment, measurePopup, settleLayout } from '@festgrid/visual-audit/page-overflow';
import { FIXTURE_JOB_IDS } from '../../../packages/database/seed';
import { blockReextractWrites } from './reextract-guard';
import { CONTACT_EVENT_PATH, mockContactApi } from './registration-contact-mock';
import { SHEET_EVENT_PATH, mockRegistrationSheetApi } from './registration-sheet-mock';

import { openFilterDrawer } from './helpers/filters';
import { profileMenuTrigger } from './helpers/profile-menu';
import { mockGraphqlOperations } from './helpers/link-blocks';
import { mockScoutApi, SCOUT_EDITOR_ROUTE } from './helpers/scout-editor';
/**
 * Popups, dropdowns, dialogs and sheets must stay usable on small screens: the opened box fits the
 * viewport, and once scrolled to its end the last option is visible. (A popover taller than a phone
 * with no max-height used to hide its bottom categories.)
 *
 * Short viewports matter as much as narrow ones, so landscape phones are included.
 *
 * The seeded finished previews are young (finished 2 to 3 minutes before the seed) and the chip and Apply windows are 30 minutes: global setup re-seeds before every
 * run, but a spec started more than about 25 minutes after that seed will find chips and previews gone. Re-seed (start the run again) before each run.
 */

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
  { width: 412, height: 915 },
  { width: 667, height: 375 },
];
/** Radix animates popups in (~150ms) and positions them after layout. */
const POPUP_SETTLE_MS = 500;

test.setTimeout(180_000);

interface PopupScenario {
  name: string;
  route: string;
  /** Opens the popup and returns its root element. */
  open: (page: Page) => Promise<Locator>;
  /** Session needed to reach the trigger. */
  session?: 'user' | 'moderator';
}

const POPOVER = '[data-radix-popper-content-wrapper] > [data-state="open"]';
// Radix dialogs carry data-state (the AI coming-soon popover of Story 11.28 is a Radix popover too). Closed Radix dialogs unmount.
const DIALOG = '[role="dialog"], [role="alertdialog"]';
/** Every blocked Re-extract write of a scenario lands here; the test asserts it stays empty (a blocked write would otherwise pass silently). */
const attemptedWrites: string[] = [];
const EVENT_ROUTE = '/en/events/ongoing-culture-fest-2026-2027-fixed';

/**
 * Story 10.3a (show the subscription cap refusal and the upgrade call to action): answers the SubscribeToAccount operation with the typed
 * cap refusal and never lets it reach the server (a real fifth subscribe would start the classify-then-scrape cascade, a vendor call).
 */
async function routeCapRefusal(page: Page): Promise<void> {
  await page.route('**/api/graphql', async (route) => {
    const post = route.request().postDataJSON() as { operationName?: string; query?: string } | null;
    if (post?.operationName !== 'SubscribeToAccount' && !/mutation\s+SubscribeToAccount\b/.test(post?.query ?? '')) return route.fallback();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: null, errors: [{ message: 'Subscription limit reached', extensions: { code: 'SUBSCRIPTION_CAP_REACHED', activeCount: 4, reservedCount: 1, cap: 5 } }] }),
    });
  });
}

const scenarios: PopupScenario[] = [
  // Since 2026-12-22 (owner prototype v3) the time filter is a three-way toggle and Category and Type are accordions inside the drawer
  // (no popups; their layout is covered by a11y.spec.ts and filter.spec.ts). The location filter is a popup dialog.
  {
    name: 'discovery: sign-in prompt from the location button',
    route: '/en', // signed out: the location button asks to sign in
    open: async (page) => {
      await openFilterDrawer(page);
      await page.getByTestId('location-filter-trigger').click();
      return page.getByTestId('login-prompt');
    },
  },
  {
    name: 'discovery: location popup',
    route: '/en',
    session: 'user', // the location filter is only offered to signed-in viewers
    open: async (page) => {
      await openFilterDrawer(page);
      await page.getByTestId('location-filter-trigger').click();
      return page.locator(DIALOG).last();
    },
  },
  {
    // Story 11.28: while the AI entry is closed the button opens a small "coming soon" popover (it used to open the AI overlay).
    // The loop below checks it at every width and closes it with Escape.
    name: 'discovery: Filter with AI coming-soon popover',
    route: '/en',
    session: 'user', // the AI filter is only offered to signed-in viewers
    open: async (page) => {
      await openFilterDrawer(page);
      await page.getByRole('button', { name: 'Filter with AI' }).click();
      await expect(page.getByText('AI filters are coming soon.')).toBeVisible();
      return page.locator(DIALOG).last();
    },
  },
  {
    // Story 12.5, layout fix L8: the event kebab's menu (a portal popover). Written in the code review of 2026-12-17, not run without a browser.
    name: 'event detail: More actions menu',
    route: '/en/events/ongoing-culture-fest-2026-2027-fixed',
    open: async (page) => {
      await page.getByRole('button', { name: 'More actions' }).click();
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      return menu;
    },
  },
  {
    name: 'calendar: week picker popover',
    route: '/en/my-calendar',
    session: 'user',
    open: async (page) => {
      await page.getByRole('button', { name: 'Select week' }).click();
      return page.locator(POPOVER);
    },
  },
  {
    name: 'account settings: Add API Key dialog',
    route: '/en/settings/account',
    session: 'moderator',
    open: async (page) => {
      await page.getByRole('button', { name: 'Add API Key' }).click();
      return page.locator(DIALOG).last();
    },
  },
  {
    name: 'widgets: Create Widget dialog',
    route: '/en/settings/widgets',
    session: 'user',
    open: async (page) => {
      await page.getByRole('button', { name: 'Create Widget' }).click();
      return page.locator(DIALOG).last();
    },
  },
  {
    // The modal a card click opens (an intercepted route), not the direct page: its content sits in a
    // single-column grid, where one wide child used to stretch the whole column past the screen.
    name: 'event detail modal (moderator): content and Re-extract control',
    route: '/en',
    session: 'moderator',
    open: async (page) => {
      await page.locator('article h3').first().click();
      await page.waitForURL(/\/en\/events\//);
      // Story 10.6a: a source post with a recent job of the moderator shows its chip instead of the button (the seed has such rows).
      await expect(page.getByRole('button', { name: 'Re-extract' }).or(page.getByTestId('job-chip')).first()).toBeVisible({ timeout: 30_000 });
      return page.locator(DIALOG).last();
    },
  },
  {
    // Story 10.4: the shared job progress dialog, on the e2e-only fixture page (no start point mounts it until the adoption stories): an open
    // job (Minimize) and the tallest ended state (a failed job with Retry, a result link and a refusal notice) with a very long handle.
    name: 'job progress dialog: open job (fixture page)',
    route: '/en/test-job-progress',
    session: 'user',
    open: async (page) => {
      await page.getByRole('button', { name: 'Open running job' }).click();
      return page.getByTestId('job-progress-dialog');
    },
  },
  {
    name: 'job progress dialog: failed job with Retry, result link and notice (fixture page)',
    route: '/en/test-job-progress',
    session: 'user',
    open: async (page) => {
      await page.getByRole('button', { name: 'Open failed job' }).click();
      const dialog = page.getByTestId('job-progress-dialog');
      await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible();
      return dialog;
    },
  },
  {
    // Story 10.3a: the Subscribe dialog with the cap notice inline, in Indonesian (the longest sentence), at every popup viewport.
    name: 'account settings: Subscribe dialog with the cap notice (Indonesian)',
    route: '/id/settings/account?tab=subscriptions',
    session: 'moderator',
    open: async (page) => {
      await routeCapRefusal(page);
      await page.getByRole('button', { name: 'Berlangganan Akun' }).first().click();
      const dialog = page.getByRole('dialog');
      const field = dialog.getByPlaceholder('misal, jkt_festivals');
      await field.fill('an_account_with_a_really_long_handle_name_for_wrapping_checks');
      // Enter, not a click: the voted-account suggestion list under the field sits over the Subscribe button.
      await field.press('Enter');
      await expect(dialog.getByTestId('subscription-cap-notice')).toBeVisible();
      return dialog;
    },
  },
  // The cap dialog of the event page's source-account toggle (Story 10.3a) had two scenarios here (direct page and modal). The organizer row that held that toggle was
  // removed from the event page (owner 2026-12-23), and the e2e data has no coauthors, so neither can be opened any more. The dialog stays covered by the scenario above and by `subscription-cap.spec.ts`.
  {
    // Story 10.6a (show the Re-extract progress, the missing-images banner and Retry): the Re-extract dialog is opened from the chip of a SEEDED job
    // (the tallest content: the banner with the missing images, the cause, Retry and the preview). The old scenario clicked Re-extract, which would start a
    // real job: e2e never clicks Re-extract, Retry or Apply, and the writes are blocked behind that rule.
    name: 'event detail (moderator): Re-extract dialog from a seeded job chip',
    route: EVENT_ROUTE,
    session: 'moderator',
    open: async (page) => {
      await blockReextractWrites(page, attemptedWrites);
      const chip = page.getByTestId('job-chip').first();
      await expect(chip).toBeVisible({ timeout: 30_000 });
      await chip.click();
      const dialog = page.getByTestId('job-progress-dialog');
      await expect(dialog.getByTestId('reextract-images-warning')).toBeVisible({ timeout: 30_000 });
      return dialog;
    },
  },
  {
    // An open job: the stepper view of the same dialog.
    name: 'event detail (moderator): Re-extract dialog of a running job (seeded chip)',
    route: '/en/events/past-jazz-night-2025-fixed',
    session: 'moderator',
    open: async (page) => {
      await blockReextractWrites(page, attemptedWrites);
      const chip = page.getByTestId('job-chip').first();
      await expect(chip).toBeVisible({ timeout: 30_000 });
      await chip.click();
      const dialog = page.getByTestId('job-progress-dialog');
      await expect(dialog.getByRole('list', { name: 'Steps' })).toBeVisible();
      return dialog;
    },
  },
  {
    // The same dialog opened from "Open the preview" on a job's own page.
    name: 'job page (moderator): Open the preview dialog',
    route: `/en/jobs/${FIXTURE_JOB_IDS.moderatorPreviewLimits}`,
    session: 'moderator',
    open: async (page) => {
      await blockReextractWrites(page, attemptedWrites);
      await page.getByTestId('job-open-preview').click();
      const dialog = page.getByTestId('job-progress-dialog');
      await expect(dialog.getByTestId('reextract-images-warning')).toBeVisible({ timeout: 30_000 });
      return dialog;
    },
  },
  {
    // Story 12.10 part B (B7.5): the WhatsApp message preview dialog with a long fictional message; it must fit the viewport and scroll inside itself.
    name: 'event page: the WhatsApp preview dialog (long message)',
    route: CONTACT_EVENT_PATH,
    open: async (page) => {
      await mockContactApi(page, { longContent: true });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /^Contacts \(\d+\)$/ }).click();
      await page.getByRole('button', { name: 'Message on WhatsApp' }).click();
      return page.getByRole('dialog', { name: 'Preview your message' });
    },
  },
  {
    // Story 12.6 Part C: the contact sheet (a long fictional message and masked number); a bottom sheet below lg, a dialog from lg, scrolling inside itself.
    name: 'event page: the contact sheet (long message and number)',
    route: CONTACT_EVENT_PATH,
    open: async (page) => {
      await mockContactApi(page, { longContent: true });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /^Contacts \(\d+\)$/ }).click();
      return page.getByRole('dialog', { name: 'Contact the organizer' });
    },
  },
  {
    // Story 12.6 Part A: the sheet of registration options with three rows (one low-confidence) and a long fictional label; it must fit the
    // viewport (a bottom sheet below lg, a dialog from lg) and scroll inside itself so the last row is reachable on 320 x 568.
    name: 'event page: the registration sheet (three options, long label)',
    route: SHEET_EVENT_PATH,
    open: async (page) => {
      await mockRegistrationSheetApi(page, { lowConfidence: true, longLabel: true });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /^Choose registration \(3\)/ }).filter({ visible: true }).first().click();
      return page.getByRole('dialog', { name: 'Choose registration' });
    },
  },
  {
    // Story 12.6 Part B (review round 2): the event popup (a card click, an intercepted route: a different route from the direct page, which
    // `responsive-overflow-events.spec.ts` covers) with the price section EXPANDED, the tallest state of the five-tier fictional event. The popup must
    // fit the viewport, scroll inside itself and have no `scrollWidth > clientWidth`. Written for CI; one click, like the moderator scenario above.
    name: 'event detail modal: the price section expanded',
    route: '/en',
    open: async (page) => {
      await page.locator('article h3', { hasText: 'Ongoing Culture Fest 2026-2027' }).first().click();
      await page.waitForURL(/\/en\/events\//);
      const dialog = page.locator(DIALOG).last();
      const toggle = dialog.getByRole('button', { name: 'Show all prices (5)' });
      await expect(toggle).toBeVisible({ timeout: 30_000 });
      await toggle.scrollIntoViewIfNeeded();
      await toggle.click();
      await expect(dialog.getByRole('button', { name: 'Show less' })).toBeVisible();
      await expect(dialog.getByText('Pre-sale')).toBeVisible();
      return dialog;
    },
  },
  {
    // Story 10.13 (notify when a job finishes): the profile menu with the Jobs badge. The count is routed (99 ended jobs, the largest the server
    // returns) so the "9+" bubble and the longest sentence are measured whatever the seed's watermark is; nothing reaches the server for it.
    name: 'profile menu (user): the Jobs entry with a badge',
    route: '/en/favorites',
    session: 'user',
    open: async (page) => {
      await page.route('**/api/graphql', async (route) => {
        const post = route.request().postDataJSON() as { operationName?: string; query?: string } | null;
        if (post?.operationName !== 'jobsFinishedSinceLastOpened' && !/query\s+jobsFinishedSinceLastOpened\b/.test(post?.query ?? '')) return route.fallback();
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { jobsFinishedSinceLastOpened: 99 } }) });
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await profileMenuTrigger(page).click();
      const menu = page.getByTestId('user-menu').filter({ visible: true });
      await expect(menu.getByRole('link', { name: /^Jobs/ })).toHaveAccessibleName('Jobs 99 jobs finished since you last looked', { timeout: 30_000 });
      // The menu's list is its scroll container (the header stays put); it is the box that must fit and reach Log Out.
      return menu.locator('ul');
    },
  },
  {
    // Story 12.4a: the destructive confirm of the "Link blocks" tab, opened for an entry with a long event-link id (the tallest and widest content).
    // The list answer is made up (fictional host and id) so nothing depends on, or writes to, the seed; the dialog is cancelled, never confirmed.
    name: 'moderator link blocks: Remove confirm dialog for a long id',
    route: '/en/moderator/tools?tab=link-blocks',
    session: 'moderator',
    open: async (page) => {
      const longId = 'el_3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b_AbCdEfGhIjKlMnOpQrSt_-';
      await mockGraphqlOperations(page, {
        OutboundLinkBlocks: () => ({
          outboundLinkBlocks: [{ id: 'made-up-1', kind: 'LINK', host: null, targetId: longId, reason: 'Made-up reason', createdByUserId: 'made-up-user', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null }],
        }),
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: `Remove block ${longId}` }).click();
      return page.getByRole('alertdialog').or(page.getByRole('dialog')).first();
    },
  },
  {
    // Story 13.1 part B: the Dissolve confirm of the "Event groups" tab. The answers are made up (fictional names and uuids), nothing is written;
    // the dialog is cancelled, never confirmed. Needs `E2E_FAKE_AUTH=1` (a moderator session); may be recorded as not run in a sandbox.
    name: 'moderator event groups: Dissolve confirm dialog',
    route: '/en/moderator/tools?tab=event-groups&group=3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b',
    session: 'moderator',
    open: async (page) => {
      const group = {
        id: '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b', name: 'Sample Run With A Rather Long Made-Up Group Name', kind: 'SERIES', source: 'SERIES_CROSS_ACCOUNT', status: 'ACTIVE',
        needsReview: true, memberCount: 1, windowStartDate: '2026-03-01', windowEndDate: '2026-06-14', anchorEvent: null,
        members: [{ id: 'made-up-e1', slug: 'sample-run-one', eventName: 'Sample Run One', location: 'Sample Park', schedules: [{ id: 'made-up-s1', isMainSchedule: true, eventStartDate: '2026-03-01', eventEndDate: null }] }],
      };
      await mockGraphqlOperations(page, { ModeratorEventGroup: () => ({ moderatorEventGroup: group }) });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Dissolve group' }).click();
      return page.getByRole('alertdialog').or(page.getByRole('dialog')).first();
    },
  },
  // Story 16.8 (AC 22): the Scout filter editor on its fixture page (the GraphQL answers are made up; nothing is written). Run once with
  // E2E_FAKE_AUTH=1 in the round-2 fix session; the CI end-to-end job runs it again.
  {
    name: 'scout filter editor: the sheet of an existing filter (fixture page)',
    route: SCOUT_EDITOR_ROUTE,
    session: 'user',
    open: async (page) => {
      await mockScoutApi(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('open-filter-1')).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId('open-filter-1').click();
      const sheet = page.getByRole('dialog', { name: 'Filter 1' });
      await expect(sheet.getByRole('button', { name: 'Save filter' })).toBeVisible(); // the footer stays in view
      return sheet;
    },
  },
  {
    name: 'scout filter editor: the discard dialog (fixture page)',
    route: SCOUT_EDITOR_ROUTE,
    session: 'user',
    open: async (page) => {
      await mockScoutApi(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      // The list loads after hydration: an enabled "Open filter 1" means the page is live (a click before it is lost).
      await expect(page.getByTestId('open-filter-1')).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId('open-new-filter').click();
      await page.getByRole('dialog', { name: /^Filter \d/ }).getByLabel('Keyword').fill('Fictional Parade');
      await page.getByRole('button', { name: 'Close' }).first().click();
      return page.getByRole('alertdialog', { name: 'Discard your changes?' });
    },
  },
  {
    name: 'scout filter editor: the location dialog over the sheet (fixture page)',
    route: SCOUT_EDITOR_ROUTE,
    session: 'user',
    open: async (page) => {
      await mockScoutApi(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      // The list loads after hydration: an enabled "Open filter 1" means the page is live (a click before it is lost).
      await expect(page.getByTestId('open-filter-1')).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId('open-new-filter').click();
      await page.getByRole('dialog', { name: /^Filter \d/ }).getByRole('button', { name: /^Location/ }).click();
      return page.getByRole('dialog', { name: 'Choose event location' });
    },
  },
  {
    name: 'scout filter editor: the coming-soon popup after the cap refusal (fixture page)',
    route: SCOUT_EDITOR_ROUTE,
    session: 'user',
    open: async (page) => {
      await mockScoutApi(page, { capOnCreate: true });
      await page.reload({ waitUntil: 'domcontentloaded' });
      // The list loads after hydration: an enabled "Open filter 1" means the page is live (a click before it is lost).
      await expect(page.getByTestId('open-filter-1')).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId('open-new-filter').click();
      const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
      await sheet.getByLabel('Keyword').fill('Fictional Fair');
      await sheet.getByRole('button', { name: 'Save filter' }).click();
      return page.getByRole('dialog', { name: 'More saved filters are coming soon' });
    },
  },
];

for (const scenario of scenarios) {
  test.describe(scenario.name, () => {
    const state = scenario.session === 'moderator' ? process.env.E2E_AUTH_MODERATOR_STORAGE_STATE : scenario.session === 'user' ? process.env.E2E_AUTH_USER_STORAGE_STATE : undefined;
    test.skip(scenario.session !== undefined && !state, 'Set E2E_FAKE_AUTH=1 (or a storage state) to run signed-in popups.');
    if (state) test.use({ storageState: state });

    test(`fits the viewport and every option is reachable on small screens`, async ({ page }) => {
      const failures: string[] = [];
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.goto(scenario.route, { waitUntil: 'domcontentloaded' });
        await page.locator('main').waitFor();
        // Opening before hydration finishes would click a dead button.
        await settleLayout(page);
        const popup = await scenario.open(page);
        await expect(popup, `${scenario.name} should open`).toBeVisible();
        await page.waitForTimeout(POPUP_SETTLE_MS);
        const problems = checkPopupContainment(await measurePopup(page, popup));
        for (const problem of problems) failures.push(`${viewport.width}x${viewport.height}: ${problem}`);
        await page.keyboard.press('Escape');
      }
      expect(attemptedWrites, 'e2e must never start a re-extract, tap Retry or tap Apply').toEqual([]);
      expect(failures, 'popup containment problems').toEqual([]);
    });
  });
}

// BUG-261224-bo3: a select inside a dialog lost its clicks to the dialog, like the event popup's menu did.
test.describe('a select inside the Subscribe dialog', () => {
  const state = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;
  test.skip(!state, 'Set E2E_FAKE_AUTH=1 (or a storage state) to run signed-in popups.');
  if (state) test.use({ storageState: state });

  test('takes a click, and Escape closes the list only', async ({ page }) => {
    await page.goto('/en/settings/account?tab=subscriptions');
    await page.getByRole('button', { name: 'Subscribe to an Account' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Subscribe to a Social Media Account' });
    const select = dialog.getByRole('combobox').first();
    const options = page.getByRole('option');
    await select.click();
    await expect(options.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(options).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await select.click();
    await options.first().click();
    await expect(options).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });
});
