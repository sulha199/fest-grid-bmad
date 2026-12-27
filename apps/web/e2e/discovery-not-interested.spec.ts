import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

const DOTS = 'More actions for this event';

// Story 15.8 (AC 13, 14, 16): the happy path of Not interested. Three dots on a card, "Not interested", the card leaves with the Undo toast,
// "Undo" puts it back in place. Skipped without the auth storage state, like the other Epic 15 specs, and when the server switch is off
// (the control is then not drawn: nothing to test, and the control must be absent, which the last test pins).
test.describe('Discovery: Not interested', () => {
  test('authenticated: dismiss a card, see the toast, Undo brings it back in place', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');

    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    const dots = page.getByRole('button', { name: DOTS });
    test.skip((await dots.count()) === 0, 'The personalization server switch is off: the control is not drawn.');

    const titles = async () => page.locator('article h3').allTextContents();
    const before = await titles();
    expect(before.length).toBeGreaterThan(1);

    // The real mark this test stores is always taken back, also when an assertion below fails before "Undo" (review 2026-12-27): the request's
    // own headers and event id are kept and `setNotInterested(id, false)` is sent in `finally`.
    let marked: { url: string; headers: Record<string, string>; eventId: string } | null = null;
    try {
      await dots.first().click();
      const saved = page.waitForRequest((request) => request.url().includes('/api/graphql') && (request.postData() ?? '').includes('setNotInterested'));
      await page.getByRole('menuitem', { name: 'Not interested' }).click();
      const request = await saved;
      const body = JSON.parse(request.postData() ?? '{}') as { variables?: { eventId?: string } };
      if (body.variables?.eventId) marked = { url: request.url(), headers: await request.allHeaders(), eventId: body.variables.eventId };

      // The card leaves at once and the toast offers Undo.
      await expect.poll(titles).not.toContain(before[0]);
      const undo = page.getByRole('button', { name: 'Undo' });
      await expect(undo).toBeVisible();

      await undo.click();
      marked = null; // the Undo itself removes the mark
      // Back in place: the same order as before.
      await expect.poll(async () => (await titles()).slice(0, before.length)).toEqual(before);
    } finally {
      if (marked) {
        await page.request.post(marked.url, {
          headers: Object.fromEntries(Object.entries(marked.headers).filter(([name]) => !['content-length', 'host', 'content-type'].includes(name.toLowerCase()))),
          data: { query: 'mutation setNotInterested($eventId: ID!, $value: Boolean!) { setNotInterested(eventId: $eventId, value: $value) }', variables: { eventId: marked.eventId, value: false } },
        });
      }
    }
  });

  test('the control is not drawn off the default list', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated Discovery flow.');
    // Not vacuous: the default list must draw the dots for this account first (it does not while the server switch is off, and then there is
    // nothing to compare), and the filtered list must have cards, so that "no dots" means "not drawn" and not "nothing shown".
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    test.skip((await page.getByRole('button', { name: DOTS }).count()) === 0, 'The personalization server switch is off: nothing to compare with.');
    await page.goto('/en?q=music');
    const cards = page.locator('article');
    test.skip(!(await cards.first().isVisible({ timeout: 15000 }).catch(() => false)), 'The search "music" has no results on this data: the case would pass without checking anything.');
    await expect(page.getByRole('button', { name: DOTS })).toHaveCount(0);
  });

  test('signed out: no three dots on a card', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');
    await page.goto('/en');
    await expect(page.locator('article').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: DOTS })).toHaveCount(0);
  });
});
