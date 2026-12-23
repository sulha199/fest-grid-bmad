import { test, expect } from '@playwright/test';

/**
 * Story 12.4a: the "Link blocks" tab of Moderator Tools on the fake-auth stack (`E2E_FAKE_AUTH=1`, which serves the real local API and the
 * moderator and plain-user storage states). The browser proof comes from CI. Fictional hosts and ids only.
 */
const moderatorState = process.env.E2E_AUTH_MODERATOR_STORAGE_STATE;
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;
const TAB_URL = '/en/moderator/tools?tab=link-blocks';
const FICTIONAL_UUID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const FICTIONAL_EVENT_LINK = `el_${FICTIONAL_UUID}_AbCdEfGhIjKlMnOpQrSt_-`;

test.describe('moderator', () => {
  test.skip(!moderatorState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_MODERATOR_STORAGE_STATE) to run the moderator flows.');
  if (moderatorState) test.use({ storageState: moderatorState });

  test('adds a host entry and removes it again through the confirm dialog', async ({ page }) => {
    const host = `e2e-${Date.now()}.blocked.example`;
    await page.goto(TAB_URL);
    await expect(page.getByRole('heading', { level: 2, name: 'Add a block' })).toBeVisible();

    await page.getByLabel('Host or web address').fill(`https://www.${host}/path`);
    await page.getByLabel('Reason').fill('Made-up reason for the browser test');
    await page.getByRole('button', { name: 'Add block' }).click();

    const entry = page.getByTestId('link-block-entry').filter({ hasText: host });
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Made-up reason for the browser test');
    await expect(entry).toContainText('Added by (user id): You');
    await expect(page.getByLabel('Host or web address')).toHaveValue('');

    await page.getByRole('button', { name: `Remove block ${host}` }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('will work again at once for every visitor');
    await dialog.getByRole('button', { name: 'Remove block' }).click();

    await expect(page.getByTestId('link-block-entry').filter({ hasText: host })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: /Current blocks/ })).toBeFocused();
  });

  test('refuses a wildcard host before any request and keeps what was typed', async ({ page }) => {
    await page.goto(TAB_URL);
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && (request.postData() ?? '').includes('AddOutboundLinkBlock')) requests.push(request.url());
    });
    await page.getByLabel('Host or web address').fill('*.blocked.example');
    await page.getByLabel('Reason').fill('x');
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect(page.getByText(/This is not a valid host/)).toBeVisible();
    await expect(page.getByLabel('Host or web address')).toHaveValue('*.blocked.example');
    expect(requests).toEqual([]);
  });

  test('a pasted /go/ address sends only its id; an ordinary address is refused', async ({ page }) => {
    // The id must exist for the real API to accept it and an event-link hash is a keyed hash, so the answer of this one mutation is made up.
    let body = '';
    await page.route('**/graphql*', async (route) => {
      const post = route.request().postData() ?? '';
      if (route.request().method() === 'POST' && post.includes('AddOutboundLinkBlock')) {
        body = post;
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: { addOutboundLinkBlock: { id: 'made-up', kind: 'LINK', host: null, targetId: FICTIONAL_EVENT_LINK, reason: 'r', createdByUserId: 'u', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null } },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.goto(TAB_URL);
    await page.getByRole('radio', { name: 'One link' }).click();

    await page.getByLabel('Link address').fill('https://example.test/events/some-event');
    await page.getByLabel('Reason').fill('Wrong destination');
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect(page.getByText(/not a link address from this site/)).toBeVisible();
    expect(body).toBe('');

    await page.getByLabel('Link address').fill(`https://example.test/go/${FICTIONAL_EVENT_LINK}?lang=en`);
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect.poll(() => body).not.toBe('');
    const sent = JSON.parse(body) as { variables: { input: { kind: string; targetId: string; host?: string } } };
    expect(sent.variables.input).toEqual({ kind: 'LINK', targetId: FICTIONAL_EVENT_LINK, reason: 'Wrong destination' });
    expect(body).not.toContain('example.test');
  });
});

test.describe('plain user', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the plain-user flow.');
  if (userState) test.use({ storageState: userState });

  test('is sent away from the tab and never sees the form', async ({ page }) => {
    const operations: string[] = [];
    page.on('request', (request) => {
      const post = request.postData() ?? '';
      if (request.method() === 'POST' && /OutboundLinkBlocks|AddOutboundLinkBlock|DeleteOutboundLinkBlock/.test(post)) operations.push(post);
    });
    await page.goto(TAB_URL);
    await expect(page).not.toHaveURL(/moderator\/tools/);
    await expect(page.getByTestId('link-block-form')).toHaveCount(0);
    expect(operations).toEqual([]);
  });
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('goes to the login page and never sees the form', async ({ page }) => {
    await page.goto(TAB_URL);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByTestId('link-block-form')).toHaveCount(0);
  });
});
