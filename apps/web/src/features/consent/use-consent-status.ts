'use client'

import { useQueryClient } from '@tanstack/react-query'
import { graphqlClient } from '@/lib/graphql-client'
import { useGetMyConsentStatusQuery } from '@/generated/graphql'

/** The one cache entry of the consent status (the generated hook's key for a call without variables). */
export const CONSENT_STATUS_QUERY_KEY = ['getMyConsentStatus'] as const

/**
 * Story 17.1a (AC 8): `myConsentStatus`, read once per page load. No retry, never stale, no refetch on focus, reconnect or mount: a failed
 * read leaves the app open (the gate's `failed-open`) and is tried again on the next full page load, not on a timer or a route change.
 * `enabled` is false for a signed-out visitor and on an exempt path.
 */
export function useConsentStatus(enabled: boolean) {
  const queryClient = useQueryClient()
  // A failed read stays failed for this page load: the observer stays mounted when the user goes to an exempt page and back, and `enabled`
  // flipping on would fetch an errored (so stale) query again. `retryOnMount` does not cover that, so the failure itself turns the query off.
  // A sign-out or another account resets the cache entry, which clears the failure.
  const failed = queryClient.getQueryState(CONSENT_STATUS_QUERY_KEY)?.status === 'error'
  return useGetMyConsentStatusQuery(graphqlClient, undefined, {
    enabled: enabled && !failed,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    // An errored read is stale: without this it would be tried again when the user goes from an exempt page back to a normal one.
    retryOnMount: false,
  })
}
