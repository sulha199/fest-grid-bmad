import { expect, type Page, type Route } from '@playwright/test';

/**
 * Story 12.4a: shared helpers of the "Link blocks" browser specs (`moderator-link-blocks`, `a11y`, `responsive-overflow`, `responsive-popups`),
 * so they match the API the same way and clean up the same way. Fictional data only.
 */

/** The only URL the web client posts GraphQL to. */
export const GRAPHQL_URL = '**/api/graphql';

/** The operation names of a GraphQL POST (one per element of a batch); `null` for a request that is not a JSON POST (a GET, a multipart body). */
export function operationNamesOf(route: Route): string[] | null {
  const request = route.request();
  if (request.method() !== 'POST') return null;
  let body: unknown;
  try {
    body = request.postDataJSON();
  } catch {
    return null;
  }
  return (Array.isArray(body) ? body : [body]).map((item) => {
    const operation = item as { operationName?: unknown; query?: unknown } | null;
    if (typeof operation?.operationName === 'string') return operation.operationName;
    return /\b(?:query|mutation)\s+(\w+)/.exec(typeof operation?.query === 'string' ? operation.query : '')?.[1] ?? '';
  });
}

export type MockedOperations = Record<string, (variables: Record<string, unknown>) => unknown>;

/**
 * Answers the named operations with made-up data (`data` of the response) and lets every other request through. A batched request (an array)
 * that holds a mocked operation cannot be answered in part, so it fails the test at once with that reason instead of letting real data through.
 */
export async function mockGraphqlOperations(page: Page, operations: MockedOperations): Promise<void> {
  await page.route(GRAPHQL_URL, async (route) => {
    const names = operationNamesOf(route);
    if (names === null || !names.some((name) => name in operations)) return route.fallback();
    const body = route.request().postDataJSON() as unknown;
    if (Array.isArray(body)) {
      throw new Error(`Batched GraphQL request (${names.join(', ')}): the link-blocks mock answers single operations only.`);
    }
    const variables = ((body as { variables?: Record<string, unknown> }).variables ?? {}) as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: operations[names[0]](variables) }) });
  });
}

/**
 * Removes a block this spec added when an assertion failed before the scenario's own Remove step (call it from `finally`, only when the scenario
 * did not reach its own Remove). It first waits for the entry to appear, because an add still in flight when the assertion failed saves it a moment
 * later; nothing appearing in that time means nothing leaked. A cleanup that fails is logged, never thrown: it must not hide the failure that
 * brought us here.
 */
export async function removeLeftoverBlock(page: Page, host: string): Promise<void> {
  try {
    await page.keyboard.press('Escape');
    const entry = page.getByTestId('link-block-entry').filter({ hasText: host });
    const appeared = await expect.poll(() => entry.count(), { timeout: 5_000, intervals: [250, 500, 1_000] }).toBeGreaterThan(0).then(() => true, () => false);
    if (!appeared) return;
    await page.getByRole('button', { name: `Remove block ${host}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove block' }).click();
    await expect(entry).toHaveCount(0);
  } catch (error) {
    console.error(`link-blocks e2e cleanup failed for ${host}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
