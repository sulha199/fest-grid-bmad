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
  let deleted: (typeof initial)[number] | null = null;
  // Story 16.11: the stored entry exists exactly while an active filter has its bell on (the made-up server follows the same rule).
  const entry = () => items.some((f) => f.notificationRequested);
  const changeOf = (before: boolean) => (before === entry() ? 'UNCHANGED' : entry() ? 'CREATED' : 'REMOVED');
  await page.route(GRAPHQL_URL, async (route) => {
    const names = operationNamesOf(route);
    const name = names?.[0] ?? '';
    const known = ['getMyScoutFilters', 'getMyLocations', 'getMyFeatureInterests', 'createScoutFilter', 'deleteScoutFilter', 'setScoutFilterNotification', 'getScoutEventIds', 'getScoutEvents'];
    if (names === null || names.length !== 1 || !known.includes(name)) return route.fallback();
    const body = route.request().postDataJSON() as { variables?: Record<string, unknown> };
    const reply = (payload: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
    switch (name) {
      case 'getMyScoutFilters':
        return reply({ data: { myScoutFilters: { items, limit: 3 } } });
      case 'getMyLocations':
        return reply({ data: { myLocations: [] } });
      case 'getMyFeatureInterests':
        return reply({ data: { myFeatureInterests: entry() ? ['scout_filter_notification'] : [] } });
      case 'setScoutFilterNotification': {
        const before = entry();
        items = items.map((f) => (f.id === body.variables?.id ? { ...f, notificationRequested: body.variables?.requested === true } : f));
        const filter = items.find((f) => f.id === body.variables?.id);
        return reply({ data: { setScoutFilterNotification: { filter, interestChange: changeOf(before) } } });
      }
      case 'deleteScoutFilter': {
        const before = entry();
        if (body.variables?.action === 'DELETE') {
          deleted = items.find((f) => f.id === body.variables?.id) ?? null;
          items = items.filter((f) => f.id !== body.variables?.id);
        } else if (deleted) {
          items = [...items, deleted].sort((a, b) => a.position - b.position);
        }
        return reply({ data: { deleteScoutFilter: { filter: body.variables?.action === 'DELETE' ? deleted : items.find((f) => f.id === body.variables?.id) ?? null, interestChange: changeOf(before) } } });
      }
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

/**
 * A Scout list long enough to scroll, which can gain an event above the others and lose it again. One event per day, so each has its own day
 * group and its own row at every width.
 */
export async function mockChangingScoutList(page: Page) {
  const listed = (id: string, eventName: string, date: string) => ({
    ...card, id, eventName, slug: id,
    schedules: [{ ...card.schedules[0], id: `${id}-schedule`, displayStartDate: date, displayEndDate: date, eventStartDate: date, eventEndDate: date }],
  });
  const held = Array.from({ length: 12 }, (_, i) => listed(`made-up-list-${i + 1}`, `Fictional Fair ${i + 1}`, `2099-06-${String(i + 1).padStart(2, '0')}`));
  const added = listed('made-up-list-added', 'Fictional Newcomer', '2099-05-01');
  let events = held;
  let catalogueVersion = 'v1';

  await mockScoutPageApi(page, [madeUpFilter('made-up-filter-1', 1, 'Fictional')]);
  // Registered after the page mock, so it answers the two list reads first and hands everything else back.
  await page.route(GRAPHQL_URL, async (route) => {
    const name = operationNamesOf(route)?.[0];
    if (name !== 'getScoutEventIds' && name !== 'getScoutEvents') return route.fallback();
    const { variables } = route.request().postDataJSON() as { variables: { query: { conditions?: { value?: unknown }[] } } };
    // A card read is `and [ id in <slice>, condition ]`; only the ids asked for are answered.
    const asked = variables.query.conditions?.[0]?.value;
    const items =
      name === 'getScoutEventIds' ? events.map(({ id }) => ({ id })) : events.filter(({ id }) => Array.isArray(asked) && asked.includes(id));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { events: { items, hasMore: false, catalogueVersion } } }) });
  });

  return {
    addEventOnTop() {
      events = [added, ...held];
      catalogueVersion = 'v2';
    },
    removeItAgain() {
      events = held;
      catalogueVersion = 'v3';
    },
  };
}
