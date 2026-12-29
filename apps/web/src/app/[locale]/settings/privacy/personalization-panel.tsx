"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { BlockingLoader, ConfirmActionDialog } from "@festgrid/ui"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { AdultConfirmationCheckbox } from "@/features/consent/adult-confirmation-checkbox"
import { useResetPersonalization, useSetPersonalizationEnabled } from "@/features/settings/use-personalization-controls"

interface PersonalizationPanelProps {
  /** `mySettings.personalizationEnabled`, read by `PrivacyContent` from the one shared `getMySettings` query. */
  enabled: boolean
}

/**
 * Story 15.10 (AC 15, 17, 20): the personalization panel, the first child of the Privacy page, drawn only while the server switch says it is
 * available (`PrivacyContent` decides). The switch saves at once both ways (Non-Blocking: disabled while saving, focus given back); the reset
 * asks first through the shared `ConfirmActionDialog`, then runs under the `BlockingLoader` (Blocking: a destructive action) and ends in a toast.
 * `ph-no-capture` (AD-69; story AC 19 deviation: the Privacy page carries none, so the panel carries its own): nothing of this panel goes into session replay.
 */
export function PersonalizationPanel({ enabled }: PersonalizationPanelProps) {
  const t = useTranslations("PersonalizationSettings")
  const setEnabled = useSetPersonalizationEnabled()
  const reset = useResetPersonalization()
  const [isSaving, setIsSaving] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  // Story 17.1a (AC 13): turning the switch on asks for the 18+ confirmation first; nothing is written until "Turn on".
  const [isAdultDialogOpen, setIsAdultDialogOpen] = useState(false)
  const [adultChecked, setAdultChecked] = useState(false)
  // A disabled switch drops its focus to <body>; a click does not focus a button in Safari. Both are given back by ref once the work ends.
  const switchRef = useRef<HTMLButtonElement>(null)
  const resetButtonRef = useRef<HTMLButtonElement>(null)
  const restoreFocusTo = useRef<"switch" | "reset" | null>(null)

  // One piece of work at a time: the switch and the reset button block each other, so the two clears never race.
  const isBusy = isSaving || isResetting

  useEffect(() => {
    if (!isSaving && !isResetting && restoreFocusTo.current) {
      const target = restoreFocusTo.current === "switch" ? switchRef.current : resetButtonRef.current
      restoreFocusTo.current = null
      target?.focus()
    }
  }, [isSaving, isResetting])

  const handleSwitch = (checked: boolean) => {
    if (isBusy) return
    if (checked) {
      setAdultChecked(false)
      setIsAdultDialogOpen(true)
      return
    }
    void save(false)
  }

  const closeAdultDialog = () => {
    setIsAdultDialogOpen(false)
    setAdultChecked(false)
    // The switch is controlled by the saved value, so it stays off; focus goes back to it.
    switchRef.current?.focus()
  }

  const handleConfirmAdult = () => {
    if (isBusy || !adultChecked) return
    setIsAdultDialogOpen(false)
    setAdultChecked(false)
    void save(true, true)
  }

  const save = async (checked: boolean, adultConfirmed?: boolean) => {
    if (isBusy) return
    restoreFocusTo.current = "switch"
    setIsSaving(true)
    try {
      await setEnabled(checked, adultConfirmed ? { adultConfirmed: true } : undefined)
    } catch {
      toast.error(t("saveError"))
    } finally {
      setIsSaving(false)
    }
  }

  const handleConfirmReset = async () => {
    if (isBusy) return
    // Close first so the blocking loader is the only layer; the focus goes back to the button when the work ends.
    restoreFocusTo.current = "reset"
    setIsDialogOpen(false)
    setIsResetting(true)
    try {
      await reset()
      toast(t("resetDone"))
    } catch {
      toast.error(t("resetError"))
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <section
      aria-labelledby="privacy-personalization-title"
      className="ph-no-capture mb-6 rounded-lg border-2 border-ink bg-card p-6 text-card-foreground shadow"
    >
      <h2 id="privacy-personalization-title" className="text-lg font-semibold leading-none">{t("panelTitle")}</h2>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p id="personalization-label" className="font-semibold">{t("switchLabel")}</p>
          <p id="personalization-help" className="text-sm text-muted-foreground">{t("switchHelp")}</p>
        </div>
        <Switch
          checked={enabled}
          ref={switchRef}
          disabled={isBusy}
          onCheckedChange={handleSwitch}
          aria-labelledby="personalization-label"
          aria-describedby="personalization-help"
        />
      </div>
      {/* Polite live region, always in the DOM so the text is announced when it appears. */}
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm text-muted-foreground">
        {isSaving ? t("saving") : null}
      </p>
      <p className="mt-4 text-sm text-muted-foreground">
        <strong>{t("usedLead")}</strong> {t("usedText")}
      </p>
      <Button
        type="button"
        variant="outline"
        ref={resetButtonRef}
        onClick={() => setIsDialogOpen(true)}
        disabled={isBusy}
        className="mt-4 min-h-11"
      >
        {t("resetButton")}
      </Button>
      <ConfirmActionDialog
        open={isDialogOpen}
        title={t("resetDialogTitle")}
        description={t("resetDialogBody")}
        confirmLabel={t("resetConfirm")}
        cancelLabel={t("resetCancel")}
        confirmVariant="destructive"
        onConfirm={handleConfirmReset}
        onCancel={() => setIsDialogOpen(false)}
      />
      <ConfirmActionDialog
        open={isAdultDialogOpen}
        title={t("adultDialogTitle")}
        description={t("adultDialogBody")}
        confirmLabel={t("adultDialogConfirm")}
        cancelLabel={t("adultDialogCancel")}
        confirmDisabled={!adultChecked}
        // The dialog is portalled outside this panel's `ph-no-capture` root: the age choice must not reach session replay either (AC 12, 13).
        className="ph-no-capture"
        onConfirm={handleConfirmAdult}
        onCancel={closeAdultDialog}
      >
        <div className="mt-4">
          <AdultConfirmationCheckbox checked={adultChecked} onChange={setAdultChecked} />
        </div>
      </ConfirmActionDialog>
      <BlockingLoader active={isResetting} label={t("resetting")} />
    </section>
  )
}
