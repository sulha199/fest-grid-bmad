/**
 * Story 15.3: the `historyCursor` argument of `Query.events(history: true)` is the string `<lastViewedAt>|<eventId>`, built from the
 * last item the client holds (its `lastViewedAt` and `id`). It goes in the request variables, never in a URL (AD-68 rule 4).
 */
export interface HistoryCursorSource {
  id: string;
  lastViewedAt?: string | null;
}

/** `null` when the item has no view time (the server sets it on every history item), so the caller sends no cursor rather than a wrong one. */
export function buildHistoryCursor(lastItem: HistoryCursorSource | undefined): string | null {
  if (!lastItem || !lastItem.lastViewedAt) return null;
  return `${lastItem.lastViewedAt}|${lastItem.id}`;
}
