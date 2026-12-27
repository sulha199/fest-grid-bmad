'use client'

import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { capturePostHogEvent } from '@festgrid/analytics'
import { graphqlClient } from '@/lib/graphql-client'
import {
  useResetPersonalizationMutation,
  useUpdateUserSettingsMutation,
  type GetMySettingsQuery,
} from '@/generated/graphql'
import { MY_SETTINGS_QUERY_KEY } from '@/features/history/use-keep-view-history'
import { resetDiscoveryClientState } from '@/features/discovery/reset-discovery-client-state'

/**
 * Story 15.10 (AC 16, 19): the personalization switch and the reset, over the generated mutations.
 *
 * After a successful switch (off or on) and after a successful reset, in this order: the Discovery list of this browser is forgotten
 * (`resetDiscoveryClientState`: `clear()` of the pinned store, then the `['discovery']` queries; never `['events']`), then the stored value is
 * written into the shared `getMySettings` cache. No id goes into a URL, a property or a log.
 */

/** Runs a client-side step after the server has stored the change; a throw is swallowed (the stored change stands). */
function afterStored(step: () => void): void {
  try {
    step()
  } catch {
    // Silent on purpose: the change is stored; the cache is refreshed by the next read.
  }
}

/** Saves the switch. Throws only when the save itself fails (nothing is cleared and nothing is captured then); a failing client step after it is swallowed. */
export function useSetPersonalizationEnabled(): (enabled: boolean) => Promise<void> {
  const queryClient = useQueryClient()
  const { mutateAsync } = useUpdateUserSettingsMutation(graphqlClient)
  return useCallback(
    async (enabled: boolean) => {
      const result = await mutateAsync({ input: { personalizationEnabled: enabled } })
      // The server has stored the value. A client-side step that throws must never turn this into "Could not save": each step is
      // guarded on its own, so one failure does not skip the next, and none reaches the caller.
      afterStored(() => resetDiscoveryClientState(queryClient))
      afterStored(() =>
        queryClient.setQueryData<GetMySettingsQuery>(MY_SETTINGS_QUERY_KEY, (old) =>
          old
            ? { ...old, mySettings: { ...old.mySettings, personalizationEnabled: result.updateUserSettings.personalizationEnabled } }
            : old,
        ),
      )
      // AD-69 rule 3, contracts 4.4: one event, no properties, only after the save of "off" succeeded.
      if (!enabled) afterStored(() => capturePostHogEvent('personalization_turned_off'))
    },
    [mutateAsync, queryClient],
  )
}

/** Runs `resetPersonalization`. Throws only when the server call fails or does not answer `true` (the page and the list stay as they were). */
export function useResetPersonalization(): () => Promise<void> {
  const queryClient = useQueryClient()
  const { mutateAsync } = useResetPersonalizationMutation(graphqlClient)
  return useCallback(async () => {
    const answer = await mutateAsync({})
    // The server answers `true` or fails; anything else is not a stored reset.
    if (answer.resetPersonalization !== true) throw new Error('resetPersonalization was not applied')
    afterStored(() => resetDiscoveryClientState(queryClient))
  }, [mutateAsync, queryClient])
}
