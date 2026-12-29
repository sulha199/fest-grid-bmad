'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { BlockingLoader, Checkbox } from '@festgrid/ui'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Link } from '@/i18n/navigation'
import { graphqlClient } from '@/lib/graphql-client'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { useGetMySettingsQuery } from '@/generated/graphql'
import { PersonalOrderChoice, type PersonalOrderAnswer } from './personal-order-choice'
import { useAcceptConsent } from './use-accept-consent'

/** How long the screen waits for the settings answer before it gives up on the order question (the Discovery reader waits the same 3 s). */
const SETTINGS_WAIT_MS = 3000

interface ConsentScreenProps {
  /** The status the API answered: its `legalVersion` is the one sent back (AC 4). */
  legalVersion: number
  personalizationConsented: boolean
}

/**
 * Story 17.1a (AC 1, 3 to 7, 12): the blocking consent screen. A Radix modal `Dialog` with no close button; Escape and an outside click do
 * nothing. The required box and "Continue" are drawn at once; the order question (by my interests, 18+, or by date) is added below the
 * required box when `getMySettings` answers `personalizationAvailable` and the account has not consented yet. It has no default, and
 * "Continue" needs an answer while it is shown. While the settings answer is pending the question is drawn invisibly at its real height and
 * "Continue" waits (bounded to 3 s, like the Discovery reader). The height stays held when the question is not asked after all, so nothing
 * moves under the user's finger. A raised legal version clears the box and the answer (nothing is accepted unread). `ph-no-capture`: the
 * choice about personalization and age never goes to session replay.
 */
export function ConsentScreen({ legalVersion, personalizationConsented }: ConsentScreenProps) {
  const t = useTranslations('Consent')
  const termsId = useId()
  const questionId = useId()
  const helpId = useId()
  const [termsChecked, setTermsChecked] = useState(false)
  const [orderAnswer, setOrderAnswer] = useState<PersonalOrderAnswer | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)
  const { accept, isSaving, failure } = useAcceptConsent()

  // A raised legal version (the status was read again after `LEGAL_VERSION_MISMATCH`) is a new text: the box and the answer start empty again.
  const [boxesVersion, setBoxesVersion] = useState(legalVersion)
  if (boxesVersion !== legalVersion) {
    setBoxesVersion(legalVersion)
    setTermsChecked(false)
    setOrderAnswer(null)
  }

  // The Discovery reader's own wait: the order question needs the server switch, which only the settings answer carries.
  const settings = useGetMySettingsQuery(graphqlClient, {}, { staleTime: 5 * 60_000 })
  const [gaveUp, setGaveUp] = useState(false)
  const settingsPending = settings.status === 'pending' && !personalizationConsented && !gaveUp
  useEffect(() => {
    if (!settingsPending) return
    const timer = setTimeout(() => setGaveUp(true), SETTINGS_WAIT_MS)
    return () => clearTimeout(timer)
  }, [settingsPending])
  const available = settings.data?.mySettings?.personalizationAvailable === true
  const showChoice = available && !personalizationConsented && !gaveUp
  // Space held for a pending answer is not given back when the answer is "unavailable" or late: in a centred dialog the buttons would move at
  // the moment "Continue" becomes enabled, and "Sign out" could land where the finger already is.
  const [heldSpace] = useState(settingsPending)

  const handleContinue = async () => {
    // `null` when the question was not asked: accepting the terms alone writes and withdraws no choice.
    const result = await accept(legalVersion, showChoice ? orderAnswer === 'personal' : null)
    if (result === 'ok' || result === 'superseded') return
    // Every mismatch outcome clears the box and the answer, not only a changed `legalVersion` (the status read may fail or answer the same version): nothing is
    // accepted unread, and a stale version is never sent again by one more click.
    if (result === 'version-changed') {
      setTermsChecked(false)
      setOrderAnswer(null)
    }
    // The controls were disabled while saving, which dropped focus: put it back (the required box when the boxes were cleared).
    requestAnimationFrame(() => {
      const target = result === 'version-changed' ? document.getElementById(termsId) : continueRef.current
      target?.focus()
    })
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      // The existing path: the `SIGNED_OUT` branch of `AuthSessionProvider` empties the cache and the gate resets itself.
      await getSupabaseBrowserClient().auth.signOut()
    } catch (error) {
      // The screen stays; the user can try again. Nothing the user chose is logged.
      console.warn('Consent: sign out failed:', error)
    } finally {
      setSigningOut(false)
    }
  }

  const cue = <span className="sr-only"> {t('opensInNewTab')}</span>
  const link = (href: '/terms' | '/privacy') => (chunks: React.ReactNode) => (
    <Link href={href} target="_blank" rel="noopener noreferrer" className="inline-block min-h-6 font-semibold underline underline-offset-2">
      {chunks}
      {cue}
    </Link>
  )

  return (
    <Dialog open modal>
      <DialogContent
        showCloseButton={false}
        className="ph-no-capture max-h-[calc(100dvh-1rem)] sm:max-w-md"
        data-testid="consent-screen"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogTitle ref={titleRef} tabIndex={-1} className="text-xl outline-none">
          {t('screenTitle')}
        </DialogTitle>
        <DialogDescription>{t('screenIntro')}</DialogDescription>

        {failure === 'version-changed' && (
          <p role="alert" className="text-sm font-semibold">
            {t('versionChanged')}
          </p>
        )}

        <Checkbox
          id={termsId}
          checked={termsChecked}
          onChange={setTermsChecked}
          disabled={isSaving}
          required
          className="min-h-11 w-full !items-start py-2"
          label={t.rich('termsLabel', { terms: link('/terms'), privacy: link('/privacy') })}
        />

        {(settingsPending || showChoice || heldSpace) && (
          // Until the question is asked it is drawn invisibly and out of the tab order and the accessibility tree: it holds its real
          // height, so neither showing it nor giving up on it moves anything.
          <div
            aria-hidden={!showChoice || undefined}
            inert={!showChoice || undefined}
            data-testid={showChoice ? undefined : 'consent-optional-placeholder'}
            className={`space-y-2 rounded-md border-2 border-dashed border-ink p-3 ${showChoice ? '' : 'invisible'}`}
          >
            <p id={showChoice ? questionId : undefined} className="font-mono text-xs font-bold uppercase">
              {t('orderQuestion')}
            </p>
            <PersonalOrderChoice
              value={orderAnswer}
              onChange={setOrderAnswer}
              disabled={isSaving}
              labelledBy={showChoice ? questionId : undefined}
              describedBy={showChoice ? helpId : undefined}
            />
            <p id={showChoice ? helpId : undefined} className="text-sm text-muted-foreground">
              {t('optionalHelp')}
            </p>
          </div>
        )}

        {failure === 'failed' && (
          <p role="alert" className="text-sm font-semibold text-destructive dark:text-red-400">
            {t('acceptError')}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            ref={continueRef}
            type="button"
            className="min-h-11"
            disabled={!termsChecked || isSaving || settingsPending || (showChoice && orderAnswer === null)}
            onClick={() => void handleContinue()}
          >
            {t('continue')}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={isSaving || signingOut} onClick={() => void handleSignOut()}>
            {t('signOut')}
          </Button>
        </div>
        <BlockingLoader active={isSaving} label={t('saving')} />
      </DialogContent>
    </Dialog>
  )
}
