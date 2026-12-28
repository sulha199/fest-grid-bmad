'use client'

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
  return useGetMyConsentStatusQuery(graphqlClient, undefined, {
    enabled,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  })
}
