import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Story 12.5a: the Register call to action in the real app, with the one registration read mocked at the network layer (fictional hosts;
 * nothing reaches the real API). It covers the phone bar, the modal's bar and the side card, the long-content case at 320 px and an axe run.
 * The "Registration open" chip is not covered here: it needs a schedule with `stage = registration` in the server-rendered event, which no
 * seeded fixture has; the component, integration and accessibility suites cover it.
 */
const SLUG = 'upcoming-family-workshop-2027-fixed';
const EVENT_PATH = `/en/events/${SLUG}`;
const OPTION_ID = 'ro_00000000-0000-4000-8000-00000000000a';
const LONG_HOST = 'registration.sample-night-market-organizers.example';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function mockRegistration(page: Page, over: { destinationHost?: string; lowConfidence?: boolean } = {}) {
  await page.route('**/api/graphql', async (route) => {
    if (!/GetRegistrationContactOptions/.test(route.request().postData() ?? '')) return route.fallback();
    return route.fulfill({
      json: {
        data: {
          registrationOptions: [
            {
              __typename: 'RegistrationOptionDescriptor',
              id: OPTION_ID,
              type: 'LINK',
              label: 'Register',
              destinationHost: over.destinationHost ?? 'tickets.example',
              lowConfidence: over.lowConfidence ?? false,
              maskedPhone: null,
              whatsAppMessage: null,
            },
          ],
        },
      },
    });
  });
}

const registerLink = (page: Page) => page.locator(`a[href="/go/${OPTION_ID}"]`).filter({ visible: true });

async function expectRegisterLink(page: Page, secondLine: string) {
  const link = registerLink(page);
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link).toHaveAccessibleName(new RegExp(`${secondLine.replace(/\./g, '\\.')}.*new tab`, 'i'));
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function audit(page: Page, scenario: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), scenario).toEqual([]);
}

test.describe('Register call to action (Story 12.5a)', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`phone page, ${theme}: the bar holds the link with the host inside it`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);
      await mockRegistration(page);
      await page.goto(EVENT_PATH);
      await expectRegisterLink(page, 'Opens tickets.example');
      await expect(registerLink(page)).toContainText('Opens tickets.example');
      const box = await registerLink(page).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
      await audit(page, `phone page ${theme}`);
    });
  }

  test('320 px: a long host with a low-confidence mark stays inside the screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await mockRegistration(page, { destinationHost: LONG_HOST, lowConfidence: true });
    await page.goto(EVENT_PATH);
    await expectRegisterLink(page, `Opens ${LONG_HOST}`);
    await expect(page.getByText('Read from an image').filter({ visible: true })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('desktop: the side card holds the link and the host line', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockRegistration(page, { destinationHost: 'bit.ly' });
    await page.goto(EVENT_PATH);
    await expectRegisterLink(page, 'Opens bit.ly');
    await expect(page.getByText('Opens another page via bit.ly').filter({ visible: true })).toBeVisible();
    await audit(page, 'desktop side card');
  });

  test('phone modal opened from the list: the same bar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRegistration(page);
    await page.goto('/en?q=Upcoming%20Family%20Workshop');
    await page.getByText('Upcoming Family Workshop 2027').filter({ visible: true }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 15000 });
    await expectRegisterLink(page, 'Opens tickets.example');
    expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
    await audit(page, 'phone modal');
  });

  // Owner 2026-12-23: the "until {date}" of an ongoing event was cut off on a phone.
  for (const width of [320, 390]) {
    test(`${width} px, ongoing event without an option: the date is a second line and nothing is cut off`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.route('**/api/graphql', async (route) => {
        if (!/GetRegistrationContactOptions/.test(route.request().postData() ?? '')) return route.fallback();
        return route.fulfill({ json: { data: { registrationOptions: [] } } });
      });
      await page.goto('/en/events/ongoing-culture-fest-2026-2027-fixed');
      const head = page.getByText('Happening now', { exact: true }).filter({ visible: true });
      const tail = page.getByText(/^until /).filter({ visible: true });
      await expect(tail).toBeVisible();
      expect((await tail.boundingBox())!.y).toBeGreaterThan((await head.boundingBox())!.y);
      expect(await tail.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
