import { discoveryViewerKey, selectCardContext, useDiscoveryListStore } from '@/lib/state/discovery-list-store'

/** The `fromList` value of a card link that comes from the Discovery list (`navigation-hook.ts`). */
export const FROM_DISCOVERY = 'discovery'

/**
 * Story 15.7 AC 11 (AD-69 rule 3, contracts 4.4): `{ position, source }` for the analytics events of an event, and `{}` otherwise, so the keys are
 * absent outside Discovery. `fromDiscovery` says the action came from the Discovery list: the list page in its default mode, or the detail
 * page opened with `fromList=discovery`. A filtered list, Favorites, History or a direct link is never Discovery, whatever the store holds
 * (an event can be in the pinned list and be opened from elsewhere). Also needs the event to be in the pinned list of this viewer. Never an id.
 */
export function discoveryCardAnalytics(
  eventId: string,
  session: { user?: { id?: string | null } | null } | null | undefined,
  fromDiscovery: boolean,
): { position?: number; source?: string } {
  if (!fromDiscovery) return {};
  const context = selectCardContext(useDiscoveryListStore.getState(), eventId, discoveryViewerKey(session));
  return context ? { position: context.position, source: context.source } : {};
}
