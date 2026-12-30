import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 17.1a (AC 1, 2, 5, 6, 7, 19, 20): the consent screen, with the consent status and the accept call answered by mocked GraphQL (the
// two fake-auth accounts have accepted, and CI leaves the server switch of personalization unset, so the real API never draws this screen
// or the order question; the one test of the question mocks the settings answer too). Skipped without the signed-in storage state. Nothing reaches the real API for
// `getMyConsentStatus` and `acceptConsent`; every other operation goes through.
type Status = { legalVersion: number; termsAccepted: boolean; personalizationConsented: boolean };

async function mockConsent(page: Page, state: { status: Status; acceptFails: boolean; accepts: number; input?: unknown }) {
  await page.route('**/api/graphql', async (route) => {
    const body = route.request().postData() ?? '';
    if (route.request().method() !== 'POST') return route.fallback();
    if (/query\s+getMyConsentStatus\b/.test(body)) return route.fulfill({ json: { data: { myConsentStatus: state.status } } });
    if (/mutation\s+acceptConsent\b/.test(body)) {
      state.accepts += 1;
      state.input = JSON.parse(body).variables.input;
      if (state.acceptFails) return route.fulfill({ json: { errors: [{ message: 'boom' }] } });
      state.status = { ...state.status, termsAccepted: true };
      return route.fulfill({ json: { data: { acceptConsent: state.status } } });
    }
    return route.fallback();
  });
}

const screenDialog = (page: Page) => page.getByRole('dialog', { name: 'Before you continue' });

test.describe('Consent screen', () => {
  test('authenticated: shows on the home page, not on /terms or /privacy; Continue enables on the tick; accepting hides it; a raised version shows it again after a reload', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated consent flow.');
    const state = { status: { legalVersion: 1, termsAccepted: false, personalizationConsented: false }, acceptFails: false, accepts: 0 };
    await mockConsent(page, state);

    await page.goto('/en');
    await expect(screenDialog(page)).toBeVisible({ timeout: 15000 });
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(accessibility.violations).toEqual([]);

    const continueButton = page.getByRole('button', { name: 'Continue' });
    await expect(continueButton).toBeDisabled();
    await page.getByRole('checkbox', { name: /I accept the Terms of Service/ }).check();
    await expect(continueButton).toBeEnabled();
    await continueButton.click();
    await expect(screenDialog(page)).toBeHidden();
    expect(state.accepts).toBe(1);

    // The legal documents are never covered, also while the account has not accepted.
    state.status = { legalVersion: 2, termsAccepted: false, personalizationConsented: false };
    for (const path of ['/en/terms', '/en/privacy']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(screenDialog(page)).toHaveCount(0);
    }

    // A raised legal version: the next page load shows it again.
    await page.goto('/en');
    await expect(screenDialog(page)).toBeVisible({ timeout: 15000 });
  });

  test('authenticated: with personalization offered, "Continue" needs an answer to the order question and "General order" is sent as a no', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated consent flow.');
    const state = { status: { legalVersion: 1, termsAccepted: false, personalizationConsented: false }, acceptFails: false, accepts: 0, input: undefined as unknown };
    await mockConsent(page, state);
    // Registered last, so it answers first: the real API has the server switch off in CI and would not offer personalization.
    await page.route('**/api/graphql', (route) => {
      if (!/query\s+getMySettings\b/.test(route.request().postData() ?? '')) return route.fallback();
      const mySettings = { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: true, personalizationEnabled: false, personalizationAvailable: true, createdAt: '2026-08-01', updatedAt: '2026-08-01' };
      return route.fulfill({ json: { data: { mySettings } } });
    });

    await page.goto('/en');
    const question = page.getByRole('radiogroup', { name: 'How should Discover be ordered?' });
    await expect(question).toBeVisible({ timeout: 15000 });
    await expect(question.getByRole('radio', { checked: true })).toHaveCount(0);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(accessibility.violations).toEqual([]);

    const continueButton = page.getByRole('button', { name: 'Continue' });
    await page.getByRole('checkbox', { name: /I accept the Terms of Service/ }).check();
    await expect(continueButton).toBeDisabled();
    await question.getByRole('radio', { name: /General order/ }).check();
    await continueButton.click();
    await expect(screenDialog(page)).toBeHidden();
    expect(state.input).toEqual({ legalVersion: 1, personalization: false, adultConfirmed: null });
  });

  test('authenticated: a failed accept shows the inline alert and keeps the screen; Sign out signs out', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated consent flow.');
    const state = { status: { legalVersion: 1, termsAccepted: false, personalizationConsented: false }, acceptFails: true, accepts: 0 };
    await mockConsent(page, state);

    await page.goto('/en');
    await expect(screenDialog(page)).toBeVisible({ timeout: 15000 });
    await page.getByRole('checkbox', { name: /I accept the Terms of Service/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not save. Try again.' })).toBeVisible();
    await expect(screenDialog(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(screenDialog(page)).toBeHidden({ timeout: 15000 });
  });

  test('signed out: no screen and no status request', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');
    let asked = false;
    await page.route('**/api/graphql', (route) => {
      if ((route.request().postData() ?? '').includes('getMyConsentStatus')) asked = true;
      return route.fallback();
    });
    await page.goto('/en');
    await page.waitForLoadState('networkidle');
    await expect(screenDialog(page)).toHaveCount(0);
    expect(asked).toBe(false);
  });
});
