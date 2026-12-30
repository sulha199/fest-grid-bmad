"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { AppHeader, BUTTON_PRESS_CLASS, BlockingLoader, PageContainer, PageHeader } from "@festgrid/ui"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { graphqlClient } from "@/lib/graphql-client"
import { useGetMySettingsQuery } from "@/generated/graphql"
import { Switch } from "@/components/ui/switch"
import { Link } from "@/i18n/navigation"
import { useClearViewHistory, useSetKeepViewHistory } from "@/features/history/use-keep-view-history"
import { KeepHistoryOffDialog, type KeepHistoryOffChoice } from "./keep-history-off-dialog"
import { PersonalizationPanel } from "./personalization-panel"
import { AnalyticsPanel } from "./analytics-panel"

/**
 * Story 15.3 (AC 10, 11): the page `/settings/privacy` (sign-in, no role). The history panel (the "Keep viewing history" switch and a link
 * to the page) and the owner-approved history text of `EXPERIENCE.md`. Story 15.10 (AC 15): `personalization-panel.tsx` is the first child,
 * drawn only while `mySettings.personalizationAvailable` (the server switch) is true, and the title is "Privasi dan personalisasi" then,
 * "Privasi" otherwise (contracts section 7). The history panel stays for everyone; the panel gets its value from this one `getMySettings` read.
 */
export function PrivacyContent() {
  const t = useTranslations("PrivacySettings")
  const tp = useTranslations("PersonalizationSettings")
  const { session, isLoading: authLoading } = useAuthSession()
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isBlocking, setIsBlocking] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  // The switch is disabled while saving, so the focus it held falls to <body>: it is given back once saving and the blocking loader end.
  const switchRef = useRef<HTMLButtonElement>(null)
  const restoreFocusRef = useRef(false)

  useEffect(() => {
    if (!isSaving && !isBlocking && restoreFocusRef.current) {
      restoreFocusRef.current = false
      switchRef.current?.focus()
    }
  }, [isSaving, isBlocking])

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession()

  const { data, isLoading, error, refetch } = useGetMySettingsQuery(graphqlClient, {}, { enabled: !!session })
  const setKeepViewHistory = useSetKeepViewHistory()
  const clearViewHistory = useClearViewHistory()

  const keep = data?.mySettings?.keepViewHistory ?? true
  const personalizationAvailable = data?.mySettings?.personalizationAvailable === true
  const personalizationEnabled = data?.mySettings?.personalizationEnabled ?? false

  const save = async (value: boolean) => {
    restoreFocusRef.current = true
    setIsSaving(true)
    try {
      await setKeepViewHistory(value)
      return true
    } catch {
      toast.error(t("saveError"))
      return false
    } finally {
      setIsSaving(false)
    }
  }

  const handleSwitch = (checked: boolean) => {
    // Turning it off asks first; the switch stays on until the user chooses ("Batal" leaves it on).
    if (!checked) {
      setIsDialogOpen(true)
      return
    }
    void save(true)
  }

  const handleChoose = async (choice: KeepHistoryOffChoice) => {
    setIsDialogOpen(false)
    if (choice === "keep") {
      await save(false)
      return
    }
    // The switch first, then clear, so nothing is recorded in between (AC 6).
    setIsBlocking(true)
    try {
      if (!(await save(false))) return
      try {
        await clearViewHistory()
        toast(t("historyDeleted"))
      } catch {
        // The switch is saved (off) and the history is still stored: say that, not "could not save".
        toast.error(t("clearFailed"))
      }
    } finally {
      setIsBlocking(false)
    }
  }

  // Signed out: the page stays empty behind the sign-in popup.
  if (!authLoading && !session) return null

  if (authLoading || isLoading) {
    return (
      <PageContainer fullWidth={false}>
        <AppHeader />
        <div role="status" aria-busy="true" aria-label={t("loadingLabel")}>
          <div className="h-10 w-48 bg-muted rounded motion-safe:animate-pulse" />
          <div className="mt-4 h-24 w-full bg-muted rounded motion-safe:animate-pulse" />
        </div>
      </PageContainer>
    )
  }

  if (error) {
    return (
      <PageContainer fullWidth={false} className="text-center space-y-4">
        <AppHeader />
        <p role="alert" className="text-destructive dark:text-red-400 font-medium">{t("loadError")}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className={`${BUTTON_PRESS_CLASS} inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
        >
          {t("retry")}
        </button>
      </PageContainer>
    )
  }

  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <PageHeader title={personalizationAvailable ? tp("pageTitle") : t("title")} />

      {personalizationAvailable && <PersonalizationPanel enabled={personalizationEnabled} />}

      <AnalyticsPanel />

      <section aria-labelledby="privacy-history-title" className="rounded-lg border-2 border-ink bg-card p-6 text-card-foreground shadow">
        <h2 id="privacy-history-title" className="text-lg font-semibold leading-none">{t("historyPanelTitle")}</h2>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p id="keep-history-label" className="font-semibold">{t("keepHistoryLabel")}</p>
            <p id="keep-history-help" className="text-sm text-muted-foreground">{t("keepHistoryHelp")}</p>
          </div>
          <Switch
            checked={keep}
            ref={switchRef}
            disabled={isSaving}
            onCheckedChange={handleSwitch}
            aria-labelledby="keep-history-label"
            aria-describedby="keep-history-help"
          />
        </div>
        <Link href="/history" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold underline">
          {t("historyLink")}
        </Link>
        <p className="mt-4 text-sm text-muted-foreground">
          <strong>{t("historyTextLead")}</strong> {t("historyText")}
        </p>
      </section>

      <KeepHistoryOffDialog open={isDialogOpen} returnFocusRef={switchRef} onChoose={handleChoose} onCancel={() => setIsDialogOpen(false)} />
      <BlockingLoader active={isBlocking} />
    </PageContainer>
  )
}
