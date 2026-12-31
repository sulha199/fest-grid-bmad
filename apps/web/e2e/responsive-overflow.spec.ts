import { test, expect, type Page } from '@playwright/test';
import { FIXTURE_JOB_IDS } from '../../../packages/database/seed';
import { describeOverflow, detectPageOverflow, isOverflowing, settleLayout } from '@festgrid/visual-audit/page-overflow';
import { profileMenuTrigger } from './helpers/profile-menu';
import { mockGraphqlOperations } from './helpers/link-blocks';
import { mockScoutPageApi } from './helpers/scout-page';
import { madeUpFilter } from './helpers/scout-editor';
import {
  EVENT_ROUTE,
  OVERFLOW_TEST_TIMEOUT_MS,
  VIEWPORT_HEIGHT,
  WIDTHS,
  expectHealthyPage,
  expectSignedIn,
  gotoRoute,
  moderatorState,
  overflowAtEveryWidth,
  trackPageErrors,
  userState,
} from './helpers/page-overflow';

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
// The event page and the `/go/` pages are in `responsive-overflow-events.spec.ts` (split so CI can run them in separate shards).

test.setTimeout(OVERFLOW_TEST_TIMEOUT_MS);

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
  describeRoutes('signed out', ['/en', '/en/login', EVENT_ROUTE, '/en/events/past-jazz-night-2025-fixed', '/en/events/upcoming-family-workshop-2027-fixed', '/en/test-swipe', '/en/scout', ...(process.env.E2E_FAKE_AUTH === '1' ? ['/en/test-bottom-bar', '/en/test-scout-editor'] : [])]);
});

test.describe('signed in', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run signed-in routes.');
  if (userState) test.use({ storageState: userState });

  describeRoutes('user', [
    '/en/archive',
    '/en/my-calendar',
    '/en/favorites',
    '/en/reports',
    '/en/votes',
    '/en/settings/locations',
    '/en/settings/widgets',
    '/en/settings/ai-filters',
    // Story 15.3 (AC 11): the Privacy settings page, open to every signed-in user.
    '/en/settings/privacy',
    '/en/history',
    // Story 16.10 (AC 1): the Scout page, signed in (signed out: the static title under the sign-in popup, listed above).
    '/en/scout',
    // Story 10.4: the Jobs page and a job's own page (an open job with the stepper, and a failed one).
    '/en/jobs',
    `/en/jobs/${FIXTURE_JOB_IDS.userRunning}`,
    `/en/jobs/${FIXTURE_JOB_IDS.userFailed}`,
  ], { signedIn: true });

  // Story 16.11 (B3, B7): the Scout rows with an off and an on bell (and its waiting line) at every width: the bell and the PRO mark never push the page wider.
  test('user: the Scout rows with an off and an on bell have no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional Parade with a very long made-up keyword to wrap', false), madeUpFilter('made-up-filter-2', 2, 'Fictional Market', true)]);
    await gotoRoute(page, '/en/scout');
    await settleLayout(page);
    await expectSignedIn(page);
    await expect(page.getByRole('button', { name: 'Notifications for filter 2, PRO' })).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    await expectHealthyPage(page, pageErrors);
    const failures = await overflowAtEveryWidth(page, '/en/scout (with bells)');
    await expectHealthyPage(page, pageErrors);
    expect(failures, 'overflowing widths').toEqual([]);
  });

  // Story 10.13 (notify when a job finishes): the profile menu open with the Jobs badge (count routed to 99: "9+" and the longest sentence).
  test('user: the profile menu with a Jobs badge has no page-level horizontal overflow', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    await page.route('**/api/graphql', async (route) => {
      const post = route.request().postDataJSON() as { operationName?: string } | null;
      if (post?.operationName !== 'jobsFinishedSinceLastOpened') return route.fallback();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { jobsFinishedSinceLastOpened: 99 } }) });
    });
    await gotoRoute(page, '/en/favorites');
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
      // Story 16.12: the Feed is for moderators only.
      '/en/feed',
      '/en/posts/select',
      '/en/settings/account',
      EVENT_ROUTE,
      '/en/jobs',
      '/en/events/cancellation-threshold-test-fixed',
      '/en/events/upcoming-family-workshop-2027-fixed',
      '/en/events/past-jazz-night-2025-fixed',
      `/en/jobs/${FIXTURE_JOB_IDS.moderatorPreviewLimits}`,
    ],
    { signedIn: true }
  );

  // Story 10.3a (show the subscription cap refusal and the upgrade call to action): the Subscribe dialog open on Account Settings with the cap
  // notice shown. The refusal is routed (a real fifth subscribe would start a scrape, a vendor call), so nothing reaches the server.
  test('moderator: /en/settings/account with the Subscribe dialog refused by the cap has no page-level horizontal overflow', async ({ page }) => {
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
