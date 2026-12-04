import { beforeEach, describe, expect, it, vi } from 'vitest';

// Story 12.4 part B (B-AC1, owner decision of 2026-12-03: the full URL never appears in the HTML of the page nor of the `@modal` route).
// Both routes read the event only through `getEventBySlugCached` and hand its answer to the client unchanged (dehydrated state), so the
// guard is the document this fetcher sends: it must select the opaque link descriptor and never the destination.

const requestMock = vi.fn();
vi.mock('@/lib/graphql-client', () => ({
  graphqlClient: { request: requestMock },
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }),
}));

beforeEach(() => {
  requestMock.mockReset();
});

/** The text of the `links { ... }` selection of the operation, or null when it is absent. */
function linksSelection(query: string): string | null {
  const start = query.search(/\blinks\s*\{/);
  if (start === -1) return null;
  const open = query.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < query.length; i += 1) {
    if (query[i] === '{') depth += 1;
    if (query[i] === '}') {
      depth -= 1;
      if (depth === 0) return query.slice(open + 1, i);
    }
  }
  return null;
}

describe('getEventBySlugCached (page and @modal route)', () => {
  it('requests the link descriptor { id label host } and never the url', async () => {
    requestMock.mockResolvedValue({ eventBySlug: null });
    const { getEventBySlugCached } = await import('./get-event-by-slug-cached');

    await getEventBySlugCached('a-slug-for-the-document-test');

    expect(requestMock).toHaveBeenCalledTimes(1);
    const [document, variables] = requestMock.mock.calls[0];
    expect(variables).toEqual({ slug: 'a-slug-for-the-document-test' });
    const selection = linksSelection(String(document));
    expect(selection).not.toBeNull();
    expect(selection!.split(/\s+/).filter(Boolean).sort()).toEqual(['host', 'id', 'label']);
  });

  it('returns null and never throws when the API call fails', async () => {
    requestMock.mockRejectedValue(new Error('boom'));
    const { getEventBySlugCached } = await import('./get-event-by-slug-cached');

    await expect(getEventBySlugCached('another-slug-for-the-failure-test')).resolves.toBeNull();
  });
});
