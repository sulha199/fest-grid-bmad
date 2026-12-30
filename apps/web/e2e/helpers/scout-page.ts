import type { Page } from '@playwright/test';
import { GRAPHQL_URL, operationNamesOf } from './link-blocks';
import { madeUpFilter } from './scout-editor';

/**
 * Story 16.10: the made-up GraphQL answers behind the Scout page (`/en/scout`), shared by `scout.spec.ts` and the Scout page audit of
 * `a11y.spec.ts`. Fictional names only; nothing reaches the server for the Scout operations. `initial` seeds the filters.
 */
export const SCOUT_PAGE_EVENT_ID = 'made-up-event-1';
const card = {
  id: SCOUT_PAGE_EVENT_ID, eventName: 'Fictional Parade', slug: 'fictional-parade', isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null,
  durableThumbnailUrl: null, location: 'Fictional Park', locationKeywords: null, types: null, categories: null, highlight: null,
  schedules: [{
    id: 'made-up-schedule-1', isMainSchedule: true, stage: 'event', isDisplay: true, displayStartDate: '2099-06-01', displayEndDate: '2099-06-01', displayIsDummy: false,
    datePrecision: 'day', eventStartDate: '2099-06-01', eventStartTime: '19:00:00', eventEndDate: '2099-06-01', eventEndTime: null, ticketPrice: null,
    timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED', applicableDaysOfWeek: null, locationDetails: null,
  }],
};

export async function mockScoutPageApi(page: Page, initial: ReturnType<typeof madeUpFilter>[] = []) {
  let items = initial;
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
        return reply({ data: { events: { items: items.length > 0 ? [{ id: SCOUT_PAGE_EVENT_ID }] : [], hasMore: false, catalogueVersion: 'v1' } } });
      default:
        return reply({ data: { events: { items: [card], hasMore: false, catalogueVersion: 'v1' } } });
    }
  });
}

