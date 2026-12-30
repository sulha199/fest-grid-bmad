import { test, expect, type Page } from '@playwright/test';
import { GRAPHQL_URL, operationNamesOf } from './helpers/link-blocks';
import { madeUpFilter } from './helpers/scout-editor';

/**
 * Story 16.10 (AC 21): the critical flow of the Scout page, signed in as the plain user (`E2E_FAKE_AUTH=1` or
 * `E2E_AUTH_USER_STORAGE_STATE`, as `scout-editor.spec.ts`): create a filter, see its event, open it, go back. The Scout operations are
 * answered here with made-up data (fictional names; nothing reaches the server for them), as `scout-editor.spec.ts` does.
 */
const userState = process.env.E2E_AUTH_USER_STORAGE_STATE;

const EVENT_ID = 'made-up-event-1';
const card = {
  id: EVENT_ID, eventName: 'Fictional Parade', slug: 'fictional-parade', isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null,
  durableThumbnailUrl: null, location: 'Fictional Park', locationKeywords: null, types: null, categories: null, highlight: null,
  schedules: [{
    id: 'made-up-schedule-1', isMainSchedule: true, stage: 'event', isDisplay: true, displayStartDate: '2099-06-01', displayEndDate: '2099-06-01', displayIsDummy: false,
    datePrecision: 'day', eventStartDate: '2099-06-01', eventStartTime: '19:00:00', eventEndDate: '2099-06-01', eventEndTime: null, ticketPrice: null,
    timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED', applicableDaysOfWeek: null, locationDetails: null,
  }],
};

async function mockScoutPageApi(page: Page) {
  let items: ReturnType<typeof madeUpFilter>[] = [];
  await page.route(GRAPHQL_URL, async (route) => {
    const names = operationNamesOf(route);
    const name = names?.[0] ?? '';
    const known = ['getMyScoutFilters', 'getMyLocations', 'getMyFeatureInterests', 'createScoutFilter', 'getScoutEventIds', 'getScoutEvents'];
    if (names === null || names.length !== 1 || !known.includes(name)) return route.fallback();
    const body = route.request().postDataJSON() as { variables?: Record<string, unknown> };
    const reply = (payload: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
    switch (name) {
      case 'getMyScoutFilters':
        return reply({ data: { myScoutFilters: { items, limit: 3 } } });
      case 'getMyLocations':
        return reply({ data: { myLocations: [] } });
      case 'getMyFeatureInterests':
        return reply({ data: { myFeatureInterests: [] } });
      case 'createScoutFilter': {
        const input = (body.variables?.input ?? {}) as { keyword?: string | null };
        const created = madeUpFilter('made-up-filter-1', 1, input.keyword ?? '');
        items = [created];
        return reply({ data: { createScoutFilter: created } });
      }
      case 'getScoutEventIds':
        return reply({ data: { events: { items: items.length > 0 ? [{ id: EVENT_ID }] : [], hasMore: false, catalogueVersion: 'v1' } } });
      default:
        return reply({ data: { events: { items: [card], hasMore: false, catalogueVersion: 'v1' } } });
    }
  });
}

test.describe('Scout page', () => {
  test.skip(!userState, 'Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in flow.');
  if (userState) test.use({ storageState: userState });

  test('create a filter, see its event, open it, go back', async ({ page }) => {
    await mockScoutPageApi(page);
    await page.goto('/en/scout');
    await expect(page.getByRole('heading', { level: 1, name: 'Scout' })).toBeVisible({ timeout: 15000 });

    // No filter yet: the empty state, one button.
    await page.getByRole('button', { name: 'Add your first filter' }).click();
    const sheet = page.getByRole('dialog', { name: /^Filter \d/ });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Keyword').fill('Fictional Parade');
    await sheet.getByRole('button', { name: 'Save filter' }).click();
    await expect(sheet).toBeHidden();

    // The filter row and its event, under a day heading.
    await expect(page.getByRole('button', { name: /^Edit filter 1/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: /2099/ })).toBeVisible();
    const eventCard = page.getByText('Fictional Parade', { exact: true }).first();
    await expect(eventCard).toBeVisible();

    // Opening it: the address ends in `?fromList=scout` and holds no id, filter or place.
    await eventCard.click();
    await expect(page).toHaveURL(/\/events\/fictional-parade\?fromList=scout$/);

    // Back: the Scout page, and the list is there.
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/scout$/);
    await expect(page.getByText('Fictional Parade', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Edit filter 1/ })).toBeVisible();
  });
});
