'use client'

import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { graphqlClient } from '@/lib/graphql-client'
import { useAcceptConsentMutation, type GetMyConsentStatusQuery } from '@/generated/graphql'
import { useConsentGateStore } from '@/lib/state/consent-gate-store'
import { resetDiscoveryClientState } from '@/features/discovery/reset-discovery-client-state'
import { CONSENT_STATUS_QUERY_KEY } from './use-consent-status'
import { readConsentErrorCode } from './consent-error'

export type AcceptConsentFailure = 'version-changed' | 'failed'

/**
 * What one accept call ended with: `ok` hides the screen. `superseded`: the user signed out or another account took over the tab while the call
 * ran, so the answer belongs to nobody on this screen and nothing is written. Anything else leaves the screen up.
 */
export type AcceptConsentResult = 'ok' | 'superseded' | AcceptConsentFailure

/** Every `getMySettings` entry (the Settings page's `{}` variant and the Discovery reader's none), so an opt-in shows without a reload. */
const MY_SETTINGS_PREFIX = ['getMySettings'] as const

/**
 * Story 17.1a (AC 4 to 6): the accept call of the consent screen. `legalVersion` is the one the status answered, never a constant of the web.
 * `personalization` is the answer to the order question: `true` goes with `adultConfirmed: true`, `false` is an explicit no, and `null`
 * means the question was not asked (accepting the terms alone must not write or withdraw a choice).
 *
 * Round 2 (review patches): only the accept call itself can show "Could not save". Once the API has answered `termsAccepted: true` the
 * client steps (Discovery reset, settings refetch) run in their own try/catch and the status cache is always set, so a throw in them never
 * keeps the screen up for a user who is already accepted. An answer with `termsAccepted: false` is treated as a changed version: the status
 * is read again and the screen shows the notice.
 *
 * The status cache belongs to the account that pressed "Continue": if the gate was reset while the call ran (`signOuts`), the answer is
 * dropped. Writing it would mark the next account as accepted, and it would never see the screen.
 */
export function useAcceptConsent() {
  const queryClient = useQueryClient()
  const { mutateAsync } = useAcceptConsentMutation(graphqlClient)
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<AcceptConsentFailure | null>(null)

  const refetchStatus = useCallback(
    () => queryClient.refetchQueries({ queryKey: CONSENT_STATUS_QUERY_KEY }).catch(() => undefined),
    [queryClient],
  )

  const accept = useCallback(
    async (legalVersion: number, personalization: boolean | null): Promise<AcceptConsentResult> => {
      setIsSaving(true)
      setFailure(null)
      const startedAt = useConsentGateStore.getState().signOuts
      const superseded = () => useConsentGateStore.getState().signOuts !== startedAt
      try {
        let answer: Awaited<ReturnType<typeof mutateAsync>>
        try {
          answer = await mutateAsync({
            input: { legalVersion, personalization, adultConfirmed: personalization === true ? true : null },
          })
        } catch (error) {
          if (superseded()) return 'superseded'
          if (readConsentErrorCode(error) === 'LEGAL_VERSION_MISMATCH') {
            setFailure('version-changed')
            await refetchStatus()
            return 'version-changed'
          }
          // `CONSENT_REQUIRED` cannot come from this screen; if it does, it is the same message. `UNAUTHENTICATED` is the shared client's.
          setFailure('failed')
          return 'failed'
        }
        if (superseded()) return 'superseded'
        if (!answer.acceptConsent.termsAccepted) {
          setFailure('version-changed')
          await refetchStatus()
          return 'version-changed'
        }
        try {
          resetDiscoveryClientState(queryClient)
          void queryClient.invalidateQueries({ queryKey: MY_SETTINGS_PREFIX }).catch(() => undefined)
        } catch (error) {
          // The terms are accepted; a stale Discovery cache must not keep the screen up.
          console.warn('Consent: client state reset failed:', error)
        }
        // Last: this hides the screen.
        queryClient.setQueryData<GetMyConsentStatusQuery>(CONSENT_STATUS_QUERY_KEY, { myConsentStatus: answer.acceptConsent })
        return 'ok'
      } finally {
        setIsSaving(false)
      }
    },
    [mutateAsync, queryClient, refetchStatus],
  )

  return { accept, isSaving, failure }
}
