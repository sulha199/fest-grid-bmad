import type { Page } from '@playwright/test';
import { GRAPHQL_URL, operationNamesOf } from './link-blocks';

/**
 * Story 16.8 (AC 22): the made-up GraphQL answers behind the Scout filter editor fixture page (`/en/test-scout-editor`), shared by
 * `scout-editor.spec.ts`, `a11y.spec.ts` and `responsive-popups.spec.ts`. Fictional data only; nothing reaches the server for these operations.
 */
export const SCOUT_EDITOR_ROUTE = '/en/test-scout-editor';

const STAMP = '2026-12-29T10:00:00.000Z';
export const madeUpFilter = (id: string, position: number, keyword: string | null, notificationRequested = false) => ({
  id,
  position,
  types: [],
  categories: [],
  keyword,
  time: 'NEXT_7_DAYS',
  location: null,
  notificationRequested,
  createdAt: STAMP,
  updatedAt: STAMP,
});

export interface ScoutApiCalls {
  /** Every createScoutFilter / updateScoutFilter / deleteScoutFilter call, in order, with its variables. */
  writes: Array<{ operation: string; variables: Record<string, unknown> }>;
}

export interface ScoutApiOptions {
  /** createScoutFilter answers the cap refusal (cap 3, activeCount 3). */
  capOnCreate?: boolean;
}

/** Answers the editor's operations. Install it before the page loads (or reload after it). */
export async function mockScoutApi(page: Page, options: ScoutApiOptions = {}): Promise<ScoutApiCalls> {
  const calls: ScoutApiCalls = { writes: [] };
  let items = [madeUpFilter('made-up-filter-1', 1, 'Fictional Jazz'), madeUpFilter('made-up-filter-2', 2, 'Fictional Market')];
  await page.route(GRAPHQL_URL, async (route) => {
    const names = operationNamesOf(route);
    const name = names?.[0] ?? '';
    const known = ['getMyScoutFilters', 'getMyLocations', 'getMyFeatureInterests', 'createScoutFilter', 'updateScoutFilter', 'deleteScoutFilter'];
    if (names === null || names.length !== 1 || !known.includes(name)) return route.fallback();
    const body = route.request().postDataJSON() as { variables?: Record<string, unknown> };
    const variables = body.variables ?? {};
    const reply = (payload: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
    switch (name) {
      case 'getMyScoutFilters':
        return reply({ data: { myScoutFilters: { items, limit: 3 } } });
      case 'getMyLocations':
        return reply({ data: { myLocations: [] } });
      case 'getMyFeatureInterests':
        return reply({ data: { myFeatureInterests: [] } });
      case 'createScoutFilter': {
        calls.writes.push({ operation: name, variables });
        if (options.capOnCreate) {
          return reply({
            data: null,
            errors: [{ message: 'Filter limit reached', extensions: { code: 'SCOUT_FILTER_CAP_REACHED', cap: 3, activeCount: 3 } }],
          });
        }
        const input = variables.input as { keyword?: string | null };
        const created = madeUpFilter(`made-up-filter-${items.length + 1}`, items.length + 1, input.keyword ?? '');
        items = [...items, created];
        return reply({ data: { createScoutFilter: created } });
      }
      case 'updateScoutFilter': {
        calls.writes.push({ operation: name, variables });
        const input = variables.input as { keyword?: string | null };
        const current = items.find((f) => f.id === variables.id) ?? items[0];
        const updated = { ...current, keyword: input.keyword ?? null };
        items = items.map((f) => (f.id === updated.id ? updated : f));
        return reply({ data: { updateScoutFilter: updated } });
      }
      default: {
        calls.writes.push({ operation: name, variables });
        const target = items.find((f) => f.id === variables.id) ?? items[0];
        if (variables.action === 'DELETE') items = items.filter((f) => f.id !== target.id);
        else items = [...items, target].sort((a, b) => a.position - b.position);
        return reply({ data: { deleteScoutFilter: { filter: target, interestChange: 'UNCHANGED' } } });
      }
    }
  });
  return calls;
}
