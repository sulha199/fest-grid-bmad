import { test, expect } from '@playwright/test';

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// Story 15.10 (AC 15, 17, 21): the personalization panel on /settings/privacy. Skipped without the auth storage state, like the other
// Epic 15 specs, and when the server switch is off (the panel is then not drawn). The switch is put back to the value it had,
// but turning it OFF deletes the test account's stored Discover list (the bucket; it is rebuilt on the next read), so this is not free of
// effect. The reset dialog is only opened and cancelled (a real reset would delete the account's marks and discovered record).
test.describe('Settings: personalization', () => {
  test('authenticated: turn the switch off and on again, open the reset question and cancel it', async ({ page }) => {
    test.skip(!storageStatePath, 'Set E2E_AUTH_STORAGE_STATE to run the authenticated personalization flow.');

    await page.goto('/en/settings/privacy');
    await expect(page.getByRole('switch', { name: 'Keep viewing history' })).toBeVisible({ timeout: 15000 });
    const personalization = page.getByRole('switch', { name: 'Personalize the Discover order' });
    test.skip((await personalization.count()) === 0, 'The personalization server switch is off: the panel is not drawn.');

    await expect(page.getByRole('heading', { level: 1, name: 'Privacy and personalization' })).toBeVisible();

    const wasOn = (await personalization.getAttribute('aria-checked')) === 'true';
    try {
      await expect(personalization).toBeEnabled();
      await personalization.click();
      await expect(personalization).toHaveAttribute('aria-checked', String(!wasOn));
    } finally {
      // Put the stored value back, also when an assertion above failed. The switch is disabled while a save runs: wait for it.
      await expect(personalization).toBeEnabled();
      if ((await personalization.getAttribute('aria-checked')) === 'true' !== wasOn) await personalization.click();
      await expect(personalization).toHaveAttribute('aria-checked', String(wasOn));
      await expect(personalization).toBeEnabled();
    }

    const reset = page.getByRole('button', { name: 'Reset personalization' });
    await reset.click();
    const dialog = page.getByRole('alertdialog', { name: 'Reset personalization?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(reset).toBeFocused();
  });

  test('signed out: no personalization panel', async ({ page }) => {
    test.skip(!!storageStatePath, 'Runs without a session.');
    await page.goto('/en/settings/privacy');
    // Signed out the page draws nothing (it asks for sign-in), so there is no heading to wait for: wait until the page is loaded and the
    // session check has settled, so the absence below is not true only because nothing has rendered yet.
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveCount(0);
  });
});
