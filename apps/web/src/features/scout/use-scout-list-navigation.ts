'use client'

import { useAuthSession } from '@/components/providers/auth-session-provider'
import { useScoutListPages, type ScoutListPages } from './use-scout-list-pages'

/**
 * Story 16.9 AC 22 (contracts 8.2): the detail page's Next and Previous read the Scout list through this hook. It reads the same store and the
 * same cache key as `useScoutList` and works from the store's `request` alone (no filters argument, no page). With `enabled: false` it sends
 * no request on mount; `fetchNextPage` still reads the next slice. With an empty store (a full reload of a detail page) or another user's
 * list it returns no events and no next page. Not wired into `navigation-hook.ts` here (Story 16.10 owns that file).
 */
export function useScoutListNavigation(enabled: boolean): ScoutListPages {
  const { session } = useAuthSession()
  const { pages } = useScoutListPages({ userId: session?.user?.id ?? null, enabled })
  return { ...pages, anchorEventId: null }
}
