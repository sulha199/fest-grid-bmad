import { test, expect, type Page } from '@playwright/test';
import { classifyPageHealth, describeOverflow, detectPageOverflow, isOverflowing, settleLayout } from '@festgrid/visual-audit/page-overflow';
import { profileMenuTrigger } from './profile-menu';

// Shared by `responsive-overflow.spec.ts` (page routes) and `responsive-overflow-events.spec.ts` (the event page and `/go/` pages).

export const WIDTHS = [320, 360, 375, 390, 412, 768, 1024, 1280, 1440];
export const VIEWPORT_HEIGHT = 900;
/** Fixture event from `packages/database/seed.ts`. */
export const EVENT_ROUTE = '/en/events/ongoing-culture-fest-2026-2027-fixed';

/** Each test loads a route once and resizes through nine widths; each width can wait several seconds for
 * layout to settle, and the moderator tools test repeats that for every tab. */
export const OVERFLOW_TEST_TIMEOUT_MS = 300_000;

export const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;
export const moderatorState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;

/** Resizes through every width and returns one entry per width at which the page overflows. */
export async function overflowAtEveryWidth(page: Page, label: string): Promise<string[]> {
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
export async function expectHealthyPage(page: Page, pageErrors: string[]): Promise<void> {
  const problem = classifyPageHealth({ pageErrors, bodyText: await page.locator('body').innerText() });
  expect(problem, 'page must render usable content before it is measured').toBeNull();
}

/**
 * A stale session, or a reused backend that does not trust the fake JWKS, renders the login prompt
 * inside the real shell, which would be measured as if it were the route. The profile menu only
 * exists for a signed-in viewer, so require it before measuring a signed-in group.
 */
export async function expectSignedIn(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
  await expect(
    profileMenuTrigger(page),
    'session was not accepted: the profile menu is missing (stale storage state, or the backend does not trust the fake JWKS)'
  ).toBeVisible({ timeout: 15_000 });
}

export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function gotoRoute(page: Page, route: string): Promise<void> {
  await page.setViewportSize({ width: WIDTHS[0], height: VIEWPORT_HEIGHT });
  const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
  expect(response?.status() ?? 0, `${route} must respond successfully`).toBeLessThan(400);
  // A redirect (e.g. to login or onboarding) would mean we measured some other page.
  expect(new URL(page.url()).pathname, `${route} must not redirect`).toBe(route);
}
