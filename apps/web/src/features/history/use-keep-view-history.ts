'use client'

import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthSession } from '@/components/providers/auth-session-provider'
import { graphqlClient } from '@/lib/graphql-client'
import {
  useClearViewHistoryMutation,
  useGetMySettingsQuery,
  useUpdateUserSettingsMutation,
  type GetMySettingsQuery,
} from '@/generated/graphql'
import { useHistoryOrderStore } from './history-order-store'

/** The shared `getMySettings` cache entry (Settings, the History page and the recording hook read the same one). */
export const MY_SETTINGS_QUERY_KEY = ['getMySettings', {}] as const
/** Every History page query starts with this key, so one invalidation reaches them. */
export const VIEW_HISTORY_QUERY_KEY = 'viewHistory'

/**
 * Story 15.3: the user's "Keep viewing history" switch, read through the shared `getMySettings` query (same cache as Settings).
 * `undefined` while it loads, when it failed, or when signed out; callers treat only `true` as on, so nothing is recorded until the
 * switch is known to be on.
 */
export function useKeepViewHistory(): boolean | undefined {
  const { session } = useAuthSession()
  const { data } = useGetMySettingsQuery(graphqlClient, {}, { enabled: !!session, staleTime: 5 * 60_000 })
  return session ? data?.mySettings?.keepViewHistory : undefined
}

/** Saves the switch through `updateUserSettings` and writes the answer into the shared settings cache. Throws when the save fails. */
export function useSetKeepViewHistory(): (keep: boolean) => Promise<void> {
  const queryClient = useQueryClient()
  const { mutateAsync } = useUpdateUserSettingsMutation(graphqlClient)
  return useCallback(
    async (keep: boolean) => {
      const result = await mutateAsync({ input: { keepViewHistory: keep } })
      queryClient.setQueryData<GetMySettingsQuery>(MY_SETTINGS_QUERY_KEY, (old) =>
        old ? { ...old, mySettings: { ...old.mySettings, keepViewHistory: result.updateUserSettings.keepViewHistory } } : old,
      )
    },
    [mutateAsync, queryClient],
  )
}

/** Deletes every history row (`clearViewHistory`), empties the frozen order and refreshes the History page. Throws when it fails. */
export function useClearViewHistory(): () => Promise<void> {
  const queryClient = useQueryClient()
  const { mutateAsync } = useClearViewHistoryMutation(graphqlClient)
  return useCallback(async () => {
    await mutateAsync({})
    useHistoryOrderStore.getState().clear()
    await queryClient.invalidateQueries({ queryKey: [VIEW_HISTORY_QUERY_KEY] })
  }, [mutateAsync, queryClient])
}
