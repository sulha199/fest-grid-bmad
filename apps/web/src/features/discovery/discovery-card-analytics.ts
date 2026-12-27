import { discoveryViewerKey, selectCardContext, useDiscoveryListStore } from '@/lib/state/discovery-list-store'

/**
 * Story 15.7 AC 11 (AD-69 rule 3, contracts 4.4): `{ position, source }` for the analytics events of an event that is in the pinned Discovery
 * list of the current viewer, and `{}` for any other event, so the keys are absent outside Discovery (the detail page opened from Discovery
 * included, which reads the same store). Never carries an id.
 */
export function discoveryCardAnalytics(
  eventId: string,
  session: { user?: { id?: string | null } | null } | null | undefined,
): { position?: number; source?: string } {
  const context = selectCardContext(useDiscoveryListStore.getState(), eventId, discoveryViewerKey(session))
  return context ? { position: context.position, source: context.source } : {}
}
