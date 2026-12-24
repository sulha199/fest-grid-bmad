import { test, expect } from '@playwright/test';
import { mockGraphqlOperations, operationNamesOf, GRAPHQL_URL, removeLeftoverBlock } from './helpers/link-blocks';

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

    // A failure before the Remove step must not leave the block behind (a retry would add a second one).
    let removed = false;
    try {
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
      removed = true;
    } finally {
      if (!removed) await removeLeftoverBlock(page, host);
    }
  });

  test('refuses a wildcard host before any request and keeps what was typed', async ({ page }) => {
    await page.goto(TAB_URL);
    const requests: string[] = [];
    await page.route(GRAPHQL_URL, (route) => {
      if (operationNamesOf(route)?.includes('AddOutboundLinkBlock')) requests.push(route.request().url());
      return route.fallback();
    });
    await page.getByLabel('Host or web address').fill('*.blocked.example');
    await page.getByLabel('Reason').fill('x');
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect(page.getByText(/This is not a valid host/)).toBeVisible();
    await expect(page.getByLabel('Host or web address')).toHaveValue('*.blocked.example');
    expect(requests).toEqual([]);
  });

  test('a pasted /go/ address sends only its id; an ordinary address is refused', async ({ page }) => {
    // The id must exist for the real API to accept it and an event-link hash is a keyed hash, so the list and the add are answered with made-up
    // data (nothing is written to the seed). The list answer follows the add, so the entry shown proves the page applied the refreshed list.
    const listed: unknown[] = [];
    let sent: Record<string, unknown> | null = null;
    await mockGraphqlOperations(page, {
      OutboundLinkBlocks: () => ({ outboundLinkBlocks: listed }),
      AddOutboundLinkBlock: (variables) => {
        sent = variables;
        const entry = { id: 'made-up', kind: 'LINK', host: null, targetId: FICTIONAL_EVENT_LINK, reason: 'Wrong destination', createdByUserId: 'made-up-user', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null };
        listed.push(entry);
        return { addOutboundLinkBlock: entry };
      },
    });
    await page.goto(TAB_URL);
    await expect(page.getByText('No blocks yet.')).toBeVisible();
    await page.getByRole('radio', { name: 'One link' }).click();

    await page.getByLabel('Link address').fill('https://example.test/events/some-event');
    await page.getByLabel('Reason').fill('Wrong destination');
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect(page.getByText(/not a link address from this site/)).toBeVisible();
    expect(sent).toBeNull();

    await page.getByLabel('Link address').fill(`https://example.test/go/${FICTIONAL_EVENT_LINK}?lang=en`);
    await page.getByRole('button', { name: 'Add block' }).click();
    await expect.poll(() => sent).not.toBeNull();
    expect((sent as unknown as { input: unknown }).input).toEqual({ kind: 'LINK', targetId: FICTIONAL_EVENT_LINK, reason: 'Wrong destination' });
    expect(JSON.stringify(sent)).not.toContain('example.test');
    // The refreshed (mocked) list is on screen: the entry with the pasted id, and the status line says so.
    const entry = page.getByTestId('link-block-entry').filter({ hasText: FICTIONAL_EVENT_LINK });
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Organizer link of an event');
    await expect(page.getByTestId('link-blocks-live')).toContainText('Block added');
  });
});

test.describe('plain user', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the plain-user flow.');
  if (userState) test.use({ storageState: userState });

  test('is sent away from the tab and never sees the form', async ({ page }) => {
    const operations: string[] = [];
    await page.route(GRAPHQL_URL, (route) => {
      operations.push(...(operationNamesOf(route) ?? []).filter((name) => /^(OutboundLinkBlocks|AddOutboundLinkBlock|DeleteOutboundLinkBlock)$/.test(name)));
      return route.fallback();
    });
    await page.goto(TAB_URL);
    await expect(page).not.toHaveURL(/moderator\/tools/);
    await expect(page.getByTestId('link-block-form')).toHaveCount(0);
    expect(operations).toEqual([]);
  });
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('gets the sign-in popup on the same page and never sees the form; closing it goes home', async ({ page }) => {
    await page.goto(TAB_URL);
    await expect(page.getByTestId('login-prompt')).toBeVisible();
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByTestId('link-block-form')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/en$/);
  });
});
