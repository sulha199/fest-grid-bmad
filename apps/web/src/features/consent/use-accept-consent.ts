'use client'

import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { graphqlClient } from '@/lib/graphql-client'
import { useAcceptConsentMutation, type GetMyConsentStatusQuery } from '@/generated/graphql'
import { resetDiscoveryClientState } from '@/features/discovery/reset-discovery-client-state'
import { CONSENT_STATUS_QUERY_KEY } from './use-consent-status'
import { readConsentErrorCode } from './consent-error'

export type AcceptConsentFailure = 'version-changed' | 'failed'

/** Every `getMySettings` entry (the Settings page's `{}` variant and the Discovery reader's none), so an opt-in shows without a reload. */
const MY_SETTINGS_PREFIX = ['getMySettings'] as const

/**
 * Story 17.1a (AC 4 to 6): the accept call of the consent screen. `legalVersion` is the one the status answered, never a constant of the web.
 * `optIn` true sends `personalization: true` with `adultConfirmed: true`; false sends `personalization: null` (accepting the terms must
 * not write or withdraw a choice).
 */
export function useAcceptConsent() {
  const queryClient = useQueryClient()
  const { mutateAsync } = useAcceptConsentMutation(graphqlClient)
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<AcceptConsentFailure | null>(null)

  const accept = useCallback(
    async (legalVersion: number, optIn: boolean) => {
      setIsSaving(true)
      setFailure(null)
      try {
        const answer = await mutateAsync({
          input: optIn
            ? { legalVersion, personalization: true, adultConfirmed: true }
            : { legalVersion, personalization: null, adultConfirmed: null },
        })
        resetDiscoveryClientState(queryClient)
        void queryClient.invalidateQueries({ queryKey: MY_SETTINGS_PREFIX })
        // Last: this hides the screen.
        queryClient.setQueryData<GetMyConsentStatusQuery>(CONSENT_STATUS_QUERY_KEY, { myConsentStatus: answer.acceptConsent })
      } catch (error) {
        if (readConsentErrorCode(error) === 'LEGAL_VERSION_MISMATCH') {
          setFailure('version-changed')
          await queryClient.refetchQueries({ queryKey: CONSENT_STATUS_QUERY_KEY }).catch(() => undefined)
        } else {
          // `CONSENT_REQUIRED` cannot come from this screen; if it does, it is the same message. `UNAUTHENTICATED` is the shared client's.
          setFailure('failed')
        }
      } finally {
        setIsSaving(false)
      }
    },
    [mutateAsync, queryClient],
  )

  return { accept, isSaving, failure }
}
